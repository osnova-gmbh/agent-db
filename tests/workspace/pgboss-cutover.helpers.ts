import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/index.ts';
import { beginRequest } from '../../packages/database/src/commands/begin-request.ts';
import { createCommandPort } from '../../packages/database/src/commands/dispatch.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import { createAdminHttpServer } from '../../services/api/src/main.ts';
import { composeUp } from '../../scripts/compose.mjs';
import { closeProofContext, createProofContext } from '../../scripts/pgboss-proof/context.mjs';
import { seedFinalizedArtifact } from './artifact-finalize-required.helpers.ts';
import { seedPublication } from './query-wait.seed.ts';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
export const CUTOVER_SHA = 'e'.repeat(64);

export async function startCutoverFixture() {
  const ctx = await createProofContext();
  const admin = new pg.Client({
    ...ctx.connection('agentdb_local'),
    password: ctx.env.POSTGRES_PASSWORD,
  });
  await composeUp({ paths: ctx.paths, env: ctx.env });
  await admin.connect();
  for (const sql of provisionRoleStatements(ctx.env)) await admin.query(sql);
  for (const sql of databaseHardenStatements()) await admin.query(sql);
  await admin.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
  await runCoreMigrations(root, ctx.connection('agentdb_migrator'), { mode: 'up' });
  for (const sql of queueInstallPreludeStatements()) await admin.query(sql);
  await installQueueSchema(ctx.connection('agentdb_queue_migrator'));
  for (const sql of queueOwnershipAndGrantStatements()) await admin.query(sql);
  const operator = new pg.Pool({
    ...ctx.connection('agentdb_local'),
    password: ctx.env.POSTGRES_PASSWORD,
    max: 2,
  });
  const apiPool = new pg.Pool({ ...ctx.connection('agentdb_api'), max: 4 });
  const adapters = createPgBossAdapters(ctx.connection('agentdb_queue_coordinator'));
  const server = createAdminHttpServer({
    unitOfWork: createApiRequestUnitOfWork(apiPool),
    auth: createIntegrationTestAuthPorts(apiPool),
    port: 0,
  });
  await server.listen();
  const base = server.address()!;
  const ids: Record<string, string> = {};
  const post = async (path: string, body: unknown, headers: Record<string, string>) => {
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return {
      status: response.status,
      body: response.status === 204 ? {} : ((await response.json()) as Record<string, unknown>),
    };
  };
  await seedPublication(post, ids);
  await admin.query('SET ROLE agentdb_owner');
  await seedFinalizedArtifact((sql, values = []) => admin.query(sql, values), ids.tenantA!, {
    sha256: CUTOVER_SHA,
    byteLength: 32,
    mediaType: 'application/octet-stream',
  });
  await admin.query(
    `INSERT INTO core.capability_grants
       (tenant_id,grant_id,principal_id,capability,scope)
       VALUES($1::uuid,gen_random_uuid(),$2::uuid,'action.execute','{}'::jsonb)`,
    [ids.tenantA, ids.ada],
  );
  const identity = () => ({
    scope: 'tenant' as const,
    tenantId: ids.tenantA!,
    principalId: ids.ada!,
    requestId: randomUUID(),
    correlationId: randomUUID(),
  });
  const withTenantCommand = async <T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> => {
    const client = await apiPool.connect();
    try {
      await client.query('BEGIN');
      await beginRequest(client, identity());
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  };
  const acceptLegacy = () =>
    withTenantCommand(
      async (client) =>
        (await createCommandPort(client).execute({
          name: 'queries.accept',
          input: {
            installationId: ids.installationA,
            inputSha256: CUTOVER_SHA,
            idempotencyKey: `legacy-cutover-${randomUUID()}`,
          },
        })) as Record<string, unknown>,
    );
  const prepareLegacyAction = async () => {
    const actionId = randomUUID();
    await withTenantCommand(async (client) => {
      await client.query(
        `SELECT core.cmd_prepare_action($1::uuid,$2,$3,$4,$5,$6,
          $7::uuid,$8::uuid,$9::uuid,$10,$11,$12,$13::uuid,$14::jsonb)`,
        [
          actionId,
          'test',
          'cutover-account',
          'succeed',
          `cutover-action-${randomUUID()}`,
          CUTOVER_SHA,
          null,
          null,
          null,
          null,
          `cutover-action-request-${randomUUID()}`,
          Buffer.from(CUTOVER_SHA, 'hex'),
          null,
          '[]',
        ],
      );
    });
    return actionId;
  };
  const attachLegacyProcessing = async (
    dispatchId: string,
    attempts: number,
    maxAttempts: number,
    state: 'retry' | 'paused' | 'completed' | 'review_required',
    retryAt: Date | null,
  ) => {
    const link = (
      await admin.query(
        `SELECT d.tenant_id,d.work_item_id,w.run_id FROM core.queue_dispatches d
         JOIN core.work_items w USING(tenant_id,work_item_id)
         WHERE d.dispatch_id=$1::uuid`,
        [dispatchId],
      )
    ).rows[0];
    const artifact = (
      await admin.query(
        `SELECT artifact_id,sha256,byte_length,media_type,classification
         FROM core.artifacts WHERE tenant_id=$1::uuid
         AND sha256=decode($2,'hex') LIMIT 1`,
        [ids.tenantA, CUTOVER_SHA],
      )
    ).rows[0];
    const intakeId = randomUUID();
    const processingId = randomUUID();
    await admin.query(
      `INSERT INTO core.case_intakes(tenant_id,intake_id,source,external_event_id,
         artifact_id,artifact_sha256,artifact_byte_length,artifact_media_type,
         artifact_classification,source_type)
       VALUES($1::uuid,$2::uuid,'cutover', $3,$4::uuid,$5,$6,$7,$8,'test.document')`,
      [
        ids.tenantA,
        intakeId,
        randomUUID(),
        artifact.artifact_id,
        artifact.sha256,
        artifact.byte_length,
        artifact.media_type,
        artifact.classification,
      ],
    );
    await admin.query(
      `INSERT INTO core.processing_items
       (tenant_id,processing_id,namespace,content_sha256,configuration_sha256,
         source_artifact_id,intake_id,run_id,work_item_id,dispatch_id,state,
         attempts,max_attempts,retry_delay_seconds,retry_at,reason_code)
       VALUES($1::uuid,$2::uuid,'cutover', $3,decode(repeat('a',64),'hex'),
         $4::uuid,$5::uuid,$6::uuid,$7::uuid,$8::uuid,$9,$10,$11,60,$12,'cutover_fixture')`,
      [
        ids.tenantA,
        processingId,
        randomBytes(32),
        artifact.artifact_id,
        intakeId,
        link.run_id,
        link.work_item_id,
        dispatchId,
        state,
        attempts,
        maxAttempts,
        retryAt,
      ],
    );
    await admin.query(
      `INSERT INTO core.processing_receipts(tenant_id,intake_id,processing_id)
       VALUES($1::uuid,$2::uuid,$3::uuid)`,
      [ids.tenantA, intakeId, processingId],
    );
    return { intakeId, processingId };
  };
  const stop = async () => {
    await server.close().catch(() => undefined);
    await adapters.stop().catch(() => undefined);
    await apiPool.end().catch(() => undefined);
    await operator.end().catch(() => undefined);
    await admin.end().catch(() => undefined);
    await closeProofContext(ctx);
  };
  return {
    ctx,
    admin,
    operator,
    adapters,
    ids,
    post,
    acceptLegacy,
    prepareLegacyAction,
    attachLegacyProcessing,
    stop,
  };
}
