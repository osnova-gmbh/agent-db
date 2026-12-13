import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  createApiTransfer,
  createLocalArtifactStore,
} from '../../packages/artifact-store/src/index.ts';
import {
  createApiActionReview,
  createApiMailboxQueue,
  createApiQueueDelivery,
  createApiRequestUnitOfWork,
} from '../../packages/database/src/index.ts';
import {
  createPgBossAdapters,
  type PgBossConnection,
} from '../../packages/queue-pgboss/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import { createAdminHttpServer } from '../../services/api/src/main.ts';
import { composeUp } from '../../scripts/compose.mjs';
import { closeProofContext, createProofContext } from '../../scripts/pgboss-proof/context.mjs';
import { seedFinalizedArtifact } from './artifact-finalize-required.helpers.ts';
import { platformHeaders, tenantHeaders, workerHeaders } from './publication-stack.helpers.ts';
import { seedPublication } from './query-wait.seed.ts';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const SHA = 'f'.repeat(64);
const BUSY_JOBS = 50;
const LIGHT_JOBS = 3;

/**
 * Migrations 000321/000322: tenants share one pool queue and its workers. A busy tenant's
 * backlog must not delay a light tenant: the light tenant's i-th job (0-based) starts within
 * the first 2(i+1) claims of a two-tenant pool, i.e. after at most i+1 busy jobs. Priorities
 * are aged (000322): -(seconds since 2026-01-01 + 60 * earlier unsettled jobs).
 */
