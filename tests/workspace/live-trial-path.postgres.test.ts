import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/release-manifest.ts';
import type { ApiTransactionalQueuePort } from '../../packages/application/src/index.ts';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../packages/db-core/src/migration/index.ts';
import { withTenantGucTransaction } from '../../packages/database/src/signals.ts';
import {
  bootstrapLocalTestAdmin,
  createApiMessaging,
  createApiRequestUnitOfWork,
  createCommandPort,
  createPrincipalMembershipDirectory,
  withQueueTransaction,
} from '../../packages/database/src/index.ts';
import { admitQueueWork } from '../../packages/database/src/queue-delivery/admission.ts';
import { createTestRequestAuthenticator } from '../../packages/deployment/src/index.ts';
import { planWorkerRotation } from '../../packages/deployment/src/installations/index.ts';
import { createAdminHttpServer } from '../../services/api/src/http.ts';
import { httpJson } from './publication-stack.helpers.ts';

/**
 * T1444 live-trial gaps on a migrated PG17:
 *  - the dev stack's test-only admin token resolves to a platform_admin principal after the
 *    test-mode startup bootstrap (without it POST /v1/admin/tenants answered 401);
 *  - POST /v1/queries admits a run whose claim reaches the worker with the complete
 *    ClaimResource payload (input commitment, compiled context, release) after
 *    `cogit deploy`'s installation successor.
 * Set AGENTDB_TEST_EXTERNAL_PG_PORT to reuse an already running server.
 */
const execFileAsync = promisify(execFile);
const LOCAL_ADMIN_PRINCIPAL_ID = '11111111-1111-4111-8111-111111111111';
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_live_trial_path_pg17_do_not_print';
const external = process.env['AGENTDB_TEST_EXTERNAL_PG_PORT'];
const testPort = external ?? process.env['AGENTDB_LIVE_TRIAL_TEST_PORT'] ?? '55473';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';

type Row = Record<string, unknown>;

function roleConfig(user: string, password = CANARY): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(testPort),
    connectionTimeoutMillis: 5_000,
    user,
    password,
    database: 'agentdb',
  };
}

