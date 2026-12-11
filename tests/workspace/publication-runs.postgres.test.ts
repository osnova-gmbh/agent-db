import pg from 'pg';
import { createHash } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import {
  createApiTransfer,
  createLocalArtifactStore,
} from '../../packages/artifact-store/src/index.ts';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  createApiRequestUnitOfWork,
  createApiQueueDelivery,
  createApiActionReview,
  createApiMailboxQueue,
  createCoordinatorCommandPort,
} from '../../packages/database/src/index.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import { createCoordinator } from '../../services/coordinator/src/main.ts';
import { createAdminHttpServer } from '../../services/api/src/main.ts';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';
import { composePaths, composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  seedWorkerSettlementArtifacts,
  seedFinalizedArtifact,
} from './artifact-finalize-required.helpers.ts';
import {
  EVIDENCE_SHA,
  EXEC_SHA,
  MANIFEST_SHA,
  RESULT_SHA,
  httpJson,
  platformHeaders,
  tenantHeaders,
  attemptWorkerHeaders,
  workerHeaders,
} from './publication-stack.helpers.ts';
import {
  bindBaselineEnv,
  fixtureConnection,
  fixtureQuery as composeQuery,
} from './postgres-baseline.env.ts';
import type { PilotDatabase } from './postgres-baseline.helpers.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const port = 55445;
const adminPort = 18082;
const CANARY = 'CANARY_publication_runs_do_not_print';
const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-publication-runs',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_m2_http_pg',
  AGENTDB_PG_NETWORK: 'agentdb_m2_http_net',
};

type PublicationRuntime = {
  pool: pg.Pool;
  coordinatorPool: pg.Pool;
  queuePool: pg.Pool;
  inspect: pg.Pool;
  adapters: ReturnType<typeof createPgBossAdapters>;
  transactionalQueue: ReturnType<
    ReturnType<typeof createPgBossAdapters>['createTransactionalApiQueue']
  >;
  coordinator: ReturnType<typeof createCoordinator>;
};

function publicationConnection(user: string): Parameters<typeof createPgBossAdapters>[0] {
  return fixtureConnection(env, {
    host: '127.0.0.1',
    port,
    database: 'agentdb',
    user,
    password: CANARY,
  });
}

function createPublicationRuntime(): PublicationRuntime {
  const pool = new pg.Pool({ ...publicationConnection('agentdb_api'), max: 8 });
  const coordinatorPool = new pg.Pool({ ...publicationConnection('agentdb_coordinator'), max: 8 });
  const queuePool = new pg.Pool({ ...publicationConnection('agentdb_queue_api'), max: 8 });
  const inspect = new pg.Pool({ ...publicationConnection('agentdb_migrator'), max: 2 });
  const adapters = createPgBossAdapters(publicationConnection('agentdb_queue_coordinator'));
  const transactionalQueue = adapters.createTransactionalApiQueue();
  const coordinator = createCoordinator({
    commands: createCoordinatorCommandPort(coordinatorPool, {
      instanceId: 'agentdb-publication-runs',
    }),
    queue: adapters.createCoordinatorQueue(),
    artifacts: {
      capability: 'coordinator-artifact-retention',
      deleteClaimed: async () => undefined,
      reconcile: async () => undefined,
      deleteTenantPrefix: async () => ({ deleted: 0 }),
    },
    telemetry: { capability: 'redacted-telemetry', record: () => undefined },
  });
  return { pool, coordinatorPool, queuePool, inspect, adapters, transactionalQueue, coordinator };
}