describe('tenant-fair start order on a shared pool queue', () => {
  let ctx: Awaited<ReturnType<typeof createProofContext>>;
  let connection: (role: string) => PgBossConnection;
  let admin: pg.Client;
  let corePool: pg.Pool;
  let queuePool: pg.Pool;
  let adapters: ReturnType<typeof createPgBossAdapters>;
  let server: ReturnType<typeof createAdminHttpServer>;
  let base: string;
  let artifactsDir: string;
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
  const ada = (key: string) => tenantHeaders('https://idp.example', 'ada', ids.tenantA!, key);
  const bev = (key: string) => tenantHeaders('https://idp.example', 'bev', ids.tenantB!, key);

  beforeAll(async () => {
    ctx = await createProofContext();
    connection = ctx.connection;
    admin = new pg.Client({ ...connection('agentdb_local'), password: ctx.env.POSTGRES_PASSWORD });
    await composeUp({ paths: ctx.paths, env: ctx.env });
    await admin.connect();
    for (const sql of provisionRoleStatements(ctx.env)) await admin.query(sql);
    for (const sql of databaseHardenStatements()) await admin.query(sql);
    await admin.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
    await runCoreMigrations(root, connection('agentdb_migrator'), { mode: 'up' });
    for (const sql of queueInstallPreludeStatements()) await admin.query(sql);
    await installQueueSchema(connection('agentdb_queue_migrator'));
    for (const sql of queueOwnershipAndGrantStatements()) await admin.query(sql);
    corePool = new pg.Pool({ ...connection('agentdb_api'), max: 4 });
    queuePool = new pg.Pool({ ...connection('agentdb_queue_api'), max: 4 });
    adapters = createPgBossAdapters(connection('agentdb_queue_api'));
    const queue = adapters.createTransactionalApiQueue();
    await queue.start();
    artifactsDir = await mkdtemp(join(tmpdir(), 'agentdb-fair-artifacts-'));
    server = createAdminHttpServer({
      unitOfWork: createApiRequestUnitOfWork(corePool, { fenceQueueAttempts: true, queue }),
      queueDelivery: createApiQueueDelivery(queuePool, queue),
      actionReview: createApiActionReview(queuePool, queue),
      mailboxQueue: createApiMailboxQueue(queuePool, queue),
      auth: createIntegrationTestAuthPorts(corePool),
      artifacts: createApiTransfer(createLocalArtifactStore(artifactsDir)),
      port: 0,
    });
    await server.listen();
    base = server.address()!;
    await seedPublication(post, ids);
    // Tenant B runs the same agent version in the same pool as tenant A.
    const deployment = await admin.query(
      'SELECT definition_id,version_id FROM core.deployment_pools WHERE pool_id=$1',
      [ids.pool],
    );
    const installationB = await post(
      '/v1/admin/installations',
      {
        tenantId: ids.tenantB,
        definitionId: deployment.rows[0].definition_id,
        versionId: deployment.rows[0].version_id,
        agentPrincipalId: ids.agent,
      },
      platformHeaders('fair-install-b'),
    );
    expect(installationB.status, JSON.stringify(installationB.body)).toBe(201);
    ids.installationB = String(installationB.body['installationId']);
    const deployB = await post(
      '/v1/admin/deployments',
      { tenantId: ids.tenantB, installationId: ids.installationB, poolId: ids.pool },
      platformHeaders('fair-deploy-b'),
    );
    expect(deployB.status, JSON.stringify(deployB.body)).toBe(201);
    await admin.query('SET ROLE agentdb_owner');
    for (const tenant of [ids.tenantA!, ids.tenantB!]) {
      await seedFinalizedArtifact((sql, values = []) => admin.query(sql, values), tenant, {
        sha256: SHA,
        byteLength: 32,
        mediaType: 'application/octet-stream',
      });
    }
  }, 240_000);

  afterAll(async () => {
    await server?.close().catch(() => undefined);
    await adapters?.stop().catch(() => undefined);
    await corePool?.end().catch(() => undefined);
    await queuePool?.end().catch(() => undefined);
    await admin?.end().catch(() => undefined);
    if (ctx) await closeProofContext(ctx);
    if (artifactsDir) await rm(artifactsDir, { recursive: true, force: true });
  }, 120_000);

  it('grants the priority functions only to the queue roles that bind jobs', async () => {
    const granted = await admin.query(
      `SELECT f.signature, array_agg(r.rolname::text ORDER BY r.rolname) AS roles
       FROM (VALUES ('core.queue_transaction_fair_priority(uuid)'),
         ('core.queue_admission_fair_priority(uuid)'),
         ('core.queue_action_fair_priority(uuid,uuid,text,bigint)'),
         ('core.queue_fair_work_priority(uuid,text)'),
         ('core.queue_fair_aged_priority(integer)')) f(signature)
       CROSS JOIN pg_roles r
       WHERE r.rolname IN ('agentdb_api','agentdb_coordinator','agentdb_queue_api',
         'agentdb_queue_coordinator','agentdb_health')
         AND has_function_privilege(r.oid,f.signature::regprocedure,'EXECUTE')
       GROUP BY f.signature ORDER BY f.signature`,
    );
    expect(granted.rows).toEqual([
      {
        signature: 'core.queue_action_fair_priority(uuid,uuid,text,bigint)',
        roles: ['agentdb_queue_api', 'agentdb_queue_coordinator'],
      },
      { signature: 'core.queue_admission_fair_priority(uuid)', roles: ['agentdb_queue_api'] },
      {
        signature: 'core.queue_transaction_fair_priority(uuid)',
        roles: ['agentdb_queue_api', 'agentdb_queue_coordinator'],
      },
    ]);
  });

  it('computes the aged priority from the bind second and the earlier unsettled jobs', async () => {
    const aged = await admin.query<{
      s: string;
      p0: number;
      p1: number;
      p49: number;
      cap: number;
    }>(
      `SELECT floor(extract(epoch FROM clock_timestamp()))::bigint - 1767225600 AS s,
         core.queue_fair_aged_priority(0) AS p0, core.queue_fair_aged_priority(1) AS p1,
         core.queue_fair_aged_priority(49) AS p49, core.queue_fair_aged_priority(20000) AS cap`,
    );
    const row = aged.rows[0]!;
    const seconds = Number(row.s);
    const near = (value: number, expected: number) => {
      expect(value).toBeLessThanOrEqual(-expected + 1);
      expect(value).toBeGreaterThanOrEqual(-expected - 1);
    };
    near(row.p0, seconds);
    near(row.p1, seconds + 60);
    near(row.p49, seconds + 60 * 49);
    // The count is capped at 10000 jobs, as in 000321.
    near(row.cap, seconds + 60 * 10000);
  });

  it('starts a light tenant within the bound despite a busy tenant backlog', async () => {
    const clock = async () =>
      Number(
        (
          await admin.query<{ s: string }>(
            `SELECT floor(extract(epoch FROM clock_timestamp()))::bigint - 1767225600 AS s`,
          )
        ).rows[0]!.s,
      );
    const before = await clock();
    const tenantOf = new Map<string, 'A' | 'B'>();
    const admit = async (tenant: 'A' | 'B', index: number) => {
      const key = `fair-${tenant}-${index}-${randomUUID()}`;
      const accepted = await post(
        '/v1/queries',
        {
          installationId: tenant === 'A' ? ids.installationA : ids.installationB,
          input: { sha256: SHA },
        },
        tenant === 'A' ? ada(key) : bev(key),
      );
      expect(accepted.status, JSON.stringify(accepted.body)).toBe(202);
      tenantOf.set(String(accepted.body['dispatchId']), tenant);
    };
    for (let index = 0; index < BUSY_JOBS; index += 1) await admit('A', index);
    for (let index = 0; index < LIGHT_JOBS; index += 1) await admit('B', index);
    const after = await clock();

    // Every job shares the pool queue; priority is -(bind second + 60 * the tenant's earlier
    // unsettled jobs).
    const jobs = await admin.query<{ tenant: string; priorities: number[]; queues: string[] }>(
      `SELECT CASE d.tenant_id WHEN $1::uuid THEN 'A' ELSE 'B' END AS tenant,
         array_agg(j.priority ORDER BY j.created_on, j.id) AS priorities,
         array_agg(DISTINCT j.name) AS queues
       FROM core.queue_dispatches d JOIN pgboss.job j ON j.id=d.pgboss_job_id
       WHERE d.tenant_id IN ($1::uuid,$2::uuid) GROUP BY 1 ORDER BY 1`,
      [ids.tenantA, ids.tenantB],
    );
    const bindSeconds = (priorities: number[] | undefined) =>
      (priorities ?? []).map((priority, index) => -priority - 60 * index);
    expect(jobs.rows.map((row) => row.tenant)).toEqual(['A', 'B']);
    expect(jobs.rows[0]?.priorities).toHaveLength(BUSY_JOBS);
    expect(jobs.rows[1]?.priorities).toHaveLength(LIGHT_JOBS);
    for (const second of [
      ...bindSeconds(jobs.rows[0]?.priorities),
      ...bindSeconds(jobs.rows[1]?.priorities),
    ]) {
      expect(second).toBeGreaterThanOrEqual(before);
      expect(second).toBeLessThanOrEqual(after);
    }
    // The bound below assumes every job was bound within one minute.
    expect(after - before).toBeLessThan(60);
    expect(jobs.rows[0]?.queues).toEqual(jobs.rows[1]?.queues);
    expect(jobs.rows[0]?.queues).toHaveLength(1);

    // Workers claim through AgentDB's own claim path; started attempts stay unsettled.
    const order: string[] = [];
    for (let claim = 0; claim < BUSY_JOBS + LIGHT_JOBS; claim += 1) {
      const claimed = await post(
        '/v1/worker/claims',
        { poolId: ids.pool },
        workerHeaders('agentdb.local', 'worker-1', `fair-claim-${claim}-${randomUUID()}`),
      );
      expect(claimed.status, JSON.stringify(claimed.body)).toBe(201);
      order.push(String(claimed.body['dispatchId']));
    }
    const empty = await post(
      '/v1/worker/claims',
      { poolId: ids.pool },
      workerHeaders('agentdb.local', 'worker-1', `fair-claim-empty-${randomUUID()}`),
    );
    expect(empty.status).toBe(204);

    // No job is lost or started twice.
    expect(new Set(order).size).toBe(BUSY_JOBS + LIGHT_JOBS);
    expect([...order].sort()).toEqual([...tenantOf.keys()].sort());
    // The light tenant's i-th job starts within the first 2(i+1) claims. Without fair
    // priority it would start at claim BUSY_JOBS + i + 1.
    const lightStarts = order
      .map((dispatchId, index) => (tenantOf.get(dispatchId) === 'B' ? index + 1 : 0))
      .filter((position) => position > 0);
    expect(lightStarts).toHaveLength(LIGHT_JOBS);
    lightStarts.forEach((position, index) => expect(position).toBeLessThanOrEqual(2 * (index + 1)));
    expect(lightStarts).toEqual([2, 4, 6]);
  }, 240_000);
});