async function startEphemeralPostgres(containerName: string): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  const args = ['run', '-d', '--rm', '--name', containerName, '--cpus', '1', '--memory', '1g'];
  args.push('-p', `127.0.0.1:${testPort}:5432`);
  for (const value of [
    'POSTGRES_USER=agentdb_local',
    'POSTGRES_PASSWORD=replace-me-local-only',
    'POSTGRES_DB=agentdb',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    'LANG=C.UTF-8',
    'LC_ALL=C.UTF-8',
  ])
    args.push('-e', value);
  const extraLabel = process.env['AGENTDB_DOCKER_LABEL'];
  if (extraLabel) args.push('--label', extraLabel);
  args.push(pgImage, 'postgres', '-c', 'statement_timeout=30s', '-c', 'max_connections=50');
  await execFileAsync(dockerBin, args);
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const probe = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
    const ok = await probe.connect().then(
      () => probe.end().then(() => true),
      () =>
        probe.end().then(
          () => false,
          () => false,
        ),
    );
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL 17 container ${containerName} did not become ready in time`);
}

/** Records pg-boss sends; admission only needs ensureQueue and send. */
function recordingQueue(): ApiTransactionalQueuePort & { sent: Row[] } {
  const sent: Row[] = [];
  const unused = () => {
    throw new Error('not used by admission');
  };
  return {
    capability: 'api-transactional-queue',
    sent,
    start: async () => undefined,
    ensureQueue: async () => undefined,
    send: async (queue, data, policy) => {
      const id = randomUUID();
      sent.push({ id, queue, data, policy });
      return id;
    },
    fetch: unused,
    sendMany: unused,
    fetchMany: unused,
    completeMany: unused,
    touch: unused,
  } as unknown as ApiTransactionalQueuePort & { sent: Row[] };
}

describe('PG17 live trial path (T1444)', () => {
  it('authenticates the dev admin token and delivers a complete claim for an admitted query', async () => {
    const containerName = `agentdb-t1444-live-${randomUUID().slice(0, 8)}`;
    try {
      if (!external) await startEphemeralPostgres(containerName);
      const admin = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
      await admin.connect();
      for (const sql of [
        ...provisionRoleStatements({ ...process.env, [ROLE_CANARY_ENV]: CANARY }),
        'GRANT CREATE ON DATABASE agentdb TO agentdb_owner',
      ])
        await admin.query(sql);
      await admin.end();
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });

      const pool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
      // Fixture rows of the authority tables are seeded by the superuser: the runtime roles
      // cannot write them directly.
      const seedPool = new pg.Pool({
        ...roleConfig('agentdb_local', 'replace-me-local-only'),
        max: 2,
      });
      seedPool.on('error', () => undefined);
      const queuePool = new pg.Pool({
        ...roleConfig('agentdb_queue_api'),
        max: 2,
        connectionTimeoutMillis: 5000,
      });
      pool.on('error', () => undefined);
      queuePool.on('error', () => undefined);
      const directory = createPrincipalMembershipDirectory(pool, { listenRevocations: false });
      try {
        // --- (1) dev admin token -> platform scope -> POST /v1/admin/tenants ---------------
        const authenticator = createTestRequestAuthenticator({
          directory,
          mappings: new Map([
            ['dev-admin-token', { issuer: 'agentdb.local', subject: 'platform-admin' }],
          ]),
        });
        const authenticate = () =>
          authenticator.authenticate({
            authorizationHeader: 'Bearer dev-admin-token',
            path: '/v1/admin/tenants',
            requestId: randomUUID(),
            correlationId: randomUUID(),
          });
        // Before the seed the baseline knows no such identity: the live 401.
        await expect(authenticate()).rejects.toMatchObject({ code: 'authentication_required' });
        // What the API does at test-mode startup for the agentdb.local admin mapping.
        await bootstrapLocalTestAdmin(pool);
        await bootstrapLocalTestAdmin(pool); // idempotent on a reused stack
        directory.invalidate();
        const adminContext = await authenticate();
        expect(adminContext).toMatchObject({
          scope: 'platform',
          principalId: LOCAL_ADMIN_PRINCIPAL_ID,
        });
        const adminIdentity = { ...adminContext, scope: 'platform' as const };
        const tenant = (await createApiRequestUnitOfWork(pool).run(adminIdentity, (s) =>
          s.commands.execute({
            name: 'admin.tenants.create',
            input: { slug: 'dev-trial', displayName: 'Dev trial', idempotencyKey: 'tenant-1' },
          }),
        )) as Row;
        const tenantId = tenant['tenantId'] as string;
        await createApiRequestUnitOfWork(pool).run(adminIdentity, (s) =>
          s.commands.execute({
            name: 'admin.tenants.activate',
            input: { tenantId, expectedVersion: tenant['version'], idempotencyKey: 'activate-1' },
          }),
        );

        // --- (3) publish, deploy (successor), admit a query, claim it --------------------
        const agent = randomUUID();
        const worker = randomUUID();
        const client = randomUUID();
        const platform = {
          scope: 'platform' as const,
          principalId: LOCAL_ADMIN_PRINCIPAL_ID,
          tenantId,
        };
        await withTenantGucTransaction(seedPool, platform, (c) =>
          c.query(
            `INSERT INTO core.principals(principal_id,kind,display_name)
             VALUES($1,'agent','Agent'),($2,'service','Worker'),($3,'user','Client')`,
            [agent, worker, client],
          ),
        );
        const command = (name: string, input: Row) =>
          withTenantGucTransaction(
            pool,
            platform,
            (c) =>
              createCommandPort(c).execute({
                name: `admin.${name}`,
                input: { ...input, idempotencyKey: randomUUID() },
              }) as Promise<Row>,
          );
        const manifestSha256 = createHash('sha256').update('manifest').digest('hex');
        const { publisherId } = await command('publishers.create', {
          slug: 'dev',
          displayName: 'Dev',
        });
        const { definitionId } = await command('definitions.create', {
          publisherId,
          stableKey: 'dev-agent',
          displayName: 'Dev agent',
        });
        const { versionId } = await command('versions.create', {
          definitionId,
          versionLabel: '1',
          executableSha256: 'a'.repeat(64),
          manifestSha256,
        });
        const { installationId } = await command('installations.create', {
          tenantId,
          definitionId,
          versionId,
          agentPrincipalId: agent,
        });
        const { poolId } = await command('pools.create', { definitionId, versionId, name: 'dev' });
        const { workerId } = await command('pool_workers.create', { poolId, principalId: worker });
        await command('deployments.create', { tenantId, installationId, poolId });
        // cogit deploy: successor with the cohort's executable digest, no manifest digest.
        const rotation = planWorkerRotation(['cogit-worker']);
        const digest = `sha256:${'c'.repeat(64)}`;
        const successor = await command('installations.successor', {
          installationId,
          semanticVersion: '1+cohort',
          artifactDigest: 'd'.repeat(64),
          policySetDigest: digest,
          hookSpecDigest: digest,
          promptDigest: digest,
          modelId: 'disabled',
          workerTokens: rotation.rotation,
        });

        const clientIdentity = {
          scope: 'tenant' as const,
          tenantId,
          principalId: client,
          requestId: randomUUID(),
          correlationId: randomUUID(),
        };
        const queue = recordingQueue();
        const text = '{"instruction":"Summarise invoice 42"}';
        const accepted = (await admitQueueWork(
          queuePool,
          queue,
          clientIdentity,
          'queries.accept',
          { installationId: successor['installationId'], inputText: text, inputAttachments: [] },
          'query-1',
        )) as Row;
        expect(accepted).toMatchObject({ status: 'queued', parentShape: 'run', version: 1 });
        expect(queue.sent).toHaveLength(1);
        const job = queue.sent[0]!;
        expect(job['queue']).toBe(successor['queueName']);
        expect(job['data']).toEqual({
          dispatchId: accepted['dispatchId'],
          businessKey: `work:${accepted['dispatchId']}`,
        });
        expect((job['policy'] as Row)['priority']).toBeLessThan(0);
        // An idempotent replay returns the receipt without a second job.
        expect(
          await admitQueueWork(
            queuePool,
            queue,
            clientIdentity,
            'queries.accept',
            { installationId: successor['installationId'], inputText: text, inputAttachments: [] },
            'query-1',
          ),
        ).toEqual(accepted);
        expect(queue.sent).toHaveLength(1);

        // Native GETs use the core read pool. The queue role cannot read grant
        // or membership tables and does not receive additional privileges.
        const messages = createApiMessaging(
          queuePool,
          queue,
          [],
          {
            maxConcurrentAdmissions: 1,
            admissionTimeoutMs: 5000,
            maxPayloadBytes: 65536,
            maxPendingPerCaller: 1,
            maxTtlSeconds: 60,
            retentionSeconds: 120,
            maxPageSize: 20,
          },
          { readPool: pool },
        );
        const peer = { ...clientIdentity, principalId: agent };
        const taskId = randomUUID();
        const denied = { code: 'permission_denied' };
        await expect(messages.list(clientIdentity, 'inbox', 2)).rejects.toMatchObject(denied);
        await withTenantGucTransaction(seedPool, platform, async (c) => {
          for (const id of [client, agent]) {
            await c.query(
              "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'member')",
              [tenantId, id],
            );
          }
          await c.query(
            `INSERT INTO core.message_bindings(tenant_id,principal_id,recipient_id,message_id,intent_sha256,
              task_id,context_id,run_id,installation_id,admission_principal_id,expires_at,retain_until)
             VALUES($1,$2,'inbox','msg', $3,$4,'ctx',$5,$6,$2,now()+interval '1 minute',now()+interval '2 minutes')`,
            [
              tenantId,
              client,
              Buffer.alloc(32),
              taskId,
              accepted['runId'],
              successor['installationId'],
            ],
          );
        });
        // Provision through the actual admin HTTP path, never by writing a grant fixture.
        const unused = async (): Promise<never> => {
          throw new Error('unexpected non-admin authentication path');
        };
        const server = createAdminHttpServer({
          port: 0,
          unitOfWork: createApiRequestUnitOfWork(pool),
          auth: {
            requestAuthentication: authenticator,
            poolWorkerCredential: { capability: 'pool-worker-credential', verify: unused },
            attemptCredential: { capability: 'attempt-credential', verify: unused },
            providerCallbackVerification: {
              capability: 'provider-callback-verification',
              verify: unused,
            },
            providerCallbackPrincipalId: LOCAL_ADMIN_PRINCIPAL_ID,
          },
        });
        await server.listen();
        try {
          const grants = `/v1/admin/tenants/${tenantId}/capability-grants`;
          const request = (path: string, body?: Row, key: string = randomUUID()) =>
            httpJson(server.address()!, body ? 'POST' : 'GET', path, body, {
              authorization: 'Bearer dev-admin-token',
              'x-agentdb-correlation-id': randomUUID(),
              'idempotency-key': key,
            });
          const grant = {
            principalId: client,
            capability: 'messages.read',
            scope: { recipientId: 'inbox' },
          };
          const first = await request(grants, grant, 'read-inbox');
          expect(first).toMatchObject({
            status: 201,
            body: { ...grant, tenantId, version: 1, revokedAt: null },
          });
          expect(await request(grants, grant, 'read-inbox')).toEqual(first);
          expect(
            (await request(grants, { ...grant, scope: { recipientId: 'other' } }, 'read-inbox'))
              .status,
          ).toBe(409);
          expect((await request(grants, grant)).status).toBe(409);
          expect((await request(grants, { ...grant, principalId: worker })).status).toBe(403);
          expect((await request(grants, { ...grant, scope: {} })).status).toBe(400);
          expect((await request(grants, { ...grant, principalId: agent })).status).toBe(201);
          const page = await request(grants + '?limit=1');
          expect(page).toMatchObject({
            status: 200,
            body: {
              items: [expect.objectContaining({ tenantId })],
              nextCursor: expect.any(String),
            },
          });
          const next = await request(grants + '?limit=1&after=' + String(page.body['nextCursor']));
          expect(next).toMatchObject({
            status: 200,
            body: { items: [expect.objectContaining({ tenantId })], nextCursor: null },
          });
          expect(next.body['items']).not.toEqual(page.body['items']);
          await expect(
            createApiRequestUnitOfWork(pool).run(clientIdentity, (s) =>
              s.queries.execute({ name: 'admin.capability-grants.list', input: { tenantId } }),
            ),
          ).rejects.toMatchObject(denied);
          const task = {
            taskId,
            contextId: 'ctx',
            nativeWorkId: accepted['runId'],
            version: 1,
            state: 'queued',
          };
          await expect(messages.list(clientIdentity, 'inbox', 2)).resolves.toEqual({
            totalSize: 1,
            tasks: [task],
          });
          await expect(messages.get(clientIdentity, 'inbox', taskId)).resolves.toEqual(task);
          await expect(messages.list(peer, 'inbox', 2)).resolves.toEqual({
            totalSize: 0,
            tasks: [],
          });
          await expect(messages.get(peer, 'inbox', taskId)).rejects.toMatchObject({
            code: 'not_found',
          });
          await expect(messages.list(clientIdentity, 'other', 2)).rejects.toMatchObject(denied);
          await expect(
            messages.list({ ...clientIdentity, tenantId: randomUUID() }, 'inbox', 2),
          ).rejects.toMatchObject(denied);
          const revoke = grants + '/' + String(first.body['grantId']) + '/revoke';
          expect((await request(revoke, { expectedVersion: 2 })).status).toBe(409);
          const revoked = await request(revoke, { expectedVersion: 1 }, 'revoke-inbox');
          expect(revoked).toMatchObject({
            status: 200,
            body: { ...grant, version: 2, revokedAt: expect.any(String) },
          });
          expect(await request(revoke, { expectedVersion: 1 }, 'revoke-inbox')).toEqual(revoked);
          expect((await request(revoke, { expectedVersion: 1 })).status).toBe(409);
          await withTenantGucTransaction(seedPool, platform, async (c) => {
            const events = await c.query(
              `SELECT event_type FROM core.events WHERE tenant_id=$1
            AND actor_principal_id=$2 AND payload->>'grantId'=$3 ORDER BY seq`,
              [tenantId, LOCAL_ADMIN_PRINCIPAL_ID, first.body['grantId']],
            );
            expect(events.rows).toEqual([
              { event_type: 'capability.granted' },
              { event_type: 'capability.revoked' },
            ]);
            await c.query(
              'UPDATE core.memberships SET revoked_at=now() WHERE tenant_id=$1 AND principal_id=$2',
              [tenantId, agent],
            );
          });
          await expect(messages.get(clientIdentity, 'inbox', taskId)).rejects.toMatchObject(denied);
          await expect(messages.list(peer, 'inbox', 2)).rejects.toMatchObject(denied);
        } finally {
          await server.close();
        }
        expect(queue.sent).toHaveLength(1);

        const workerIdentity = {
          scope: 'worker' as const,
          principalId: worker,
          tenantId,
          workerId: String(workerId),
          requestId: randomUUID(),
          correlationId: randomUUID(),
        };
        const raw = await withQueueTransaction(
          queuePool,
          workerIdentity,
          async ({ client: c }) =>
            (
              await c.query('SELECT core.queue_claim_delivery($1,$2,0,$3,$4) AS result', [
                accepted['dispatchId'],
                job['id'],
                'claim-1',
                Buffer.alloc(32),
              ])
            ).rows[0].result as Row,
        );
        const claim = parseClaimResource(raw);
        expect(claim.runId).toBe(accepted['runId']);
        expect(claim.route).toMatchObject({
          installationId: successor['installationId'],
          versionId: successor['versionId'],
          poolId,
          agentPrincipalId: agent,
          executableSha256: 'd'.repeat(64),
          manifestSha256, // carried forward from the predecessor version
        });
        expect(claim.input).toMatchObject({
          sha256: createHash('sha256').update(text).digest('hex'),
          byteLength: Buffer.byteLength(text),
          mediaType: 'application/json',
          delivery: { inlineUtf8: text },
        });
        expect(claim.context.manifest).toMatchObject({ itemCount: 0, items: [] });
        expect(claim.context.snapshot.delivery).toEqual({
          inlineUtf8: '{"contextVersion":1,"items":[]}',
        });
        expect(claim.release.schemaSurface).toBe(RELEASE_MANIFEST.components.schema);
        expect(claim.modelSpend).toMatchObject({
          settingsVersionId: null,
          priceVersion: null,
          cap: '0.000000000000',
          available: '0.000000000000',
        });
        expect(claim.delivery).toMatchObject({ jobId: job['id'], deliveryGeneration: 0 });

        // The worker can drive the claimed attempt to completion.
        const attempt = {
          ...workerIdentity,
          attemptId: claim.attemptId,
          attemptToken: claim.token,
        };
        const step = (name: string, extra: Row = {}) =>
          createApiRequestUnitOfWork(pool).run(
            attempt,
            (s) =>
              s.commands.execute({
                name: `worker.${name}`,
                input: {
                  attemptId: claim.attemptId,
                  generation: claim.generation,
                  idempotencyKey: randomUUID(),
                  ...extra,
                },
              }) as Promise<Row>,
          );
        expect(await step('heartbeat')).toMatchObject({ alive: true });
        const { executionId } = await step('executions.start');
        const record = (name: string, body: Row) =>
          createApiRequestUnitOfWork(pool).run(attempt, (s) =>
            s.commands.execute({
              name,
              input: {
                executionId,
                attemptToken: claim.token,
                generation: claim.generation,
                idempotencyKey: randomUUID(),
                ...body,
              },
            }),
          );
        const audit = { kind: 'lifecycle', phase: 'started', eventKey: 'start', details: {} };
        expect(await record('runtime.audit.record', audit)).toMatchObject({
          executionId,
          replayed: false,
        });
        expect(await record('runtime.audit.record', audit)).toMatchObject({
          executionId,
          replayed: true,
        });
        await expect(
          record('runtime.audit.record', { ...audit, phase: 'failed' }),
        ).rejects.toMatchObject({ code: 'idempotency_conflict' });
        const stage = {
          stageKey: 'check',
          stageOrder: 1,
          status: 'started',
          details: {},
          evidence: [],
        };
        expect(await record('processing.events.record', stage)).toMatchObject({
          executionId,
          replayed: false,
        });
        expect(await step('complete', { resultSha256: 'e'.repeat(64) })).toMatchObject({
          lifecycle: 'completed',
        });

        // A caller cannot grant spend authority without an installation policy.
        await expect(
          admitQueueWork(
            queuePool,
            queue,
            clientIdentity,
            'queries.accept',
            { inputText: 'x', modelSpend: { currency: 'EUR', maxCost: '1' } },
            'query-2',
          ),
        ).rejects.toMatchObject({ code: 'validation_failed' });
      } finally {
        await directory.close();
        await seedPool.end();
        await pool.end();
        await queuePool.end();
      }
    } finally {
      if (!external)
        await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
    }
  }, 180_000);
});