describe('publication, query, run, and worker claim', () => {
  let pilot: PilotDatabase | undefined;
  let coldStarted = false;
  let pool: pg.Pool;
  let coordinatorPool: pg.Pool;
  let queuePool: pg.Pool;
  let inspect: pg.Pool;
  let adapters: PublicationRuntime['adapters'];
  let transactionalQueue: PublicationRuntime['transactionalQueue'];
  let coordinator: PublicationRuntime['coordinator'];
  let server: ReturnType<typeof createAdminHttpServer>;
  let base = `http://127.0.0.1:${adminPort}`;
  const ids: Record<string, string> = {};
  let deferredPriorJob: { id: string; startAfter: Date } | undefined;

  beforeAll(async () => {
    pilot = await bindBaselineEnv(env);
    if (!pilot) {
      coldStarted = true;
      await composeReset({ paths, env }).catch(() => undefined);
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
      for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
      await runCoreMigrations(
        repoRoot,
        {
          host: '127.0.0.1',
          port,
          user: 'agentdb_migrator',
          password: CANARY,
          database: 'agentdb',
        },
        { mode: 'up' },
      );
      for (const sql of queueInstallPreludeStatements()) await composeQuery(sql, { paths, env });
      await installQueueSchema({
        host: '127.0.0.1',
        port,
        database: 'agentdb',
        user: 'agentdb_queue_migrator',
        password: CANARY,
      });
      for (const sql of queueOwnershipAndGrantStatements()) await composeQuery(sql, { paths, env });
    }
    ({ pool, coordinatorPool, queuePool, inspect, adapters, transactionalQueue, coordinator } =
      createPublicationRuntime());
    server = createAdminHttpServer({
      unitOfWork: createApiRequestUnitOfWork(pool, {
        queue: transactionalQueue,
        fenceQueueAttempts: true,
      }),
      queueDelivery: createApiQueueDelivery(queuePool, transactionalQueue),
      actionReview: createApiActionReview(queuePool, transactionalQueue),
      mailboxQueue: createApiMailboxQueue(queuePool, transactionalQueue),
      auth: createIntegrationTestAuthPorts(pool),
      port: pilot ? 0 : adminPort,
      artifacts: createApiTransfer(
        await createLocalArtifactStore(await mkdtemp(join(tmpdir(), 'agentdb-publication-runs-'))),
      ),
    });
    await server.listen();
    const address = server.address();
    if (!address) throw new Error('Publication fixture API did not bind a loopback endpoint');
    base = address;
    await seed();
  }, 240_000);

  afterAll(async () => {
    if (deferredPriorJob) {
      await ownerQuery('UPDATE pgboss.job SET start_after=$2::timestamptz WHERE id=$1::uuid', [
        deferredPriorJob.id,
        deferredPriorJob.startAfter,
      ]).catch(() => undefined);
    }
    await coordinator?.stop().catch(() => undefined);
    await adapters?.stop().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await pool?.end().catch(() => undefined);
    await coordinatorPool?.end().catch(() => undefined);
    await queuePool?.end().catch(() => undefined);
    await inspect?.end().catch(() => undefined);
    if (pilot) await pilot.close();
    else if (coldStarted) await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  async function ownerQuery(text: string, values: unknown[] = []) {
    const client = await inspect.connect();
    try {
      await client.query('SET ROLE agentdb_owner');
      return await client.query(text, values);
    } finally {
      client.release();
    }
  }

  async function post(path: string, body: unknown, headers: Record<string, string>) {
    return httpJson(base, 'POST', path, body, headers);
  }
  async function get(path: string, headers: Record<string, string>) {
    return httpJson(base, 'GET', path, {}, headers);
  }

  async function seedQueryInput(text: string, tenantId: string): Promise<{ sha256: string }> {
    const sha256 = createHash('sha256').update(text, 'utf8').digest('hex');
    await seedFinalizedArtifact(ownerQuery, tenantId, {
      sha256,
      byteLength: Buffer.byteLength(text),
      mediaType: 'text/plain',
    });
    return { sha256 };
  }

  async function seed() {
    const tenantA = await post(
      '/v1/admin/tenants',
      { slug: 'publication-acme', displayName: 'Publication Acme' },
      platformHeaders('m2-create-a'),
    );
    ids.tenantA = String(tenantA.body['tenantId']);
    await post(
      `/v1/admin/tenants/${ids.tenantA}/activate`,
      { expectedVersion: tenantA.body['version'] },
      platformHeaders('m2-act-a'),
    );
    const tenantB = await post(
      '/v1/admin/tenants',
      { slug: 'publication-beta', displayName: 'Publication Beta' },
      platformHeaders('m2-create-b'),
    );
    ids.tenantB = String(tenantB.body['tenantId']);
    await post(
      `/v1/admin/tenants/${ids.tenantB}/activate`,
      { expectedVersion: tenantB.body['version'] },
      platformHeaders('m2-act-b'),
    );
    const ada = await post(
      '/v1/admin/principals/resolve',
      { issuer: 'https://idp.example', subject: 'ada', kind: 'user', displayName: 'Ada' },
      platformHeaders('m2-ada'),
    );
    const bev = await post(
      '/v1/admin/principals/resolve',
      { issuer: 'https://idp.example', subject: 'bev', kind: 'user', displayName: 'Bev' },
      platformHeaders('m2-bev'),
    );
    const agent = await post(
      '/v1/admin/principals/resolve',
      { issuer: 'https://idp.example', subject: 'agent-one', kind: 'agent', displayName: 'Agent' },
      platformHeaders('m2-agent'),
    );
    const worker1 = await post(
      '/v1/admin/principals/resolve',
      { issuer: 'agentdb.local', subject: 'worker-1', kind: 'service', displayName: 'W1' },
      platformHeaders('m2-w1'),
    );
    const worker2 = await post(
      '/v1/admin/principals/resolve',
      { issuer: 'agentdb.local', subject: 'worker-2', kind: 'service', displayName: 'W2' },
      platformHeaders('m2-w2'),
    );
    ids.ada = String(ada.body['principalId']);
    ids.bev = String(bev.body['principalId']);
    ids.agent = String(agent.body['principalId']);
    ids.worker1 = String(worker1.body['principalId']);
    ids.worker2 = String(worker2.body['principalId']);
    await post(
      '/v1/admin/memberships',
      { tenantId: ids.tenantA, principalId: ids.ada, role: 'member' },
      platformHeaders('m2-mem-a'),
    );
    await post(
      '/v1/admin/memberships',
      { tenantId: ids.tenantB, principalId: ids.bev, role: 'member' },
      platformHeaders('m2-mem-b'),
    );
    const pub = await post(
      '/v1/admin/publishers',
      { slug: 'osnova', displayName: 'Osnova' },
      platformHeaders('m2-pub'),
    );
    ids.publisher = String(pub.body['publisherId']);
    const def = await post(
      '/v1/admin/agent-definitions',
      { publisherId: ids.publisher, stableKey: 'researcher', displayName: 'Researcher' },
      platformHeaders('m2-def'),
    );
    ids.definition = String(def.body['definitionId']);
    const ver = await post(
      `/v1/admin/agent-definitions/${ids.definition}/versions`,
      { versionLabel: '1.0.0', executableSha256: EXEC_SHA, manifestSha256: MANIFEST_SHA },
      platformHeaders('m2-ver'),
    );
    ids.version = String(ver.body['versionId']);
    const pool = await post(
      '/v1/admin/pools',
      { definitionId: ids.definition, versionId: ids.version, name: 'default' },
      platformHeaders('m2-pool'),
    );
    ids.pool = String(pool.body['poolId']);
    await post(
      `/v1/admin/pools/${ids.pool}/workers`,
      { principalId: ids.worker1 },
      platformHeaders('m2-pw1'),
    );
    await post(
      `/v1/admin/pools/${ids.pool}/workers`,
      { principalId: ids.worker2 },
      platformHeaders('m2-pw2'),
    );
    const inst = await post(
      '/v1/admin/installations',
      {
        tenantId: ids.tenantA,
        definitionId: ids.definition,
        versionId: ids.version,
        agentPrincipalId: ids.agent,
      },
      platformHeaders('m2-inst'),
    );
    ids.installation = String(inst.body['installationId']);
    await post(
      '/v1/admin/deployments',
      { tenantId: ids.tenantA, installationId: ids.installation, poolId: ids.pool },
      platformHeaders('m2-dep'),
    );
    await seedWorkerSettlementArtifacts(ownerQuery, ids.tenantA);
  }

  it('accepts a query into run/grant/work/dispatch/outbox without attempt or execution', async () => {
    const noRoute = await post(
      '/v1/queries',
      { input: { sha256: createHash('sha256').update('hello', 'utf8').digest('hex') } },
      tenantHeaders('https://idp.example', 'bev', ids.tenantB, 'm2-q-none'),
    );
    expect(noRoute.status).toBe(404);
    expect(noRoute.body['code']).toBe('route_not_found');

    const summarizeInput = await seedQueryInput('summarize', ids.tenantA);
    const created = await post(
      '/v1/queries',
      { input: summarizeInput },
      tenantHeaders('https://idp.example', 'ada', ids.tenantA, 'm2-q1'),
    );
    expect(created.status).toBe(202);
    ids.run = String(created.body['runId']);
    ids.summarizeInput = summarizeInput.sha256;
    const replay = await post(
      '/v1/queries',
      { input: { sha256: summarizeInput.sha256 } },
      tenantHeaders('https://idp.example', 'ada', ids.tenantA, 'm2-q1'),
    );
    expect(replay.status).toBe(202);
    expect(replay.body['runId']).toBe(ids.run);
    const otherInput = await seedQueryInput('other', ids.tenantA);
    const conflict = await post(
      '/v1/queries',
      { input: otherInput },
      tenantHeaders('https://idp.example', 'ada', ids.tenantA, 'm2-q1'),
    );
    expect(conflict.status).toBe(409);

    const counts = await ownerQuery(
      `SELECT
         (SELECT count(*)::int FROM core.runs WHERE run_id = $1::uuid) AS runs,
         (SELECT count(*)::int FROM core.run_access_grants WHERE run_id = $1::uuid) AS grants,
         (SELECT count(*)::int FROM core.work_items WHERE run_id = $1::uuid) AS work,
         (SELECT count(*)::int FROM core.queue_dispatches d
            JOIN core.work_items w ON w.work_item_id = d.work_item_id WHERE w.run_id = $1::uuid) AS dispatches,
         (SELECT count(*)::int FROM core.queue_dispatches d
           JOIN core.work_items w ON w.work_item_id = d.work_item_id
          WHERE w.run_id = $1::uuid AND d.pgboss_job_id IS NOT NULL) AS admitted,
         (SELECT count(*)::int FROM core.work_attempts) AS attempts,
         (SELECT count(*)::int FROM core.executions) AS executions`,
      [ids.run],
    );
    expect(counts.rows[0]).toMatchObject({
      runs: 1,
      grants: 1,
      work: 1,
      dispatches: 1,
      attempts: 0,
      executions: 0,
    });
    expect(counts.rows[0]?.['admitted']).toBe(1);
  }, 120_000);

  it('hides runs across tenants and after grant revoke', async () => {
    const ada = tenantHeaders('https://idp.example', 'ada', ids.tenantA, 'm2-read');
    const bev = tenantHeaders('https://idp.example', 'bev', ids.tenantB, 'm2-read-b');
    expect((await get(`/v1/runs/${ids.run}`, ada)).status).toBe(200);
    expect((await get(`/v1/runs/${ids.run}`, bev)).status).toBe(404);
    expect((await get(`/v1/runs/${ids.run}/events`, bev)).status).toBe(404);
    expect((await get(`/v1/runs/${ids.run}/result`, bev)).status).toBe(404);
    expect((await post(`/v1/runs/${ids.run}/cancel`, { expectedVersion: 1 }, bev)).status).toBe(
      404,
    );
    const grant = await post(
      `/v1/runs/${ids.run}/grants`,
      { principalId: ids.bev, permissions: ['run.read'] },
      { ...ada, 'idempotency-key': 'm2-grant-b' },
    );
    expect(grant.status).toBe(201);
    await post(
      `/v1/runs/${ids.run}/grants/${String(grant.body['grantId'])}/revoke`,
      {},
      { ...ada, 'idempotency-key': 'm2-revoke-b' },
    );
    expect((await get(`/v1/runs/${ids.run}`, bev)).status).toBe(404);
    const selfGrant = await ownerQuery(
      `SELECT grant_id FROM core.run_access_grants WHERE run_id = $1::uuid AND principal_id = $2::uuid AND revoked_at IS NULL`,
      [ids.run, ids.ada],
    );
    await post(
      `/v1/runs/${ids.run}/grants/${String(selfGrant.rows[0]?.['grant_id'])}/revoke`,
      {},
      { ...ada, 'idempotency-key': 'm2-revoke-ada' },
    );
    await ownerQuery(
      `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability, scope)
       VALUES ($1::uuid, gen_random_uuid(), $2::uuid, 'run.read', jsonb_build_object('runId', $3::text))`,
      [ids.tenantA, ids.ada, ids.run],
    );
    expect((await get(`/v1/runs/${ids.run}`, ada)).status).toBe(404);
    expect((await get(`/v1/runs/${ids.run}/events`, ada)).status).toBe(404);
    const replay = await post(
      '/v1/queries',
      { input: { sha256: ids.summarizeInput } },
      tenantHeaders('https://idp.example', 'ada', ids.tenantA, 'm2-q1'),
    );
    expect(replay.status).toBe(202);
    expect((await get(`/v1/runs/${ids.run}`, ada)).status).toBe(404);
  }, 120_000);

  it('claims once, rejects stale worker commands, and completes a result', async () => {
    const query = await post(
      '/v1/queries',
      { input: await seedQueryInput('complete-me', ids.tenantA) },
      tenantHeaders('https://idp.example', 'ada', ids.tenantA, 'm2-q2'),
    );
    expect(query.status).toBe(202);
    const runId = String(query.body['runId']);
    const dispatch = await ownerQuery(
      `SELECT d.dispatch_id
         FROM core.queue_dispatches d
         JOIN core.work_items w ON w.work_item_id = d.work_item_id
        WHERE w.run_id = $1::uuid`,
      [runId],
    );
    const dispatchId = String(dispatch.rows[0]?.['dispatch_id']);
    const earlier = await ownerQuery(
      `SELECT d.pgboss_job_id, j.start_after
         FROM core.queue_dispatches d
         JOIN core.work_items w ON w.work_item_id=d.work_item_id
         JOIN pgboss.job j ON j.id=d.pgboss_job_id
        WHERE w.run_id=$1::uuid`,
      [ids.run],
    );
    const priorJob = earlier.rows[0];
    deferredPriorJob = {
      id: String(priorJob['pgboss_job_id']),
      startAfter: priorJob['start_after'] as Date,
    };
    await ownerQuery(
      `UPDATE pgboss.job SET start_after=clock_timestamp()+interval '1 day'
        WHERE id=$1::uuid AND state IN ('created','retry')`,
      [priorJob['pgboss_job_id']],
    );
    const w1 = workerHeaders('agentdb.local', 'worker-1', 'm2-claim-1');
    const w2 = workerHeaders('agentdb.local', 'worker-2', 'm2-claim-2');
    const [c1, c2] = await Promise.all([
      post('/v1/worker/claims', { poolId: ids.pool }, w1),
      post('/v1/worker/claims', { poolId: ids.pool }, w2),
    ]);
    const winner = c1.status === 201 ? c1 : c2;
    const loser = c1.status === 201 ? c2 : c1;
    expect(winner.status).toBe(201);
    expect(winner.body['dispatchId']).toBe(dispatchId);
    expect(loser.status).toBe(204);
    const attemptId = String(winner.body['attemptId']);
    const generation = Number(winner.body['generation']);
    const winnerToken = String(winner.body['token']);
    const winnerSubject = c1.status === 201 ? 'worker-1' : 'worker-2';
    const replacementSubject = c1.status === 201 ? 'worker-2' : 'worker-1';
    const staleWorker = c1.status === 201 ? w2 : w1;
    const winnerAttempt = (key: string) => attemptWorkerHeaders(winnerToken, key, winnerSubject);
    expect(
      (
        await post(
          `/v1/worker/attempts/${attemptId}/heartbeat`,
          { generation },
          winnerAttempt('m2-hb-ok'),
        )
      ).status,
    ).toBe(200);
    const staleExec = await post(
      `/v1/worker/attempts/${attemptId}/executions`,
      { generation },
      winnerAttempt('m2-exec-stale'),
    );
    expect(staleExec.status).toBe(201);
    const checkpoint = await post(
      `/v1/worker/executions/${String(staleExec.body['executionId'])}/checkpoints`,
      {
        generation,
        payload: {
          format: 'agentdb.checkpoint.v2',
          cursor: { kind: 'deterministic', value: 'm2-before-park' },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          resumeFormat: 'agentdb.checkpoint.v2',
        },
      },
      winnerAttempt('m2-checkpoint'),
    );
    expect(checkpoint.status).toBe(201);
    expect(
      (
        await post(
          `/v1/worker/attempts/${attemptId}/park`,
          { generation, checkpointId: checkpoint.body['checkpointId'] },
          winnerAttempt('m2-park'),
        )
      ).status,
    ).toBe(200);
    const replacement = await post(
      '/v1/worker/claims',
      { poolId: ids.pool },
      { ...staleWorker, 'idempotency-key': 'm2-claim-replace' },
    );
    expect(replacement.status).toBe(201);
    const newAttempt = String(replacement.body['attemptId']);
    const newGen = Number(replacement.body['generation']);
    const newToken = String(replacement.body['token']);
    const currentAttempt = (key: string) => attemptWorkerHeaders(newToken, key, replacementSubject);
    expect(
      (
        await post(
          `/v1/worker/attempts/${attemptId}/heartbeat`,
          { generation },
          winnerAttempt('m2-hb-stale'),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await post(
          `/v1/worker/attempts/${attemptId}/park`,
          { generation, checkpointId: checkpoint.body['checkpointId'] },
          winnerAttempt('m2-park-stale'),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await post(
          `/v1/worker/executions/${String(staleExec.body['executionId'])}/evidence`,
          { generation, sha256: EVIDENCE_SHA },
          winnerAttempt('m2-ev-stale'),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await post(
          `/v1/worker/attempts/${attemptId}/complete`,
          { generation, resultSha256: RESULT_SHA },
          winnerAttempt('m2-complete-stale'),
        )
      ).status,
    ).toBe(409);
    const exec = await post(
      `/v1/worker/attempts/${newAttempt}/executions`,
      { generation: newGen },
      currentAttempt('m2-exec'),
    );
    expect(exec.status).toBe(201);
    await post(
      `/v1/worker/executions/${String(exec.body['executionId'])}/evidence`,
      { generation: newGen, sha256: EVIDENCE_SHA },
      currentAttempt('m2-ev'),
    );
    await post(
      `/v1/worker/executions/${String(exec.body['executionId'])}/finish`,
      { generation: newGen, lifecycle: 'succeeded' },
      currentAttempt('m2-fin'),
    );
    const done = await post(
      `/v1/worker/attempts/${newAttempt}/complete`,
      { generation: newGen, resultSha256: RESULT_SHA },
      currentAttempt('m2-complete'),
    );
    expect(done.status).toBe(200);
    const replay = await post(
      `/v1/worker/attempts/${newAttempt}/complete`,
      { generation: newGen, resultSha256: RESULT_SHA },
      currentAttempt('m2-complete'),
    );
    expect(replay.status).toBe(200);
    expect(replay.body['resultArtifactId']).toBe(done.body['resultArtifactId']);
    const ada = tenantHeaders('https://idp.example', 'ada', ids.tenantA, 'm2-result');
    const result = await get(`/v1/runs/${runId}/result`, ada);
    expect(result.status).toBe(200);
    expect(result.body['sha256']).toBe(RESULT_SHA);
  }, 120_000);

  it('rejects query submission from a suspended tenant', async () => {
    const tenant = await post(
      '/v1/admin/tenants',
      { slug: 'm2-frozen', displayName: 'Frozen' },
      platformHeaders('m2-frozen-create'),
    );
    const tenantId = String(tenant.body['tenantId']);
    await post(
      `/v1/admin/tenants/${tenantId}/activate`,
      { expectedVersion: tenant.body['version'] },
      platformHeaders('m2-frozen-act'),
    );
    const user = await post(
      '/v1/admin/principals/resolve',
      { issuer: 'https://idp.example', subject: 'frozen', kind: 'user', displayName: 'Frozen' },
      platformHeaders('m2-frozen-user'),
    );
    await post(
      '/v1/admin/memberships',
      { tenantId, principalId: user.body['principalId'], role: 'member' },
      platformHeaders('m2-frozen-mem'),
    );
    const suspended = await post(
      `/v1/admin/tenants/${tenantId}/suspend`,
      { expectedVersion: 2 },
      platformHeaders('m2-suspend'),
    );
    expect(suspended.status).toBe(200);
    const denied = await post(
      '/v1/queries',
      { input: { text: 'nope' } },
      tenantHeaders('https://idp.example', 'frozen', tenantId, 'm2-frozen-q'),
    );
    expect([403, 400]).toContain(denied.status);
  }, 120_000);
});
