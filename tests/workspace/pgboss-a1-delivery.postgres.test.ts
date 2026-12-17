import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { PgBoss } from '../../packages/queue-pgboss/node_modules/pg-boss/dist/index.js';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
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
  createApiQueueDelivery,
  createApiActionReview,
  createApiMailboxQueue,
  createApiRequestUnitOfWork,
  createCoordinatorActionQueue,
  createCoordinatorTimerQueue,
  createCoordinatorCommandPort,
} from '../../packages/database/src/index.ts';
import { beginRequest } from '../../packages/database/src/commands/begin-request.ts';
import { createCommandPort } from '../../packages/database/src/commands/dispatch.ts';
import { bindNewQueueDispatches } from '../../packages/database/src/queue-delivery/bind-new.ts';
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
import { publishPendingOutbox } from '../../services/coordinator/src/publish.ts';
import { reconcileQueueDispatches } from '../../services/coordinator/src/reconcile.ts';
import { composeUp } from '../../scripts/compose.mjs';
import { closeProofContext, createProofContext } from '../../scripts/pgboss-proof/context.mjs';
import {
  finalizeArtifactViaApi,
  seedFinalizedArtifact,
} from './artifact-finalize-required.helpers.ts';
import {
  attemptWorkerHeaders,
  platformHeaders,
  tenantHeaders,
  workerHeaders,
} from './publication-stack.helpers.ts';
import { seedPublication } from './query-wait.seed.ts';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';
import { proveReconciliationBoundary } from './reconciliation-boundary.proof.ts';
import { acquirePilotDatabase } from './postgres-baseline.context.ts';
import { validateBaseline, type PilotDatabase } from './postgres-baseline.helpers.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const SHA = 'e'.repeat(64);

function pilotAdminConnection(copy: PilotDatabase): pg.ClientConfig {
  const baseline = inject('agentdbFixtureBaseline');
  if (baseline === undefined) throw new Error('Owned pilot administrator metadata is missing');
  validateBaseline(baseline);
  if (
    copy.port !== baseline.port ||
    !new RegExp(`^agentdb_pilot_${baseline.runId}_[a-f0-9]{12}$`).test(copy.database)
  )
    throw new Error('Administrator connection is outside the owned pilot database');
  return {
    host: '127.0.0.1',
    port: copy.port,
    database: copy.database,
    user: 'agentdb_fixture',
    password: baseline.adminPassword,
  };
}

describe('pg-boss API delivery boundary', () => {
  let ctx: Awaited<ReturnType<typeof createProofContext>> | undefined;
  let pilot: PilotDatabase | undefined;
  let connection: (role: string) => PgBossConnection;
  let admin: pg.Client;
  let corePool: pg.Pool;
  let queuePool: pg.Pool;
  let coordinatorPool: pg.Pool;
  let queueCoordinatorPool: pg.Pool;
  let adapters: ReturnType<typeof createPgBossAdapters>;
  let server: ReturnType<typeof createAdminHttpServer>;
  let base: string;
  let artifactsDir: string;
  const ids: Record<string, string> = {};
  const post = async (path: string, body: unknown, headers: Record<string, string>) => {
    const requestBody =
      path === '/v1/worker/claims' &&
      body !== null &&
      typeof body === 'object' &&
      !Array.isArray(body) &&
      Object.keys(body).length === 0
        ? { poolId: ids.pool }
        : body;
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(requestBody),
    });
    return {
      status: response.status,
      body: response.status === 204 ? {} : ((await response.json()) as Record<string, unknown>),
    };
  };
  const ada = (key: string) => tenantHeaders('https://idp.example', 'ada', ids.tenantA!, key);
  const bev = (key: string) => tenantHeaders('https://idp.example', 'bev', ids.tenantB!, key);
  const putContent = async (
    path: string,
    body: string | Buffer,
    headers: Record<string, string>,
  ) => {
    const response = await fetch(`${base}${path}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream', ...headers },
      body,
    });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
  const worker = (key: string) => workerHeaders('agentdb.local', 'worker-1', key);
  const claimBoundDispatch = async (dispatchId: string, key: string) => {
    // Claims are intentionally untargeted. Isolate this fixture's job from
    // earlier cases that left other ready work in the same authorized pool.
    const selected = await admin.query(
      'SELECT queue_name,pgboss_job_id FROM core.queue_dispatches WHERE dispatch_id=$1::uuid',
      [dispatchId],
    );
    const queueName = String(selected.rows[0]?.queue_name ?? '');
    const jobId = String(selected.rows[0]?.pgboss_job_id ?? '');
    if (!queueName || !jobId) throw new Error(`fixture dispatch ${dispatchId} is not bound`);
    const deferred = await queuePool.query<{ id: string; start_after: Date }>(
      `WITH other_jobs AS (
         SELECT id,start_after FROM pgboss.job
          WHERE name=$1 AND id<>$2::uuid AND state IN ('created','retry')
          FOR UPDATE
       )
       UPDATE pgboss.job j SET start_after=clock_timestamp()+interval '1 day'
         FROM other_jobs o WHERE j.id=o.id
       RETURNING o.id,o.start_after`,
      [queueName, jobId],
    );
    try {
      const claimed = await post('/v1/worker/claims', {}, worker(key));
      if (claimed.status === 201 && claimed.body['dispatchId'] !== dispatchId) {
        throw new Error(`claimed a different dispatch than ${dispatchId}`);
      }
      return claimed;
    } finally {
      for (const job of deferred.rows) {
        await queuePool.query(
          `UPDATE pgboss.job SET start_after=$3::timestamptz
            WHERE name=$1 AND id=$2::uuid AND state IN ('created','retry')`,
          [queueName, job.id, job.start_after],
        );
      }
    }
  };
  const whileFrozen = async <T>(work: () => Promise<T>): Promise<T> => {
    await admin.query("UPDATE core.recovery_state SET mode='freeze' WHERE state_key='singleton'");
    try {
      return await work();
    } finally {
      await admin.query("UPDATE core.recovery_state SET mode='active' WHERE state_key='singleton'");
    }
  };

  beforeAll(async () => {
    pilot = await acquirePilotDatabase();
    if (pilot) {
      const copy = pilot;
      connection = (role: string): PgBossConnection => ({
        host: '127.0.0.1',
        port: copy.port,
        database: copy.database,
        user: role,
        password: copy.rolePassword,
      });
      // Bootstrap authority stays in this fixture client; runtime pools use role credentials.
      admin = new pg.Client(pilotAdminConnection(copy));
      await admin.connect();
    } else {
      ctx = await createProofContext();
      connection = ctx.connection;
      admin = new pg.Client({
        ...connection('agentdb_local'),
        password: ctx.env.POSTGRES_PASSWORD,
      });
      await composeUp({ paths: ctx.paths, env: ctx.env });
      await admin.connect();
      for (const sql of provisionRoleStatements(ctx.env)) await admin.query(sql);
      for (const sql of databaseHardenStatements()) await admin.query(sql);
      await admin.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
      await runCoreMigrations(root, connection('agentdb_migrator'), { mode: 'up' });
      for (const sql of queueInstallPreludeStatements()) await admin.query(sql);
      await installQueueSchema(connection('agentdb_queue_migrator'));
      for (const sql of queueOwnershipAndGrantStatements()) await admin.query(sql);
    }
    corePool = new pg.Pool({ ...connection('agentdb_api'), max: 8 });
    queuePool = new pg.Pool({ ...connection('agentdb_queue_api'), max: 8 });
    coordinatorPool = new pg.Pool({ ...connection('agentdb_coordinator'), max: 4 });
    queueCoordinatorPool = new pg.Pool({ ...connection('agentdb_queue_coordinator'), max: 2 });
    adapters = createPgBossAdapters(connection('agentdb_queue_api'));
    const queue = adapters.createTransactionalApiQueue();
    await queue.start();
    artifactsDir = await mkdtemp(join(tmpdir(), 'agentdb-a1-artifacts-'));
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
    await admin.query('SET ROLE agentdb_owner');
    await seedFinalizedArtifact((sql, values = []) => admin.query(sql, values), ids.tenantA!, {
      sha256: SHA,
      byteLength: 32,
      mediaType: 'application/octet-stream',
    });
  }, 240_000);

  afterAll(async () => {
    await server?.close().catch(() => undefined);
    await adapters?.stop().catch(() => undefined);
    await corePool?.end().catch(() => undefined);
    await queuePool?.end().catch(() => undefined);
    await coordinatorPool?.end().catch(() => undefined);
    await queueCoordinatorPool?.end().catch(() => undefined);
    await admin?.end().catch(() => undefined);
    if (pilot) await pilot.close();
    else if (ctx) await closeProofContext(ctx);
    if (artifactsDir) await rm(artifactsDir, { recursive: true, force: true });
  }, 120_000);

  it('isolates reconciliation reads and rejects unfenced runtime writes', async () => {
    await proveReconciliationBoundary(admin, connection, ids);
  });

  it('restricts the retry-hint function to the fenced queue API role', async () => {
    const signature = 'core.queue_fail_attempt(uuid,integer,text,text,uuid,boolean)';
    const metadata = await admin.query(
      `SELECT p.prosecdef, p.proconfig, pg_get_userbyid(p.proowner) AS owner
       FROM pg_proc p WHERE p.oid=$1::regprocedure`,
      [signature],
    );
    expect(metadata.rows).toEqual([
      {
        prosecdef: true,
        proconfig: ['search_path=pg_catalog'],
        owner: 'agentdb_owner',
      },
    ]);
    const granted = await admin.query(
      `SELECT r.rolname FROM pg_roles r
       WHERE r.rolname LIKE 'agentdb_%' AND NOT r.rolsuper
       AND has_function_privilege(r.oid,$1::regprocedure,'EXECUTE') ORDER BY r.rolname`,
      [signature],
    );
    expect(granted.rows.map((row) => row.rolname)).toEqual([
      'agentdb_migrator',
      'agentdb_owner',
      'agentdb_queue_api',
    ]);
    const publicGrant = await admin.query(
      `SELECT count(*)::integer AS n FROM pg_proc p,
       LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
       WHERE p.oid=$1::regprocedure AND a.grantee=0`,
      [signature],
    );
    expect(publicGrant.rows[0].n).toBe(0);
  });

  it('treats a not-yet-created action queue as an empty poll', async () => {
    const actionQueue = createCoordinatorActionQueue(
      coordinatorPool,
      adapters.createTransactionalApiQueue(),
    );
    expect(await actionQueue.claim('dispatch')).toBeUndefined();
    expect(await actionQueue.claim('reconcile')).toBeUndefined();
  }, 120_000);

  it('fences direct queue-role SQL mutations during recovery freeze', async () => {
    const id = "'00000000-0000-4000-8000-000000000001'::uuid";
    const hash = "decode('00','hex')";
    const calls: Array<[pg.Pool, string]> = [
      [corePool, `SELECT core.queue_delivery_target(${id},${id},'token')`],
      [queuePool, `SELECT core.queue_fail_attempt(${id},0,'token','retry',NULL::uuid)`],
      [queuePool, `SELECT core.queue_park_attempt(${id},0,'token',${id})`],
      [queuePool, `SELECT core.queue_admission_target(${id})`],
      [queuePool, `SELECT core.queue_bind_job(${id},${id})`],
      [queuePool, 'SELECT core.queue_transaction_targets()'],
      [queuePool, `SELECT core.queue_bind_transaction_job(${id},${id})`],
      [queuePool, `SELECT core.queue_reserve_mutation(${id},${id},'token','fail','key',${hash})`],
      [
        queuePool,
        `SELECT core.queue_finish_mutation(${id},${id},'fail','key',${hash},'{}'::jsonb)`,
      ],
      [queuePool, `SELECT core.queue_finalize_run_cancel(${id})`],
      [queuePool, `SELECT core.queue_run_cancel_jobs(${id})`],
      [corePool, `SELECT core.cmd_cancel_run(${id},0::bigint,'key',${hash})`],
      [queueCoordinatorPool, `SELECT core.queue_action_delivery_target(${id})`],
      [
        queueCoordinatorPool,
        `SELECT core.queue_record_action_delivery(${id},${id},${id},0,'dispatch','unknown')`,
      ],
      [
        queueCoordinatorPool,
        `SELECT core.queue_claim_action_delivery(${id},${id},'dispatch',1::bigint,${id},0)`,
      ],
      [queuePool, 'SELECT core.queue_action_transaction_targets()'],
      [queuePool, `SELECT core.queue_bind_action_job(${id},${id},'dispatch',1::bigint,${id})`],
      [queueCoordinatorPool, 'SELECT core.queue_timer_transaction_targets()'],
      [queueCoordinatorPool, `SELECT core.queue_bind_timer_job(${id},${id},${id})`],
      [
        queuePool,
        `SELECT core.mailbox_record_result(${id},'scan',${id},0,'key',${hash},'{}'::jsonb)`,
      ],
      [queuePool, `SELECT core.queue_finish_action_review_cancellation(${id})`],
      [coordinatorPool, 'SELECT core.queue_project_failed_jobs(20)'],
    ];
    await whileFrozen(async () => {
      for (const [pool, sql] of calls) {
        await expect(pool.query(sql)).rejects.toMatchObject({
          message: 'permission_denied',
          detail: 'recovery freeze',
        });
      }
    });
    const aliases = await admin.query(`SELECT count(*)::integer AS checked,
      bool_and(NOT has_function_privilege(role_name::name,p.oid,'EXECUTE')) AS sealed
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      CROSS JOIN (VALUES ('agentdb_api'),('agentdb_coordinator'),
        ('agentdb_queue_api'),('agentdb_queue_coordinator')) roles(role_name)
      WHERE n.nspname='core' AND p.proname LIKE '%_before_freeze_guard'`);
    expect(aliases.rows[0]).toMatchObject({ checked: 28 * 4, sealed: true });
  }, 120_000);

  it('binds a delayed timer and fires its exact wait only after fetched delivery', async () => {
    const opened = await post(
      '/v1/cases',
      { title: 'Queued timer' },
      ada(`timer-case-${randomUUID()}`),
    );
    expect(opened.status, JSON.stringify(opened.body)).toBe(201);
    const caseId = String(opened.body['caseId']);
    const dueAt = new Date(Date.now() + 2_000).toISOString();
    const wait = await post(
      `/v1/cases/${caseId}/waits`,
      { kind: 'time', dueAt, mandatory: true },
      ada(`timer-wait-${randomUUID()}`),
    );
    expect(wait.status, JSON.stringify(wait.body)).toBe(201);
    const bound = await admin.query(
      `SELECT t.timer_id,t.pgboss_job_id,j.name,j.state
       FROM core.timers t JOIN pgboss.job j ON j.id=t.pgboss_job_id
       WHERE t.wait_id=$1::uuid`,
      [wait.body['waitId']],
    );
    expect(bound.rows).toHaveLength(1);
    expect(bound.rows[0]).toMatchObject({ name: 'agentdb.timer', state: 'created' });
    const timerQueue = createCoordinatorTimerQueue(
      coordinatorPool,
      adapters.createTransactionalApiQueue(),
    );
    expect(await timerQueue.releaseDue()).toBe(0);
    await admin.query(
      "UPDATE core.timers SET due_at=clock_timestamp()-interval '1 second' WHERE timer_id=$1",
      [bound.rows[0].timer_id],
    );
    await admin.query(
      "UPDATE pgboss.job SET start_after=clock_timestamp()-interval '1 second' WHERE id=$1",
      [bound.rows[0].pgboss_job_id],
    );
    await whileFrozen(async () => {
      await expect(timerQueue.releaseDue()).rejects.toThrow(/permission_denied/);
      const unchanged = await admin.query('SELECT lifecycle FROM core.timers WHERE timer_id=$1', [
        bound.rows[0].timer_id,
      ]);
      expect(unchanged.rows[0].lifecycle).toBe('scheduled');
    });
    let released = 0;
    for (let retry = 0; retry < 8 && released === 0; retry += 1) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      released = await timerQueue.releaseDue();
    }
    expect(released).toBe(1);
    expect(await timerQueue.releaseDue()).toBe(0);
    const state = await admin.query(
      `SELECT t.lifecycle AS timer,w.lifecycle AS wait,j.state AS queue
       FROM core.timers t JOIN core.waits w USING(tenant_id,wait_id)
       JOIN pgboss.job j ON j.id=t.pgboss_job_id WHERE t.timer_id=$1::uuid`,
      [bound.rows[0].timer_id],
    );
    expect(state.rows[0]).toEqual({ timer: 'fired', wait: 'expired', queue: 'completed' });
    const events = await admin.query(
      `SELECT type_key,count(*)::integer AS n FROM core.events
       WHERE tenant_id=$1 AND payload->>'waitId'=$2
         AND type_key IN ('timer.fired','wait.expired') GROUP BY type_key ORDER BY type_key`,
      [ids.tenantA, wait.body['waitId']],
    );
    expect(events.rows).toEqual([
      { type_key: 'timer.fired', n: 1 },
      { type_key: 'wait.expired', n: 1 },
    ]);
  }, 120_000);

  it('requires a real admitted job and gives it to one worker', async () => {
    expect((await post('/v1/worker/claims', {}, worker('empty'))).status).toBe(204);
    const admitted = await post(
      '/v1/queries',
      {
        installationId: ids.installationA,
        input: { sha256: SHA },
      },
      ada('admit-1'),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    const jobs = await admin.query(
      "SELECT id,name,state,retry_count FROM pgboss.job WHERE name LIKE 'agentdb.work.%'",
    );
    expect(jobs.rows).toHaveLength(1);
    const commands = createCoordinatorCommandPort(coordinatorPool);
    const legacyQueue = adapters.createCoordinatorQueue();
    expect(await publishPendingOutbox(commands, legacyQueue)).toBe(0);
    expect(await reconcileQueueDispatches(commands, legacyQueue)).toBe(0);
    expect(
      (await admin.query("SELECT count(*)::int AS n FROM pgboss.job WHERE name='agentdb.work'"))
        .rows[0].n,
    ).toBe(0);
    const publication = await admin.query(
      `SELECT o.lifecycle,e.job_id FROM core.outbox_messages o
      JOIN core.outbox_delivery_evidence e USING(outbox_id)
      WHERE o.destination='queue.publication' AND e.job_id=$1`,
      [jobs.rows[0].id],
    );
    expect(publication.rows[0]).toEqual({ lifecycle: 'published', job_id: jobs.rows[0].id });
    expect((await admin.query('SELECT core.recovery_predicates_ok() AS ok')).rows[0].ok).toBe(true);
    const [first, second] = await Promise.all([
      post('/v1/worker/claims', {}, worker('claim-1')),
      post('/v1/worker/claims', {}, worker('claim-2')),
    ]);
    expect([first.status, second.status].sort()).toEqual([201, 204]);
    const claim = first.status === 201 ? first.body : second.body;
    const winningKey = first.status === 201 ? 'claim-1' : 'claim-2';
    expect((claim['release'] as Record<string, unknown>)['schemaSurface']).toBe(
      '000217__operator_bootstrap',
    );
    expect((claim['delivery'] as Record<string, unknown>)['jobId']).toBe(jobs.rows[0].id);
    expect((claim['delivery'] as Record<string, unknown>)['deliveryGeneration']).toBe(0);
    const retry = await post('/v1/worker/claims', {}, worker(winningKey));
    expect(retry.status, JSON.stringify(retry.body)).toBe(201);
    expect(retry.body['attemptId']).toBe(claim['attemptId']);
    expect(retry.body['token']).not.toBe(claim['token']);
    expect((retry.body['delivery'] as Record<string, unknown>)['jobId']).toBe(jobs.rows[0].id);
    const heartPath = `/v1/worker/attempts/${String(claim['attemptId'])}/heartbeat`;
    const heartbeat = await post(
      heartPath,
      { generation: claim['generation'] },
      attemptWorkerHeaders(String(retry.body['token']), 'heartbeat-1'),
    );
    expect(heartbeat.status, JSON.stringify(heartbeat.body)).toBe(200);
    const pool = await admin.query('SELECT pool_id FROM core.pool_workers LIMIT 1');
    await admin.query("UPDATE core.pool_workers SET status='disabled' WHERE pool_id=$1", [
      pool.rows[0].pool_id,
    ]);
    const revoked = await post(
      heartPath,
      { generation: claim['generation'] },
      attemptWorkerHeaders(String(retry.body['token']), 'heartbeat-2'),
    );
    expect(revoked.status).toBe(403);
    const revokedReplay = await post(
      heartPath,
      { generation: claim['generation'] },
      attemptWorkerHeaders(String(retry.body['token']), 'heartbeat-1'),
    );
    expect(revokedReplay.status).toBe(403);
  }, 120_000);

  it('replays a committed failure after its response is lost', async () => {
    await admin.query("UPDATE core.pool_workers SET status='active'");
    const admitted = await post(
      '/v1/queries',
      {
        installationId: ids.installationA,
        input: { sha256: SHA },
      },
      ada('admit-2'),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    const claim = await post('/v1/worker/claims', {}, worker('claim-3'));
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    const path = `/v1/worker/attempts/${String(claim.body['attemptId'])}/fail`;
    const headers = attemptWorkerHeaders(String(claim.body['token']), 'fail-1');
    const [failed, concurrentReplay] = await Promise.all([
      post(path, { generation: claim.body['generation'] }, headers),
      post(path, { generation: claim.body['generation'] }, headers),
    ]);
    expect(failed.status, JSON.stringify(failed.body)).toBe(200);
    expect(concurrentReplay).toEqual(failed);
    const replay = await post(path, { generation: claim.body['generation'] }, headers);
    expect(replay.status, JSON.stringify(replay.body)).toBe(200);
    expect(replay.body).toEqual(failed.body);
    const attempt = await admin.query(
      'SELECT lifecycle FROM core.work_attempts WHERE attempt_id=$1',
      [claim.body['attemptId']],
    );
    expect(attempt.rows[0].lifecycle).toBe('failed');
  }, 120_000);

  it.each([
    { retryable: undefined, limit: 2, deliveries: 3 },
    { retryable: false, limit: 9, deliveries: 3 },
    { retryable: false, limit: 1, deliveries: 2 },
    { retryable: true, limit: 3, deliveries: 4 },
  ])(
    'failure retry hint $retryable with limit $limit ends dead and never requeues',
    async ({ retryable, limit, deliveries }) => {
      // Decision work has no processing item, so admission fixes the budget at
      // three deliveries: COALESCE(max_attempts,3) and retryLimit=max-base-1.
      await admin.query("UPDATE core.pool_workers SET status='active'");
      const admitted = await post(
        '/v1/queries',
        { installationId: ids.installationA, input: { sha256: SHA } },
        ada(`fail-budget-admit-${randomUUID()}`),
      );
      expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
      const dispatchId = String(admitted.body['dispatchId']);
      const bound = await admin.query(
        `SELECT d.work_item_id,d.pgboss_job_id,j.retry_limit FROM core.queue_dispatches d
         JOIN pgboss.job j ON j.id=d.pgboss_job_id AND j.name=d.queue_name
        WHERE d.dispatch_id=$1::uuid`,
        [dispatchId],
      );
      expect(bound.rows[0].retry_limit).toBe(2);
      const jobId = String(bound.rows[0].pgboss_job_id);
      await admin.query('UPDATE pgboss.job SET retry_limit=$2 WHERE id=$1', [jobId, limit]);
      const outcomes: unknown[] = [];
      for (let n = 0; n < deliveries; n++) {
        // Skip the 60 s retry delay; the job, its retry count and its limit stay as pg-boss set them.
        await queuePool.query(
          `UPDATE pgboss.job SET start_after=clock_timestamp()
          WHERE id=$1::uuid AND state='retry'`,
          [jobId],
        );
        const claim = await claimBoundDispatch(
          dispatchId,
          `fail-budget-claim-${n}-${randomUUID()}`,
        );
        expect(claim.status, JSON.stringify(claim.body)).toBe(201);
        expect((claim.body['delivery'] as Record<string, unknown>)['jobId']).toBe(jobId);
        expect((claim.body['delivery'] as Record<string, unknown>)['deliveryGeneration']).toBe(n);
        const failed = await post(
          `/v1/worker/attempts/${String(claim.body['attemptId'])}/fail`,
          {
            generation: claim.body['generation'],
            ...(retryable === undefined ? {} : { retryable }),
          },
          attemptWorkerHeaders(String(claim.body['token']), `fail-budget-${n}-${randomUUID()}`),
        );
        expect(failed.status, JSON.stringify(failed.body)).toBe(200);
        outcomes.push(failed.body['outcome']);
        const work = await admin.query(
          'SELECT lifecycle FROM core.work_items WHERE work_item_id=$1',
          [bound.rows[0].work_item_id],
        );
        expect(work.rows[0].lifecycle).toBe(n < deliveries - 1 ? 'queued' : 'dead');
      }
      expect(outcomes).toEqual([
        ...Array.from({ length: deliveries - 1 }, () => 'retryable_failure'),
        'review_required',
      ]);
      const terminal = await admin.query(
        `SELECT w.lifecycle AS work,r.lifecycle AS run,d.lifecycle AS dispatch,j.state AS job,
         j.retry_count,
         (SELECT count(*)::int FROM core.work_attempts a WHERE a.tenant_id=w.tenant_id
           AND a.work_item_id=w.work_item_id) AS attempts,
         (SELECT count(*)::int FROM core.queue_dispatches q WHERE q.tenant_id=w.tenant_id
           AND q.work_item_id=w.work_item_id) AS dispatches,
         (SELECT count(*)::int FROM core.events e WHERE e.tenant_id=w.tenant_id
           AND e.type_key='work.dead' AND e.payload->>'workItemId'=w.work_item_id::text) AS dead_events
       FROM core.queue_dispatches d
       JOIN core.work_items w ON w.tenant_id=d.tenant_id AND w.work_item_id=d.work_item_id
       JOIN core.runs r ON r.tenant_id=w.tenant_id AND r.run_id=w.run_id
       JOIN pgboss.job j ON j.id=d.pgboss_job_id AND j.name=d.queue_name
      WHERE d.dispatch_id=$1::uuid`,
        [dispatchId],
      );
      expect(terminal.rows[0]).toMatchObject({
        work: 'dead',
        run: 'failed',
        dispatch: 'settled',
        job: 'failed',
        retry_count: deliveries - 1,
        attempts: deliveries,
        dispatches: 1,
        dead_events: 1,
      });
      // A terminal pg-boss job is never fetched again: the pool has nothing for this dispatch.
      const after = await claimBoundDispatch(dispatchId, `fail-budget-after-${randomUUID()}`);
      expect(after.status).toBe(204);
    },
    120_000,
  );

  it('serializes a shared mutation key across two active attempts', async () => {
    for (const key of ['a', 'b']) {
      const admitted = await post(
        '/v1/queries',
        { installationId: ids.installationA, input: { sha256: SHA } },
        ada(`collision-admit-${key}`),
      );
      expect(admitted.status).toBe(202);
    }
    const first = await post('/v1/worker/claims', {}, worker('collision-claim-a'));
    const second = await post('/v1/worker/claims', {}, worker('collision-claim-b'));
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body['attemptId']).not.toBe(first.body['attemptId']);
    const responses = await Promise.all(
      [first, second].map((claim) =>
        post(
          `/v1/worker/attempts/${String(claim.body['attemptId'])}/heartbeat`,
          { generation: claim.body['generation'] },
          attemptWorkerHeaders(String(claim.body['token']), 'collision-heartbeat'),
        ),
      ),
    );
    expect(responses.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(responses.find((result) => result.status === 409)?.body['code']).toBe(
      'idempotency_conflict',
    );
  }, 120_000);

  it('rejects an expired delivery before and after real pg-boss redelivery', async () => {
    const admitted = await post(
      '/v1/queries',
      {
        installationId: ids.installationA,
        input: { sha256: SHA },
      },
      ada('admit-3'),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    const first = await post('/v1/worker/claims', {}, worker('claim-expire-1'));
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const delivery = first.body['delivery'] as Record<string, unknown>;
    const jobId = String(delivery['jobId']);
    const queueName = (await admin.query('SELECT name FROM pgboss.job WHERE id=$1', [jobId]))
      .rows[0].name as string;
    const execution = await post(
      `/v1/worker/attempts/${String(first.body['attemptId'])}/executions`,
      { generation: first.body['generation'] },
      attemptWorkerHeaders(String(first.body['token']), 'expiring-execution'),
    );
    expect(execution.status, JSON.stringify(execution.body)).toBe(201);
    await admin.query(
      `UPDATE core.work_attempts SET lease_expires_at=clock_timestamp()-interval '1 second'
      WHERE attempt_id=$1`,
      [first.body['attemptId']],
    );
    const expiry = await createCoordinatorCommandPort(coordinatorPool).execute({
      name: 'coordinator.attempts.expire',
      input: { limit: 10 },
      fence: 'attempt',
    });
    expect(expiry).toEqual([]);
    expect(
      (
        await admin.query('SELECT lifecycle FROM core.work_attempts WHERE attempt_id=$1', [
          first.body['attemptId'],
        ])
      ).rows[0].lifecycle,
    ).toBe('active');
    const path = `/v1/worker/attempts/${String(first.body['attemptId'])}/heartbeat`;
    const liveHeaders = attemptWorkerHeaders(String(first.body['token']), 'live-heartbeat');
    expect((await post(path, { generation: first.body['generation'] }, liveHeaders)).status).toBe(
      200,
    );
    await admin.query(
      `UPDATE pgboss.job SET started_on=clock_timestamp()-interval '3 seconds',
      expire_seconds=1,retry_delay=0 WHERE id=$1`,
      [jobId],
    );
    const staleReplay = await post(path, { generation: first.body['generation'] }, liveHeaders);
    expect(staleReplay.status).toBe(409);
    const staleBefore = await post(
      path,
      { generation: first.body['generation'] },
      attemptWorkerHeaders(String(first.body['token']), 'expired-before'),
    );
    expect(staleBefore.status).toBe(409);
    const staleEvidence = await post(
      `/v1/worker/executions/${String(execution.body['executionId'])}/evidence`,
      { generation: first.body['generation'], sha256: SHA },
      attemptWorkerHeaders(String(first.body['token']), 'expired-evidence'),
    );
    expect(staleEvidence.status).toBe(409);
    const supervisor = new PgBoss({
      ...connection('agentdb_queue_coordinator'),
      schema: 'pgboss',
      migrate: false,
      createSchema: false,
      supervise: false,
      schedule: false,
    });
    try {
      await supervisor.start();
      await supervisor.supervise(queueName);
    } finally {
      await supervisor.stop({ graceful: false, timeout: 1000 });
    }
    const second = await post('/v1/worker/claims', {}, worker('claim-expire-2'));
    expect(second.status, JSON.stringify(second.body)).toBe(201);
    expect((second.body['delivery'] as Record<string, unknown>)['jobId']).toBe(jobId);
    expect((second.body['delivery'] as Record<string, unknown>)['deliveryGeneration']).toBe(1);
    expect(second.body['attemptId']).not.toBe(first.body['attemptId']);
    const reusedKey = await post(
      `/v1/worker/attempts/${String(second.body['attemptId'])}/heartbeat`,
      { generation: second.body['generation'] },
      attemptWorkerHeaders(String(second.body['token']), 'live-heartbeat'),
    );
    expect(reusedKey.status).toBe(409);
    const staleAfter = await post(
      path,
      { generation: first.body['generation'] },
      attemptWorkerHeaders(String(first.body['token']), 'expired-after'),
    );
    expect(staleAfter.status).toBe(409);
  }, 120_000);

  it('cancels active run work and its pg-boss job atomically', async () => {
    const admitted = await post(
      '/v1/queries',
      {
        installationId: ids.installationA,
        input: { sha256: SHA },
      },
      ada('admit-cancel'),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    const claim = await post('/v1/worker/claims', {}, worker('claim-cancel'));
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    const runId = String(admitted.body['runId']);
    const run = await admin.query('SELECT version FROM core.runs WHERE run_id=$1', [runId]);
    const cancelled = await post(
      `/v1/runs/${runId}/cancel`,
      {
        expectedVersion: Number(run.rows[0].version),
      },
      ada('cancel-run'),
    );
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    const replay = await post(
      `/v1/runs/${runId}/cancel`,
      {
        expectedVersion: Number(run.rows[0].version),
      },
      ada('cancel-run'),
    );
    expect(replay).toEqual(cancelled);
    const jobId = String((claim.body['delivery'] as Record<string, unknown>)['jobId']);
    expect(
      (await admin.query('SELECT state FROM pgboss.job WHERE id=$1', [jobId])).rows[0].state,
    ).toBe('cancelled');
    const stale = await post(
      `/v1/worker/attempts/${String(claim.body['attemptId'])}/heartbeat`,
      { generation: claim.body['generation'] },
      attemptWorkerHeaders(String(claim.body['token']), 'cancelled-heartbeat'),
    );
    expect(stale.status).toBe(409);
  }, 120_000);

  it.each([
    { retryable: undefined, maxAttempts: 2, deliveries: 2 },
    { retryable: false, maxAttempts: 10, deliveries: 3 },
    { retryable: false, maxAttempts: 1, deliveries: 1 },
    { retryable: true, maxAttempts: 4, deliveries: 4 },
  ])(
    'processing failure before execution: hint $retryable budget $maxAttempts',
    async ({ retryable, maxAttempts, deliveries }) => {
      const suffix = randomUUID();
      const source = await finalizeArtifactViaApi(
        { post, putContent, ada },
        `A1 processing source ${suffix}`,
        `a1-source-${suffix}`,
      );
      const envelope = await finalizeArtifactViaApi(
        { post, putContent, ada },
        JSON.stringify({ sourceArtifactId: source.artifactId }),
        `a1-envelope-${suffix}`,
      );
      const admitted = await post(
        '/v1/processing-items/admit',
        {
          namespace: 'a1:retry',
          sourceArtifactId: source.artifactId,
          contentSha256: source.sha256,
          configurationSha256: 'a'.repeat(64),
          installationId: ids.installationA,
          maxAttempts,
          retryDelaySeconds: 1,
          inputAttachments: [
            {
              artifactId: source.artifactId,
              sha256: source.sha256,
              byteLength: source.byteLength,
              mediaType: source.mediaType,
            },
          ],
          intake: {
            source: 'test',
            externalEventId: `a1-processing-retry-${suffix}`,
            artifactId: envelope.artifactId,
            sourceType: 'test.document',
            artifact: {
              sha256: envelope.sha256,
              byteLength: envelope.byteLength,
              mediaType: envelope.mediaType,
              classification: envelope.classification,
            },
          },
        },
        ada(`processing-admit-${suffix}`),
      );
      expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
      let finalJobId = '';
      for (let n = 0; n < deliveries; n++) {
        if (n > 0) await new Promise((resolve) => setTimeout(resolve, 1200));
        const claim = await claimBoundDispatch(
          String(admitted.body['dispatchId']),
          `processing-claim-${suffix}-${n}`,
        );
        expect(claim.status, JSON.stringify(claim.body)).toBe(201);
        const delivery = claim.body['delivery'] as Record<string, unknown>;
        expect(delivery['deliveryGeneration']).toBe(n);
        finalJobId = String(delivery['jobId']);
        const path = `/v1/worker/attempts/${String(claim.body['attemptId'])}/fail`;
        const body = {
          generation: claim.body['generation'],
          ...(retryable === undefined ? {} : { retryable }),
        };
        const headers = attemptWorkerHeaders(
          String(claim.body['token']),
          `processing-fail-${suffix}-${n}`,
        );
        if (n === 0) {
          const stale = await post(
            path,
            { ...body, generation: Number(body.generation) + 1 },
            attemptWorkerHeaders(String(claim.body['token']), `processing-stale-${suffix}`),
          );
          expect(stale.status).toBe(409);
          expect(
            (await admin.query('SELECT retry_limit FROM pgboss.job WHERE id=$1', [finalJobId]))
              .rows[0].retry_limit,
          ).toBe(maxAttempts - 1);
        }
        const failed = await post(path, body, headers);
        expect(failed.status, JSON.stringify(failed.body)).toBe(200);
        expect(await post(path, body, headers)).toEqual(failed);
        const conflict = await post(path, { ...body, retryable: retryable !== true }, headers);
        expect(conflict.status).toBe(409);
        expect(conflict.body['code']).toBe('idempotency_conflict');
        expect(failed.body['outcome']).toBe(
          n < deliveries - 1 ? 'retryable_failure' : 'review_required',
        );
      }
      expect(
        (await admin.query('SELECT state FROM pgboss.job WHERE id=$1', [finalJobId])).rows[0].state,
      ).toBe('failed');
      expect(
        (
          await admin.query('SELECT state FROM core.processing_items WHERE processing_id=$1', [
            admitted.body['processingId'],
          ])
        ).rows[0].state,
      ).toBe('review_required');
      const terminal = await admin.query(
        `SELECT w.work_item_id,
        (SELECT count(*)::int FROM core.events e WHERE e.tenant_id=w.tenant_id
          AND e.type_key='work.dead' AND e.payload->>'workItemId'=w.work_item_id::text) AS dead_events,
        (SELECT count(*)::int FROM core.events e WHERE e.tenant_id=w.tenant_id
          AND e.type_key='run.failed' AND e.payload->>'workItemId'=w.work_item_id::text) AS run_failed_events,
        (SELECT count(*)::int FROM core.signals s WHERE s.tenant_id=w.tenant_id
          AND s.normalized_code='WORK_RETRY_BUDGET_EXHAUSTED'
          AND s.source_identity='work:exhausted:'||w.root_work_item_id::text||':policy:1') AS signals
       FROM core.processing_items p JOIN core.work_items w USING(tenant_id,work_item_id)
       WHERE p.processing_id=$1`,
        [admitted.body['processingId']],
      );
      expect(terminal.rows[0]).toMatchObject({ dead_events: 1, run_failed_events: 1, signals: 1 });
      const counts = await admin.query(
        `SELECT
      (SELECT count(*)::int FROM core.work_attempts WHERE work_item_id=$1) AS attempts,
      (SELECT count(*)::int FROM core.executions e JOIN core.work_attempts a USING (tenant_id,attempt_id)
       WHERE a.work_item_id=$1) AS executions`,
        [terminal.rows[0].work_item_id],
      );
      expect(counts.rows[0]).toEqual({ attempts: deliveries, executions: 0 });
      const after = await claimBoundDispatch(
        String(admitted.body['dispatchId']),
        `processing-after-${suffix}`,
      );
      expect(after.status).toBe(204);
    },
    120_000,
  );

  it('projects a terminal pg-boss timeout only from a fetched maintenance job, exactly once', async () => {
    const admitted = await post(
      '/v1/queries',
      { installationId: ids.installationA, input: { sha256: SHA } },
      ada(`terminal-timeout-${randomUUID()}`),
    );
    expect(admitted.status).toBe(202);
    const claim = await post('/v1/worker/claims', {}, worker(`terminal-claim-${randomUUID()}`));
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    const execution = await post(
      `/v1/worker/attempts/${String(claim.body['attemptId'])}/executions`,
      { generation: claim.body['generation'] },
      attemptWorkerHeaders(String(claim.body['token']), `terminal-execution-${randomUUID()}`),
    );
    expect(execution.status, JSON.stringify(execution.body)).toBe(201);
    const jobId = String((claim.body['delivery'] as Record<string, unknown>)['jobId']);
    const job = await admin.query('SELECT name,state FROM pgboss.job WHERE id=$1', [jobId]);
    expect(job.rows[0].state).toBe('active');
    const project = () =>
      createCoordinatorCommandPort(coordinatorPool).execute({
        name: 'coordinator.queue.project_failed',
        input: { limit: 20 },
        fence: 'queue',
      });
    expect(await project()).toEqual([]);
    expect(
      (
        await admin.query('SELECT lifecycle FROM core.work_attempts WHERE attempt_id=$1', [
          claim.body['attemptId'],
        ])
      ).rows[0].lifecycle,
    ).toBe('active');
    await admin.query(
      `UPDATE pgboss.job SET retry_limit=0,retry_delay=0,
        started_on=clock_timestamp()-interval '3 seconds',expire_seconds=1
       WHERE id=$1`,
      [jobId],
    );
    // pg-boss gates supervision per queue, and earlier tests may have advanced
    // monitor_on for this shared worker queue.
    await queueCoordinatorPool.query(
      `UPDATE pgboss.queue SET monitor_on=clock_timestamp()-interval '2 minutes'
       WHERE name=$1`,
      [job.rows[0].name],
    );
    const supervisor = new PgBoss({
      ...connection('agentdb_queue_coordinator'),
      schema: 'pgboss',
      migrate: false,
      createSchema: false,
      supervise: false,
      schedule: false,
    });
    try {
      await supervisor.start();
      await supervisor.supervise(String(job.rows[0].name));
    } finally {
      await supervisor.stop({ graceful: false, timeout: 1000 });
    }
    expect(
      (await admin.query('SELECT state FROM pgboss.job WHERE id=$1', [jobId])).rows[0].state,
    ).toBe('failed');
    expect(
      (
        await admin.query('SELECT lifecycle FROM core.work_attempts WHERE attempt_id=$1', [
          claim.body['attemptId'],
        ])
      ).rows[0].lifecycle,
    ).toBe('active');
    const maintenanceAdapters = createPgBossAdapters(connection('agentdb_queue_coordinator'));
    const maintenance = maintenanceAdapters.createCoordinatorMaintenanceQueue();
    const sender = new PgBoss({
      ...connection('agentdb_queue_coordinator'),
      schema: 'pgboss',
      migrate: false,
      createSchema: false,
      supervise: false,
      schedule: false,
    });
    try {
      await maintenance.startFailedWorkProjection(async () => {
        await project();
      });
      await sender.start();
      for (let n = 0; n < 2; n++) {
        const maintenanceId = await sender.send(
          'agentdb.maintenance.failed_work',
          { kind: 'failed_work' },
          { retryLimit: 0 },
        );
        const deadline = Date.now() + 20_000;
        let state = '';
        while (Date.now() < deadline) {
          state =
            (await admin.query('SELECT state FROM pgboss.job WHERE id=$1', [maintenanceId])).rows[0]
              ?.state ?? '';
          if (state === 'completed') break;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        expect(state).toBe('completed');
      }
    } finally {
      await maintenance.stop().catch(() => undefined);
      await maintenanceAdapters.stop().catch(() => undefined);
      await sender.stop({ graceful: false, timeout: 1000 }).catch(() => undefined);
    }
    const projected = await admin.query(
      `SELECT a.lifecycle AS attempt,w.lifecycle AS work,r.lifecycle AS run,
         (SELECT count(*)::int FROM core.events e WHERE e.tenant_id=w.tenant_id
           AND e.type_key='work.dead' AND e.payload->>'workItemId'=w.work_item_id::text) AS dead_events,
         (SELECT count(*)::int FROM core.events e WHERE e.tenant_id=w.tenant_id
           AND e.type_key='run.failed' AND e.payload->>'workItemId'=w.work_item_id::text) AS run_failed_events,
         (SELECT count(*)::int FROM core.events e WHERE e.tenant_id=w.tenant_id
           AND e.type_key='attempt.expired' AND e.payload->>'attemptId'=a.attempt_id::text) AS expired_events,
         (SELECT count(*)::int FROM core.signals s WHERE s.tenant_id=w.tenant_id
           AND s.normalized_code='WORK_RETRY_BUDGET_EXHAUSTED'
           AND s.source_identity='work:exhausted:'||w.root_work_item_id::text||':policy:1') AS signals
       FROM core.work_attempts a JOIN core.work_items w USING(tenant_id,work_item_id)
       JOIN core.runs r ON r.tenant_id=w.tenant_id AND r.run_id=w.run_id
       WHERE a.attempt_id=$1`,
      [claim.body['attemptId']],
    );
    expect(projected.rows[0]).toMatchObject({
      attempt: 'expired',
      work: 'dead',
      run: 'failed',
      dead_events: 1,
      run_failed_events: 1,
      expired_events: 1,
      signals: 1,
    });
    expect(
      (
        await admin.query('SELECT lifecycle FROM core.executions WHERE execution_id=$1', [
          execution.body['executionId'],
        ])
      ).rows[0].lifecycle,
    ).toBe('interrupted');
    expect(await project()).toEqual([]);
  }, 120_000);

  it('parks a fetched attempt with one atomically bound successor and replays once', async () => {
    const oldPark = await admin.query(`SELECT
      to_regprocedure('core.cmd_park_attempt(uuid,integer)') IS NULL AS direct_absent,
      to_regprocedure('core.queue_park_attempt(uuid,integer,text)') IS NULL AS queue_absent,
      NOT has_function_privilege('agentdb_queue_api',
        'core.queue_park_attempt_unbound(uuid,integer,text)', 'EXECUTE') AS alias_sealed`);
    expect(oldPark.rows[0]).toMatchObject({
      direct_absent: true,
      queue_absent: true,
      alias_sealed: true,
    });
    const admitted = await post(
      '/v1/queries',
      { installationId: ids.installationA, input: { sha256: SHA } },
      ada(`park-admit-${randomUUID()}`),
    );
    expect(admitted.status).toBe(202);
    const claim = await claimBoundDispatch(
      String(admitted.body['dispatchId']),
      `park-claim-${randomUUID()}`,
    );
    expect(claim.status).toBe(201);
    const attemptId = String(claim.body['attemptId']);
    const token = String(claim.body['token']);
    const execution = await post(
      `/v1/worker/attempts/${attemptId}/executions`,
      { generation: claim.body['generation'] },
      attemptWorkerHeaders(token, `park-exec-${randomUUID()}`),
    );
    expect(execution.status).toBe(201);
    const v2Payload = {
      format: 'agentdb.checkpoint.v2',
      cursor: { kind: 'deterministic', value: 'park' },
      completedActions: [],
      pendingWaits: [],
      pendingActions: [],
      resumeFormat: 'agentdb.checkpoint.v2',
    };
    let checkpoint = await post(
      `/v1/worker/executions/${String(execution.body['executionId'])}/checkpoints`,
      {
        generation: claim.body['generation'],
        payload: v2Payload,
      },
      attemptWorkerHeaders(token, `park-checkpoint-${randomUUID()}`),
    );
    expect(checkpoint.status).toBe(201);
    const path = `/v1/worker/attempts/${attemptId}/park`;
    const wrongCheckpoint = await post(
      path,
      { generation: claim.body['generation'], checkpointId: randomUUID() },
      attemptWorkerHeaders(token, `park-wrong-checkpoint-${randomUUID()}`),
    );
    expect([409, 422]).toContain(wrongCheckpoint.status);
    const wrongGeneration = await post(
      path,
      {
        generation: Number(claim.body['generation']) + 1,
        checkpointId: checkpoint.body['checkpointId'],
      },
      attemptWorkerHeaders(token, `park-wrong-generation-${randomUUID()}`),
    );
    expect(wrongGeneration.status).toBe(409);
    const newerV1 = await post(
      `/v1/worker/executions/${String(execution.body['executionId'])}/checkpoints`,
      { generation: claim.body['generation'], payload: { format: 'agentdb.checkpoint.v1' } },
      attemptWorkerHeaders(token, `park-v1-after-v2-${randomUUID()}`),
    );
    expect(newerV1.status).toBe(201);
    const staleV2Park = await post(
      path,
      { generation: claim.body['generation'], checkpointId: checkpoint.body['checkpointId'] },
      attemptWorkerHeaders(token, `park-stale-v2-${randomUUID()}`),
    );
    expect(staleV2Park.status).toBe(409);
    expect(staleV2Park.body['code']).toBe('completion_requirements_unmet');
    checkpoint = await post(
      `/v1/worker/executions/${String(execution.body['executionId'])}/checkpoints`,
      { generation: claim.body['generation'], payload: v2Payload },
      attemptWorkerHeaders(token, `park-current-v2-${randomUUID()}`),
    );
    expect(checkpoint.status).toBe(201);
    const headers = attemptWorkerHeaders(token, `park-settle-${randomUUID()}`);
    const parkRequest = {
      generation: claim.body['generation'],
      checkpointId: checkpoint.body['checkpointId'],
    };
    const parked = await post(path, parkRequest, headers);
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    expect(parked.body['waiting']).toBe(false);
    expect(parked.body['checkpointId']).toBe(checkpoint.body['checkpointId']);
    expect(parked.body['priorExecutionId']).toBe(execution.body['executionId']);
    expect(await post(path, parkRequest, headers)).toEqual(parked);
    const changedReplay = await post(path, { ...parkRequest, checkpointId: randomUUID() }, headers);
    expect(changedReplay.status).toBe(409);
    expect(changedReplay.body['code']).toBe('idempotency_conflict');
    const bound = await admin.query(
      `SELECT d.dispatch_id,d.pgboss_job_id,j.state,j.retry_limit,
         d.cutover_attempts_consumed,d.cutover_max_attempts
       FROM core.queue_dispatches d JOIN pgboss.job j ON j.id=d.pgboss_job_id
       WHERE d.supersedes_dispatch_id=$1`,
      [claim.body['dispatchId']],
    );
    expect(bound.rows).toHaveLength(1);
    expect(bound.rows[0].state).toBe('created');
    expect(bound.rows[0]).toMatchObject({
      retry_limit: 1,
      cutover_attempts_consumed: 1,
      cutover_max_attempts: 3,
    });
    const successor = await claimBoundDispatch(
      String(bound.rows[0].dispatch_id),
      `park-next-${randomUUID()}`,
    );
    expect(successor.status, JSON.stringify(successor.body)).toBe(201);
    expect(successor.body['dispatchId']).toBe(bound.rows[0].dispatch_id);
    expect(successor.body['runId']).toBe(claim.body['runId']);
    expect(successor.body['workItemId']).toBe(claim.body['workItemId']);
    expect(successor.body['parents']).toEqual(claim.body['parents']);
    expect(successor.body['resume']).toMatchObject({
      checkpointId: checkpoint.body['checkpointId'],
      checkpointFormat: 'agentdb.checkpoint.v2',
      priorExecutionId: execution.body['executionId'],
      artifactId: checkpoint.body['checkpointId'],
    });
  }, 120_000);

  it('moves a processing item to the bound successor when its worker parks', async () => {
    const suffix = randomUUID();
    const source = await finalizeArtifactViaApi(
      { post, putContent, ada },
      `processing park source ${suffix}`,
      `processing-park-source-${suffix}`,
    );
    const envelope = await finalizeArtifactViaApi(
      { post, putContent, ada },
      JSON.stringify({ sourceArtifactId: source.artifactId }),
      `processing-park-envelope-${suffix}`,
    );
    const admitted = await post(
      '/v1/processing-items/admit',
      {
        namespace: 'a1:park',
        sourceArtifactId: source.artifactId,
        contentSha256: source.sha256,
        configurationSha256: 'a'.repeat(64),
        installationId: ids.installationA,
        maxAttempts: 3,
        retryDelaySeconds: 1,
        inputAttachments: [
          {
            artifactId: source.artifactId,
            sha256: source.sha256,
            byteLength: source.byteLength,
            mediaType: source.mediaType,
          },
        ],
        intake: {
          source: 'test',
          externalEventId: `processing-park-${suffix}`,
          artifactId: envelope.artifactId,
          sourceType: 'test.document',
          artifact: {
            sha256: envelope.sha256,
            byteLength: envelope.byteLength,
            mediaType: envelope.mediaType,
            classification: envelope.classification,
          },
        },
      },
      ada(`processing-park-admit-${suffix}`),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    const first = await claimBoundDispatch(
      String(admitted.body['dispatchId']),
      `processing-park-claim-${suffix}`,
    );
    expect(first.status).toBe(201);
    const attemptId = String(first.body['attemptId']);
    const token = String(first.body['token']);
    const execution = await post(
      `/v1/worker/attempts/${attemptId}/executions`,
      { generation: first.body['generation'] },
      attemptWorkerHeaders(token, `processing-park-exec-${suffix}`),
    );
    expect(execution.status).toBe(201);
    const checkpoint = await post(
      `/v1/worker/executions/${String(execution.body['executionId'])}/checkpoints`,
      {
        generation: first.body['generation'],
        payload: {
          format: 'agentdb.checkpoint.v2',
          cursor: { kind: 'deterministic', value: 'park' },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          resumeFormat: 'agentdb.checkpoint.v2',
        },
      },
      attemptWorkerHeaders(token, `processing-park-checkpoint-${suffix}`),
    );
    expect(checkpoint.status).toBe(201);
    const parked = await post(
      `/v1/worker/attempts/${attemptId}/park`,
      { generation: first.body['generation'], checkpointId: checkpoint.body['checkpointId'] },
      attemptWorkerHeaders(token, `processing-park-settle-${suffix}`),
    );
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    expect(parked.body['waiting']).toBe(false);
    const successor = await admin.query(
      `SELECT p.state,p.attempts,p.dispatch_id,d.pgboss_job_id,j.retry_limit
       FROM core.processing_items p JOIN core.queue_dispatches d
         ON d.tenant_id=p.tenant_id AND d.dispatch_id=p.dispatch_id
       JOIN pgboss.job j ON j.id=d.pgboss_job_id
       WHERE p.processing_id=$1`,
      [admitted.body['processingId']],
    );
    expect(successor.rows[0]).toMatchObject({ state: 'retry', attempts: 1, retry_limit: 1 });
    expect(successor.rows[0].dispatch_id).not.toBe(first.body['dispatchId']);
    const second = await claimBoundDispatch(
      String(successor.rows[0].dispatch_id),
      `processing-park-next-${suffix}`,
    );
    expect(second.status, JSON.stringify(second.body)).toBe(201);
    expect(second.body['dispatchId']).toBe(successor.rows[0].dispatch_id);
    expect(second.body['runId']).toBe(first.body['runId']);
    expect(second.body['workItemId']).toBe(first.body['workItemId']);
    expect(second.body['processing']).toMatchObject({
      processingId: (first.body['processing'] as Record<string, unknown>)['processingId'],
    });
    expect(second.body['resume']).toMatchObject({
      checkpointId: checkpoint.body['checkpointId'],
      checkpointFormat: 'agentdb.checkpoint.v2',
      priorExecutionId: execution.body['executionId'],
    });
    expect(
      (
        await admin.query(
          'SELECT state,attempts FROM core.processing_items WHERE processing_id=$1',
          [admitted.body['processingId']],
        )
      ).rows[0],
    ).toMatchObject({ state: 'processing', attempts: 2 });
  }, 120_000);

  it('binds nested core producers in the caller transaction and replays without another job', async () => {
    const uow = createApiRequestUnitOfWork(corePool, {
      queue: adapters.createTransactionalApiQueue(),
    });
    const command = {
      name: 'queries.accept',
      input: { installationId: ids.installationA, inputSha256: SHA, idempotencyKey: 'a2-capture' },
    };
    const invoke = () =>
      uow.run(
        {
          scope: 'tenant',
          tenantId: ids.tenantA!,
          principalId: ids.ada!,
          requestId: randomUUID(),
          correlationId: randomUUID(),
        },
        (scope) => scope.commands.execute(command),
      );
    const before = Number((await admin.query('SELECT count(*) AS n FROM pgboss.job')).rows[0].n);
    const first = (await invoke()) as Record<string, unknown>;
    const job = await admin.query("SELECT id FROM pgboss.job j WHERE j.data->>'dispatchId'=$1", [
      first['dispatchId'],
    ]);
    expect(job.rows).toHaveLength(1);
    expect(
      (
        await admin.query('SELECT pgboss_job_id FROM core.queue_dispatches WHERE dispatch_id=$1', [
          first['dispatchId'],
        ])
      ).rows[0].pgboss_job_id,
    ).toBe(job.rows[0].id);
    const replay = await invoke();
    expect(replay).toEqual(first);
    expect(Number((await admin.query('SELECT count(*) AS n FROM pgboss.job')).rows[0].n)).toBe(
      before + 1,
    );
  }, 120_000);

  it('captures a dispatch inserted in a SAVEPOINT and commits one stable business key', async () => {
    const client = await corePool.connect();
    const key = `a2-savepoint-${randomUUID()}`;
    const nonce = randomUUID();
    let dispatchId = '';
    try {
      await client.query('BEGIN');
      await beginRequest(client, {
        scope: 'tenant',
        tenantId: ids.tenantA!,
        principalId: ids.ada!,
        requestId: randomUUID(),
        correlationId: randomUUID(),
      });
      await client.query('SELECT set_config($1,$2,true)', [
        'agentdb.queue_transaction_nonce',
        nonce,
      ]);
      await client.query('SAVEPOINT nested_producer');
      const result = (await createCommandPort(client).execute({
        name: 'queries.accept',
        input: { installationId: ids.installationA, inputSha256: SHA, idempotencyKey: key },
      })) as Record<string, unknown>;
      dispatchId = String(result['dispatchId']);
      await client.query('RELEASE SAVEPOINT nested_producer');
      expect(
        (
          await client.query(
            `SELECT dispatch_id FROM core.queue_dispatches
        WHERE queue_transaction_nonce=$1`,
            [nonce],
          )
        ).rows,
      ).toHaveLength(1);
      expect(
        await bindNewQueueDispatches(
          client,
          adapters.createTransactionalApiQueue(),
          'agentdb_queue_api',
        ),
      ).toBe(1);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    const row = await admin.query(
      `SELECT d.business_key,d.job_id,w.root_work_item_id,
      j.data->>'businessKey' AS payload_key,t.transition_version
      FROM core.queue_dispatches d JOIN core.work_items w USING(tenant_id,work_item_id)
      JOIN pgboss.job j ON j.id=d.pgboss_job_id
      JOIN core.queue_transition_keys t USING(tenant_id,dispatch_id)
      WHERE d.dispatch_id=$1`,
      [dispatchId],
    );
    expect(row.rows).toHaveLength(1);
    expect(row.rows[0].business_key).toBe(`work:${row.rows[0].root_work_item_id}`);
    expect(row.rows[0].payload_key).toBe(row.rows[0].business_key);
    expect(row.rows[0].job_id).not.toBe(row.rows[0].business_key);
    expect(row.rows[0].transition_version).toBe(1);
  }, 120_000);

  it('rolls back the core command when queue send fails', async () => {
    const queue = adapters.createTransactionalApiQueue();
    const brokenQueue = {
      ...queue,
      async send(): Promise<string> {
        throw new Error('injected queue outage');
      },
    };
    const uow = createApiRequestUnitOfWork(corePool, { queue: brokenQueue });
    const before = await admin.query(`SELECT
      (SELECT count(*)::int FROM core.queue_dispatches) AS dispatches,
      (SELECT count(*)::int FROM pgboss.job) AS jobs`);
    await expect(
      uow.run(
        {
          scope: 'tenant',
          tenantId: ids.tenantA!,
          principalId: ids.ada!,
          requestId: randomUUID(),
          correlationId: randomUUID(),
        },
        (scope) =>
          scope.commands.execute({
            name: 'queries.accept',
            input: {
              installationId: ids.installationA,
              inputSha256: SHA,
              idempotencyKey: `a2-outage-${randomUUID()}`,
            },
          }),
      ),
    ).rejects.toThrow('injected queue outage');
    const after = await admin.query(`SELECT
      (SELECT count(*)::int FROM core.queue_dispatches) AS dispatches,
      (SELECT count(*)::int FROM pgboss.job) AS jobs`);
    expect(after.rows[0]).toEqual(before.rows[0]);
  }, 120_000);

  it('rejects tagged unbound and post-cutover untagged SQL producers at commit', async () => {
    const before = Number(
      (await admin.query('SELECT count(*)::int AS n FROM core.queue_dispatches')).rows[0].n,
    );
    const directProducer = async (tagged: boolean) => {
      const client = await corePool.connect();
      try {
        await client.query('BEGIN');
        await beginRequest(client, {
          scope: 'tenant',
          tenantId: ids.tenantA!,
          principalId: ids.ada!,
          requestId: randomUUID(),
          correlationId: randomUUID(),
        });
        if (tagged)
          await client.query('SELECT set_config($1,$2,true)', [
            'agentdb.queue_transaction_nonce',
            randomUUID(),
          ]);
        await createCommandPort(client).execute({
          name: 'queries.accept',
          input: {
            installationId: ids.installationA,
            inputSha256: SHA,
            idempotencyKey: `a2-unbound-${randomUUID()}`,
          },
        });
        await expect(client.query('COMMIT')).rejects.toThrow();
      } finally {
        await client.query('ROLLBACK').catch(() => undefined);
        client.release();
      }
    };
    await directProducer(true);
    await admin.query('UPDATE core.queue_cutover_state SET enabled=true WHERE singleton');
    try {
      await directProducer(false);
    } finally {
      await admin.query('UPDATE core.queue_cutover_state SET enabled=false WHERE singleton');
    }
    expect(
      Number((await admin.query('SELECT count(*)::int AS n FROM core.queue_dispatches')).rows[0].n),
    ).toBe(before);
  }, 120_000);

  it('binds coordinator successors and reuses the same lineage transition', async () => {
    const client = await corePool.connect();
    let oldDispatch = '';
    try {
      await client.query('BEGIN');
      await beginRequest(client, {
        scope: 'tenant',
        tenantId: ids.tenantA!,
        principalId: ids.ada!,
        requestId: randomUUID(),
        correlationId: randomUUID(),
      });
      const created = (await createCommandPort(client).execute({
        name: 'queries.accept',
        input: {
          installationId: ids.installationA,
          inputSha256: SHA,
          idempotencyKey: `a2-legacy-${randomUUID()}`,
        },
      })) as Record<string, unknown>;
      oldDispatch = String(created['dispatchId']);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    const coordinator = createCoordinatorCommandPort(coordinatorPool, {
      queue: adapters.createTransactionalApiQueue(),
    });
    const successor = (await coordinator.execute({
      name: 'coordinator.dispatches.replace',
      input: { dispatchId: oldDispatch },
      fence: 'reconcile',
    })) as Record<string, unknown>;
    const successorId = String(successor['dispatchId']);
    const bound = await admin.query(
      `SELECT d.business_key,d.pgboss_job_id,t.transition_version
      FROM core.queue_dispatches d JOIN core.queue_transition_keys t USING(tenant_id,dispatch_id)
      WHERE d.dispatch_id=$1`,
      [successorId],
    );
    expect(bound.rows[0].pgboss_job_id).toBeTruthy();
    expect(bound.rows[0].transition_version).toBe(2);
    expect(
      (
        await admin.query('SELECT business_key FROM core.queue_dispatches WHERE dispatch_id=$1', [
          oldDispatch,
        ])
      ).rows[0].business_key,
    ).toBe(bound.rows[0].business_key);
    const replay = (await coordinator.execute({
      name: 'coordinator.dispatches.replace',
      input: { dispatchId: oldDispatch },
      fence: 'reconcile',
    })) as Record<string, unknown>;
    expect(replay['dispatchId']).toBe(successorId);
    expect(
      (
        await admin.query(
          `SELECT count(*)::int AS n FROM core.queue_transition_keys
      WHERE business_key=$1 AND transition='successor' AND transition_version=2`,
          [bound.rows[0].business_key],
        )
      ).rows[0].n,
    ).toBe(1);
  }, 120_000);

  it('enqueues one exact provider action in the preparation transaction', async () => {
    await admin.query(
      `INSERT INTO core.capability_grants
      (tenant_id,grant_id,principal_id,capability,scope)
      VALUES($1,gen_random_uuid(),$2,'action.execute','{}'::jsonb)
      ON CONFLICT DO NOTHING`,
      [ids.tenantA, ids.ada],
    );
    await createCoordinatorCommandPort(coordinatorPool).execute({
      name: 'coordinator.providers.operation',
      input: {
        provider: 'test',
        operation: 'a2-queue',
        idempotent: true,
        hasStatusLookup: true,
        requiresApproval: false,
        riskClass: 'low',
      },
      fence: 'action',
    });
    const body = {
      provider: 'test',
      credentialAccount: 'a2-account',
      operation: 'a2-queue',
      idempotencyKey: `a2-action-${randomUUID()}`,
      inputSha256: SHA,
    };
    const key = `a2-action-prepare-${randomUUID()}`;
    const first = await post('/v1/actions', body, ada(key));
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const actionId = String(first.body['actionId']);
    const jobs = await admin.query(
      `SELECT q.kind,q.queue_name,q.pgboss_job_id,j.data
      FROM core.action_queue_jobs q JOIN pgboss.job j ON j.id=q.pgboss_job_id
      WHERE q.action_id=$1`,
      [actionId],
    );
    expect(jobs.rows).toHaveLength(1);
    expect(jobs.rows[0].kind).toBe('dispatch');
    expect(jobs.rows[0].queue_name).toBe('agentdb.action.dispatch');
    expect(jobs.rows[0].data.actionId).toBe(actionId);
    const replay = await post('/v1/actions', body, ada(key));
    expect(replay).toEqual(first);
    expect(
      (
        await admin.query(
          'SELECT count(*)::int AS n FROM core.action_queue_jobs WHERE action_id=$1',
          [actionId],
        )
      ).rows[0].n,
    ).toBe(1);
    await admin.query(
      `INSERT INTO core.capability_grants
      (tenant_id,grant_id,principal_id,capability,scope)
      VALUES($1,gen_random_uuid(),$2,'action.execute','{}'::jsonb)
      ON CONFLICT DO NOTHING`,
      [ids.tenantB, ids.bev],
    );
    const peer = await corePool.connect();
    try {
      await peer.query('BEGIN');
      await beginRequest(peer, {
        scope: 'tenant',
        tenantId: ids.tenantB!,
        principalId: ids.bev!,
        requestId: randomUUID(),
        correlationId: randomUUID(),
      });
      await peer.query('SELECT set_config($1,$2,true)', [
        'agentdb.queue_transaction_nonce',
        randomUUID(),
      ]);
      await peer.query(
        `SELECT core.cmd_prepare_action($1::uuid,$2,$3,$4,$5,$6,
        $7::uuid,$8::uuid,$9::uuid,$10,$11,$12,$13::uuid,$14::jsonb)`,
        [
          actionId,
          'test',
          'a2-account-b',
          'a2-queue',
          `a2-peer-${randomUUID()}`,
          SHA,
          null,
          null,
          null,
          null,
          `a2-peer-request-${randomUUID()}`,
          Buffer.from(SHA, 'hex'),
          null,
          '[]',
        ],
      );
      expect(
        await bindNewQueueDispatches(
          peer,
          adapters.createTransactionalApiQueue(),
          'agentdb_queue_api',
        ),
      ).toBe(1);
      await peer.query('COMMIT');
    } catch (error) {
      await peer.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      peer.release();
    }
    await admin.query(
      `SELECT core.write_outbox_dest($1::uuid,'action.dispatch',
      jsonb_build_object('kind','action.dispatch','actionId',$2::uuid))`,
      [ids.tenantB, actionId],
    );
    const peerOutbox = await admin.query(
      `SELECT outbox_id,lifecycle FROM core.outbox_messages
      WHERE tenant_id=$1 AND destination='action.dispatch' AND lifecycle='pending'
      AND payload->>'actionId'=$2`,
      [ids.tenantB, actionId],
    );
    expect(peerOutbox.rows).toHaveLength(1);
    const client = await coordinatorPool.connect();
    let claim: Record<string, unknown> = {};
    let fetchedJobId = '';
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE agentdb_queue_coordinator');
      const db = {
        executeSql: async (sql: string, values?: unknown[]) => ({
          rows: (await client.query(sql, values)).rows,
        }),
      };
      const fetched = await adapters
        .createTransactionalApiQueue()
        .fetch('agentdb.action.dispatch', db);
      expect(fetched).toBeTruthy();
      fetchedJobId = fetched!.id;
      const result = await client.query(
        `SELECT core.queue_claim_action_delivery(
        $1::uuid,$2::uuid,'dispatch',$3::bigint,$4::uuid,$5::integer) AS claim`,
        [
          ids.tenantA,
          actionId,
          String(jobs.rows[0].data.transitionVersion),
          fetched!.id,
          fetched!.retryCount,
        ],
      );
      claim = result.rows[0].claim;
      expect(claim.disposition).toBe('claimed');
      expect(claim.actionId).toBe(actionId);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    expect(fetchedJobId).toBeTruthy();
    expect(
      (
        await admin.query('SELECT lifecycle FROM core.outbox_messages WHERE outbox_id=$1', [
          peerOutbox.rows[0].outbox_id,
        ])
      ).rows[0].lifecycle,
    ).toBe('pending');
    expect(
      (
        await admin.query(
          'SELECT lifecycle FROM core.actions WHERE tenant_id=$1 AND action_id=$2',
          [ids.tenantB, actionId],
        )
      ).rows[0].lifecycle,
    ).toBe('prepared');
    const peerAction = createCoordinatorActionQueue(
      coordinatorPool,
      adapters.createTransactionalApiQueue(),
    );
    const peerClaim = await peerAction.claim('dispatch');
    expect(peerClaim?.tenantId).toBe(ids.tenantB);
    expect(peerClaim?.actionId).toBe(actionId);
    await peerAction.settle(peerClaim!, 'dispatch', 'succeeded');
    expect(
      (
        await admin.query(
          'SELECT lifecycle FROM core.actions WHERE tenant_id=$1 AND action_id=$2',
          [ids.tenantB, actionId],
        )
      ).rows[0].lifecycle,
    ).toBe('succeeded');
    const deployment = await admin.query(`SELECT definition_id,version_id,pool_id
      FROM core.deployment_pools LIMIT 1`);
    const installationB = await post(
      '/v1/admin/installations',
      {
        tenantId: ids.tenantB,
        definitionId: deployment.rows[0].definition_id,
        versionId: deployment.rows[0].version_id,
        agentPrincipalId: ids.agent,
      },
      platformHeaders(`a2-install-b-${randomUUID()}`),
    );
    expect(installationB.status, JSON.stringify(installationB.body)).toBe(201);
    const deployB = await post(
      '/v1/admin/deployments',
      {
        tenantId: ids.tenantB,
        installationId: installationB.body['installationId'],
        poolId: deployment.rows[0].pool_id,
      },
      platformHeaders(`a2-deploy-b-${randomUUID()}`),
    );
    expect(deployB.status, JSON.stringify(deployB.body)).toBe(201);
    const sourceB = await finalizeArtifactViaApi(
      { post, putContent, ada: bev },
      `A2 peer source ${randomUUID()}`,
      `a2-peer-source-${randomUUID()}`,
    );
    const envelopeB = await finalizeArtifactViaApi(
      { post, putContent, ada: bev },
      JSON.stringify({ sourceArtifactId: sourceB.artifactId }),
      `a2-peer-envelope-${randomUUID()}`,
    );
    const processingB = await post(
      '/v1/processing-items/admit',
      {
        namespace: 'a2:peer-pause',
        sourceArtifactId: sourceB.artifactId,
        contentSha256: sourceB.sha256,
        configurationSha256: 'a'.repeat(64),
        installationId: installationB.body['installationId'],
        maxAttempts: 2,
        retryDelaySeconds: 1,
        inputAttachments: [
          {
            artifactId: sourceB.artifactId,
            sha256: sourceB.sha256,
            byteLength: sourceB.byteLength,
            mediaType: sourceB.mediaType,
          },
        ],
        intake: {
          source: 'test',
          externalEventId: `a2-peer-${randomUUID()}`,
          artifactId: envelopeB.artifactId,
          sourceType: 'test.document',
          artifact: {
            sha256: envelopeB.sha256,
            byteLength: envelopeB.byteLength,
            mediaType: envelopeB.mediaType,
            classification: envelopeB.classification,
          },
        },
      },
      bev(`a2-processing-b-${randomUUID()}`),
    );
    expect(processingB.status, JSON.stringify(processingB.body)).toBe(202);
    const pausedB = await admin.query(
      `UPDATE core.processing_items SET state='paused',
      reason_code='awaiting_action',awaited_action_id=$2
      WHERE processing_id=$1 RETURNING tenant_id,work_item_id`,
      [processingB.body['processingId'], actionId],
    );
    await admin.query(
      `INSERT INTO core.action_work_bindings(tenant_id,action_id,work_item_id)
      VALUES($1,$2,$3)`,
      [ids.tenantB, actionId, pausedB.rows[0].work_item_id],
    );
    expect(
      (
        await admin.query(
          `SELECT pgboss_job_id FROM core.action_attempts
      WHERE attempt_id=$1`,
          [claim.attemptId],
        )
      ).rows[0].pgboss_job_id,
    ).toBe(fetchedJobId);
    await admin.query(
      `UPDATE pgboss.job SET heartbeat_on=clock_timestamp()-interval '90 seconds'
      WHERE id=$1`,
      [fetchedJobId],
    );
    await expect(
      corePool.query('SELECT core.queue_action_delivery_target($1::uuid)', [claim.attemptId]),
    ).rejects.toThrow();
    await admin.query('UPDATE pgboss.job SET heartbeat_on=clock_timestamp() WHERE id=$1', [
      fetchedJobId,
    ]);
    const settle = await coordinatorPool.connect();
    try {
      await settle.query('BEGIN');
      await settle.query('SELECT set_config($1,$2,true)', [
        'agentdb.queue_transaction_nonce',
        randomUUID(),
      ]);
      await settle.query('SET LOCAL ROLE agentdb_queue_coordinator');
      await settle.query(
        `SELECT core.queue_record_action_delivery(
        $1::uuid,$2::uuid,$3::uuid,$4::integer,'dispatch','unknown')`,
        [ids.tenantA, actionId, claim.attemptId, claim.generation],
      );
      expect(
        await bindNewQueueDispatches(
          settle,
          adapters.createTransactionalApiQueue(),
          'agentdb_queue_coordinator',
        ),
      ).toBe(1);
      const db = {
        executeSql: async (sql: string, values?: unknown[]) => ({
          rows: (await settle.query(sql, values)).rows,
        }),
      };
      expect(
        await adapters
          .createTransactionalApiQueue()
          .complete('agentdb.action.dispatch', fetchedJobId, db),
      ).toBe(1);
      await settle.query('COMMIT');
    } catch (error) {
      await settle.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      settle.release();
    }
    expect(
      (
        await admin.query(
          'SELECT lifecycle FROM core.actions WHERE tenant_id=$1 AND action_id=$2',
          [ids.tenantA, actionId],
        )
      ).rows[0].lifecycle,
    ).toBe('reconciliation_required');
    const reconciles = await admin.query(
      `SELECT q.pgboss_job_id,j.state FROM core.action_queue_jobs q
      JOIN pgboss.job j ON j.id=q.pgboss_job_id WHERE q.tenant_id=$1 AND q.action_id=$2
      AND q.kind='reconcile'`,
      [ids.tenantA, actionId],
    );
    expect(reconciles.rows).toHaveLength(1);
    expect(reconciles.rows[0].state).toBe('created');
    expect(
      (
        await admin.query(
          'SELECT lifecycle FROM core.actions WHERE tenant_id=$1 AND action_id=$2',
          [ids.tenantB, actionId],
        )
      ).rows[0].lifecycle,
    ).toBe('succeeded');
    expect(
      (
        await admin.query('SELECT state FROM core.processing_items WHERE processing_id=$1', [
          processingB.body['processingId'],
        ])
      ).rows[0].state,
    ).toBe('paused');
    const readback = await peerAction.claim('reconcile');
    expect(readback?.actionId).toBe(actionId);
    expect(readback?.tenantId).toBe(ids.tenantA);
    await peerAction.settle(readback!, 'reconcile', 'applied');
    expect(
      (
        await admin.query('SELECT state FROM core.processing_items WHERE processing_id=$1', [
          processingB.body['processingId'],
        ])
      ).rows[0].state,
    ).toBe('paused');
  }, 120_000);

  it('surfaces exhausted action deferral for tenant-admin review and replays resolution', async () => {
    await admin.query(
      `INSERT INTO core.capability_grants
      (tenant_id,grant_id,principal_id,capability,scope)
      VALUES($1,gen_random_uuid(),$2,'action.execute','{}'::jsonb)
      ON CONFLICT DO NOTHING`,
      [ids.tenantA, ids.ada],
    );
    const commands = createCoordinatorCommandPort(coordinatorPool);
    await commands.execute({
      name: 'coordinator.providers.operation',
      input: {
        provider: 'test',
        operation: 'a2-defer',
        idempotent: true,
        hasStatusLookup: true,
        requiresApproval: false,
        riskClass: 'low',
      },
      fence: 'action',
    });
    await commands.execute({
      name: 'coordinator.providers.configure',
      input: {
        tenantId: ids.tenantA,
        provider: 'test',
        credentialAccount: 'a2-blocked',
        resourceKey: `a2-blocked-${randomUUID()}`,
      },
      fence: 'action',
    });
    const created = await post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'a2-blocked',
        operation: 'a2-defer',
        idempotencyKey: `a2-defer-${randomUUID()}`,
        inputSha256: SHA,
      },
      ada(`a2-defer-create-${randomUUID()}`),
    );
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const actionId = String(created.body['actionId']);
    const job = await admin.query(
      `SELECT j.id, j.retry_limit FROM pgboss.job j
      JOIN core.action_queue_jobs q ON q.pgboss_job_id=j.id
      WHERE q.tenant_id=$1 AND q.action_id=$2 AND q.kind='dispatch'`,
      [ids.tenantA, actionId],
    );
    expect(job.rows[0].retry_limit).toBe(120);
    // Exercise exhaustion with three claims instead of waiting through the production budget.
    await admin.query('UPDATE pgboss.job SET retry_limit=2,retry_delay=0 WHERE id=$1', [
      job.rows[0].id,
    ]);
    const actionQueue = createCoordinatorActionQueue(
      coordinatorPool,
      adapters.createTransactionalApiQueue(),
    );
    const supervisor = new PgBoss({
      ...connection('agentdb_queue_coordinator'),
      schema: 'pgboss',
      migrate: false,
      createSchema: false,
      supervise: false,
      schedule: false,
    });
    await supervisor.start();
    try {
      for (let generation = 0; generation < 3; generation++) {
        expect(await actionQueue.claim('dispatch')).toBeUndefined();
        if (generation < 2) await supervisor.supervise('agentdb.action.dispatch');
      }
    } finally {
      await supervisor.stop({ graceful: false, timeout: 1000 });
    }
    expect(
      (await admin.query('SELECT state,retry_count FROM pgboss.job WHERE id=$1', [job.rows[0].id]))
        .rows[0],
    ).toEqual({ state: 'completed', retry_count: 2 });
    const read = await fetch(`${base}/v1/actions/${actionId}`, { headers: ada('a2-review-read') });
    expect(read.status).toBe(200);
    expect(((await read.json()) as Record<string, unknown>)['lifecycle']).toBe('review_required');
    const path = `/v1/actions/${actionId}/request-reconciliation`;
    const denied = await post(path, { expectedVersion: 2 }, ada('a2-review-member'));
    expect(denied.status).toBe(403);
    await admin.query(
      `UPDATE core.memberships SET role_name='tenant_admin'
      WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL`,
      [ids.tenantA, ids.ada],
    );
    try {
      const version = (
        await admin.query('SELECT version FROM core.actions WHERE tenant_id=$1 AND action_id=$2', [
          ids.tenantA,
          actionId,
        ])
      ).rows[0].version;
      const headers = ada(`a2-review-resolve-${randomUUID()}`);
      const first = await post(path, { expectedVersion: Number(version) }, headers);
      expect(first.status, JSON.stringify(first.body)).toBe(200);
      expect(first.body['lifecycle']).toBe('reconciliation_required');
      expect(await post(path, { expectedVersion: Number(version) }, headers)).toEqual(first);
      expect(
        (
          await admin.query(
            `SELECT count(*)::int AS n FROM core.action_queue_jobs
        WHERE tenant_id=$1 AND action_id=$2 AND kind='reconcile'`,
            [ids.tenantA, actionId],
          )
        ).rows[0].n,
      ).toBe(1);
      const actionQueue = createCoordinatorActionQueue(
        coordinatorPool,
        adapters.createTransactionalApiQueue(),
      );
      const readback = await actionQueue.claim('reconcile');
      expect(readback?.actionId).toBe(actionId);
      await actionQueue.settle(readback!, 'reconcile', 'applied');
    } finally {
      await admin.query(
        `UPDATE core.memberships SET role_name='member'
        WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL`,
        [ids.tenantA, ids.ada],
      );
    }
  }, 120_000);

  it('delivers one tenant-scoped review to a separate approver and replays its decision', async () => {
    await admin.query(
      `INSERT INTO core.capability_grants
      (tenant_id,grant_id,principal_id,capability,scope)
      VALUES($1,gen_random_uuid(),$2,'action.execute','{}'::jsonb)
      ON CONFLICT DO NOTHING`,
      [ids.tenantA, ids.ada],
    );
    const principal = await post(
      '/v1/admin/principals/resolve',
      {
        issuer: 'https://idp.example',
        subject: 'a2-approver',
        kind: 'service',
        displayName: 'A2 Approver',
      },
      platformHeaders(`a2-approver-principal-${randomUUID()}`),
    );
    expect(principal.status, JSON.stringify(principal.body)).toBe(200);
    const approverId = String(principal.body['principalId']);
    const membership = await post(
      '/v1/admin/memberships',
      {
        tenantId: ids.tenantA,
        principalId: approverId,
        role: 'member',
      },
      platformHeaders(`a2-approver-member-${randomUUID()}`),
    );
    expect(membership.status, JSON.stringify(membership.body)).toBe(201);
    await admin.query(
      `INSERT INTO core.capability_grants
      (tenant_id,grant_id,principal_id,capability,scope)
      VALUES($1,gen_random_uuid(),$2,'action.approve','{}'::jsonb)`,
      [ids.tenantA, approverId],
    );
    const approver = (key: string) =>
      tenantHeaders('https://idp.example', 'a2-approver', ids.tenantA, key);
    const commands = createCoordinatorCommandPort(coordinatorPool);
    await commands.execute({
      name: 'coordinator.providers.operation',
      input: {
        provider: 'test',
        operation: 'a2-approve',
        idempotent: true,
        hasStatusLookup: true,
        requiresApproval: true,
        riskClass: 'low',
      },
      fence: 'action',
    });
    const created = await post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'review-only',
        operation: 'a2-approve',
        idempotencyKey: `a2-review-${randomUUID()}`,
        inputSha256: SHA,
      },
      ada(`a2-review-create-${randomUUID()}`),
    );
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body['lifecycle']).toBe('awaiting_approval');
    for (const transition of ['approve', 'reject']) {
      const unauthorized = await post(
        `/v1/actions/${String(created.body['actionId'])}/${transition}`,
        { expectedVersion: created.body['version'] },
        ada(`a2-executor-${transition}-${randomUUID()}`),
      );
      expect(unauthorized.status, JSON.stringify(unauthorized.body)).toBe(403);
    }
    const claimPath = '/v1/action-reviews/claims';
    expect((await post(claimPath, {}, ada(`a2-executor-${randomUUID()}`))).status).toBe(403);
    expect((await post(claimPath, {}, bev(`a2-foreign-${randomUUID()}`))).status).toBe(403);
    const claimHeaders = approver(`a2-review-claim-${randomUUID()}`);
    await whileFrozen(async () => {
      expect((await post(claimPath, {}, claimHeaders)).status).toBe(503);
      expect(
        (
          await admin.query(
            `SELECT state FROM pgboss.job j JOIN core.action_queue_jobs q
             ON q.pgboss_job_id=j.id WHERE q.tenant_id=$1 AND q.action_id=$2
               AND q.kind='review'`,
            [ids.tenantA, created.body['actionId']],
          )
        ).rows[0].state,
      ).toBe('created');
    });
    const first = await post(claimPath, {}, claimHeaders);
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body).toMatchObject({
      tenantId: ids.tenantA,
      actionId: created.body['actionId'],
      transitionVersion: created.body['version'],
      deliveryGeneration: 0,
    });
    expect(await post(claimPath, {}, claimHeaders)).toEqual(first);
    const jobId = String(first.body['jobId']);
    expect(
      (await queuePool.query('SELECT heartbeat_seconds FROM pgboss.job WHERE id=$1', [jobId]))
        .rows[0].heartbeat_seconds,
    ).toBeNull();
    const decisionPath = `/v1/action-reviews/${jobId}/decision`;
    const body = { deliveryGeneration: 0, decision: 'approve' };
    const denied = await post(decisionPath, body, ada(`a2-executor-decision-${randomUUID()}`));
    expect(denied.status).toBe(403);
    const decideHeaders = approver(`a2-review-decision-${randomUUID()}`);
    await whileFrozen(async () => {
      expect((await post(decisionPath, body, decideHeaders)).status).toBe(503);
      expect(
        (
          await admin.query(
            'SELECT lifecycle FROM core.actions WHERE tenant_id=$1 AND action_id=$2',
            [ids.tenantA, created.body['actionId']],
          )
        ).rows[0].lifecycle,
      ).toBe('awaiting_approval');
      expect(
        (await admin.query('SELECT state FROM pgboss.job WHERE id=$1', [jobId])).rows[0].state,
      ).toBe('active');
    });
    const decided = await post(decisionPath, body, decideHeaders);
    expect(decided.status, JSON.stringify(decided.body)).toBe(200);
    expect(decided.body['lifecycle']).toBe('approved');
    expect(await post(decisionPath, body, decideHeaders)).toEqual(decided);
    expect(
      (await admin.query('SELECT state FROM pgboss.job WHERE id=$1', [jobId])).rows[0].state,
    ).toBe('completed');
    expect(
      (
        await admin.query(
          `SELECT count(*)::int AS n FROM core.action_queue_jobs
      WHERE tenant_id=$1 AND action_id=$2 AND kind='dispatch' AND pgboss_job_id IS NOT NULL`,
          [ids.tenantA, created.body['actionId']],
        )
      ).rows[0].n,
    ).toBe(1);
    const actionQueue = createCoordinatorActionQueue(
      coordinatorPool,
      adapters.createTransactionalApiQueue(),
    );
    await whileFrozen(async () => {
      await expect(actionQueue.claim('dispatch')).rejects.toThrow(/permission_denied/);
      expect(
        (
          await admin.query(
            `SELECT j.state FROM core.action_queue_jobs q JOIN pgboss.job j
             ON j.id=q.pgboss_job_id WHERE q.tenant_id=$1 AND q.action_id=$2
               AND q.kind='dispatch'`,
            [ids.tenantA, created.body['actionId']],
          )
        ).rows[0].state,
      ).toBe('created');
    });
    const approvedDispatch = await actionQueue.claim('dispatch');
    expect(approvedDispatch?.actionId).toBe(created.body['actionId']);
    await actionQueue.settle(approvedDispatch!, 'dispatch', 'succeeded');
    const second = await post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'review-only',
        operation: 'a2-approve',
        idempotencyKey: `a2-review-reject-${randomUUID()}`,
        inputSha256: SHA,
      },
      ada(`a2-review-create-second-${randomUUID()}`),
    );
    expect(second.status, JSON.stringify(second.body)).toBe(201);
    const secondJob = await admin.query(
      `SELECT pgboss_job_id FROM core.action_queue_jobs
      WHERE tenant_id=$1 AND action_id=$2 AND kind='review'`,
      [ids.tenantA, second.body['actionId']],
    );
    const rejected = await post(
      `/v1/actions/${String(second.body['actionId'])}/reject`,
      { expectedVersion: second.body['version'] },
      approver(`a2-review-ordinary-reject-${randomUUID()}`),
    );
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
    expect(rejected.body['lifecycle']).toBe('rejected');
    expect(
      (
        await admin.query('SELECT state FROM pgboss.job WHERE id=$1', [
          secondJob.rows[0].pgboss_job_id,
        ])
      ).rows[0].state,
    ).toBe('cancelled');
    const third = await post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'review-only',
        operation: 'a2-approve',
        idempotencyKey: `a2-review-ignore-${randomUUID()}`,
        inputSha256: SHA,
      },
      ada(`a2-review-create-third-${randomUUID()}`),
    );
    expect(third.status, JSON.stringify(third.body)).toBe(201);
    const thirdClaimHeaders = approver(`a2-review-stale-${randomUUID()}`);
    const thirdClaim = await post(claimPath, {}, thirdClaimHeaders);
    expect(thirdClaim.status, JSON.stringify(thirdClaim.body)).toBe(201);
    const thirdJobId = String(thirdClaim.body['jobId']);
    await admin.query(
      `UPDATE pgboss.job SET started_on=clock_timestamp()-interval '3 seconds',
      expire_seconds=1,retry_delay=0 WHERE id=$1`,
      [thirdJobId],
    );
    expect((await post(claimPath, {}, thirdClaimHeaders)).status).toBe(409);
    expect(
      (
        await post(
          `/v1/action-reviews/${thirdJobId}/decision`,
          { deliveryGeneration: 0, decision: 'ignore' },
          approver(`a2-review-stale-decision-${randomUUID()}`),
        )
      ).status,
    ).toBe(409);
    const supervisor = new PgBoss({
      ...connection('agentdb_queue_coordinator'),
      schema: 'pgboss',
      migrate: false,
      createSchema: false,
      supervise: false,
      schedule: false,
    });
    await supervisor.start();
    try {
      await supervisor.supervise(`agentdb.action.review.${ids.tenantA}`);
    } finally {
      await supervisor.stop({ graceful: false, timeout: 1000 });
    }
    const next = await post(claimPath, {}, approver(`a2-review-next-${randomUUID()}`));
    expect(next.status, JSON.stringify(next.body)).toBe(201);
    expect(next.body).toMatchObject({
      jobId: thirdJobId,
      deliveryGeneration: 1,
      actionId: third.body['actionId'],
    });
    const ignored = await post(
      `/v1/action-reviews/${thirdJobId}/decision`,
      { deliveryGeneration: 1, decision: 'ignore' },
      approver(`a2-review-ignore-decision-${randomUUID()}`),
    );
    expect(ignored.status, JSON.stringify(ignored.body)).toBe(200);
    expect(ignored.body['lifecycle']).toBe('review_required');
    expect(
      (await admin.query('SELECT state FROM pgboss.job WHERE id=$1', [thirdJobId])).rows[0].state,
    ).toBe('completed');
    await admin.query(
      `UPDATE core.memberships SET role_name='tenant_admin'
      WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL`,
      [ids.tenantA, ids.ada],
    );
    try {
      const bypass = await post(
        `/v1/actions/${String(third.body['actionId'])}/request-reconciliation`,
        { expectedVersion: ignored.body['version'] },
        ada(`a2-ignored-approval-bypass-${randomUUID()}`),
      );
      expect(bypass.status, JSON.stringify(bypass.body)).toBe(409);
      expect(
        (
          await admin.query(
            `SELECT lifecycle,review_reason FROM core.actions
        WHERE tenant_id=$1 AND action_id=$2`,
            [ids.tenantA, third.body['actionId']],
          )
        ).rows[0],
      ).toMatchObject({
        lifecycle: 'review_required',
        review_reason: 'approval_ignored',
      });
      expect(
        Number(
          (
            await admin.query(
              `SELECT count(*)::integer AS n
        FROM core.action_queue_jobs WHERE tenant_id=$1 AND action_id=$2
          AND kind='dispatch'`,
              [ids.tenantA, third.body['actionId']],
            )
          ).rows[0].n,
        ),
      ).toBe(0);
    } finally {
      await admin.query(
        `UPDATE core.memberships SET role_name='member'
        WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL`,
        [ids.tenantA, ids.ada],
      );
    }
    await admin.query(
      `UPDATE core.capability_grants SET revoked_at=clock_timestamp()
      WHERE tenant_id=$1 AND principal_id=$2 AND capability='action.approve'`,
      [ids.tenantA, approverId],
    );
    expect((await post(decisionPath, body, decideHeaders)).status).toBe(403);
  }, 120_000);

  it('registers one scheduled scan and atomically binds exact attachment jobs before checkpoint advance', async () => {
    const principal = await post(
      '/v1/admin/principals/resolve',
      {
        issuer: 'https://idp.example',
        subject: 'a2-scanner',
        kind: 'service',
        displayName: 'A2 Gmail scanner',
      },
      platformHeaders(`a2-scanner-${randomUUID()}`),
    );
    expect(principal.status, JSON.stringify(principal.body)).toBe(200);
    const scannerId = String(principal.body['principalId']);
    const member = await post(
      '/v1/admin/memberships',
      {
        tenantId: ids.tenantA,
        principalId: scannerId,
        role: 'member',
      },
      platformHeaders(`a2-scanner-member-${randomUUID()}`),
    );
    expect(member.status, JSON.stringify(member.body)).toBe(201);
    await admin.query(
      `INSERT INTO core.capability_grants
      (tenant_id,grant_id,principal_id,capability,scope)
      VALUES($1,gen_random_uuid(),$2,'discovery.scan','{}'::jsonb)`,
      [ids.tenantA, scannerId],
    );
    await admin.query(
      `UPDATE core.memberships SET role_name='tenant_admin'
      WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL`,
      [ids.tenantA, ids.ada],
    );
    const source = `gmail:${createHash('sha256').update(randomUUID()).digest('hex')}`;
    const scanner = (key: string) =>
      tenantHeaders('https://idp.example', 'a2-scanner', ids.tenantA, key);
    try {
      const registerHeaders = ada(`a2-mailbox-register-${randomUUID()}`);
      const registration = {
        source,
        namespace: 'gmail:invoice',
        checkpointKey: 'existing-library-key',
        scannerPrincipalId: scannerId,
      };
      const registered = await post('/v1/mailbox-sources', registration, registerHeaders);
      expect(registered.status, JSON.stringify(registered.body)).toBe(201);
      expect(await post('/v1/mailbox-sources', registration, registerHeaders)).toEqual(registered);
      const sourceId = String(registered.body['sourceId']);
      const scanQueue = `agentdb.discovery.scan.${ids.tenantA}.${sourceId}`;
      const attachmentQueue = `agentdb.discovery.attachment.${ids.tenantA}.${sourceId}`;
      expect(
        Number(
          (
            await queuePool.query(
              `SELECT count(*)::integer AS n FROM pgboss.schedule
        WHERE name=$1`,
              [scanQueue],
            )
          ).rows[0].n,
        ),
      ).toBe(1);
      const claimPath = `/v1/mailbox-sources/${sourceId}/scan-claims`;
      expect((await post(claimPath, {}, ada(`a2-scan-unauthorized-${randomUUID()}`))).status).toBe(
        403,
      );
      const scanHeaders = scanner(`a2-scan-claim-${randomUUID()}`);
      await whileFrozen(async () => {
        expect((await post(claimPath, {}, scanHeaders)).status).toBe(503);
        expect(
          (
            await admin.query(
              "SELECT count(*)::int AS n FROM pgboss.job WHERE name=$1 AND state='created'",
              [scanQueue],
            )
          ).rows[0].n,
        ).toBeGreaterThanOrEqual(1);
      });
      const claim = await post(claimPath, {}, scanHeaders);
      expect(claim.status, JSON.stringify(claim.body)).toBe(201);
      expect(claim.body).toMatchObject({
        sourceId,
        source,
        checkpointVersion: 0,
        checkpointState: {},
        deliveryGeneration: 0,
      });
      expect(await post(claimPath, {}, scanHeaders)).toEqual(claim);
      const scanHeartbeat = await post(
        `/v1/mailbox-sources/${sourceId}/scans/${String(claim.body['jobId'])}/heartbeat`,
        { deliveryGeneration: 0 },
        scanner(`a2-scan-heartbeat-${randomUUID()}`),
      );
      expect(scanHeartbeat.status, JSON.stringify(scanHeartbeat.body)).toBe(200);
      const firstEvent = createHash('sha256')
        .update('first:' + source)
        .digest('hex');
      const secondEvent = createHash('sha256')
        .update('second:' + source)
        .digest('hex');
      const completion = {
        jobId: claim.body['jobId'],
        deliveryGeneration: claim.body['deliveryGeneration'],
        expectedVersion: 0,
        state: { historyId: '42' },
        attachments: [
          { eventId: firstEvent, messageId: 'message-1', attachmentRef: 'attachment-1' },
          { eventId: secondEvent, messageId: 'message-2', attachmentRef: 'part-2' },
        ],
      };
      const completePath = `/v1/mailbox-sources/${sourceId}/scan-completions`;
      const completeHeaders = scanner(`a2-scan-complete-${randomUUID()}`);
      await whileFrozen(async () => {
        expect((await post(completePath, completion, completeHeaders)).status).toBe(503);
        expect(
          (
            await admin.query('SELECT count(*)::int AS n FROM pgboss.job WHERE name=$1', [
              attachmentQueue,
            ])
          ).rows[0].n,
        ).toBe(0);
      });
      const completed = await post(completePath, completion, completeHeaders);
      expect(completed.status, JSON.stringify(completed.body)).toBe(200);
      expect(completed.body).toMatchObject({ checkpointVersion: 1, attachmentJobsQueued: 2 });
      expect(await post(completePath, completion, completeHeaders)).toEqual(completed);
      expect(
        (await post(completePath, completion, scanner(`a2-scan-stale-ack-${randomUUID()}`))).status,
      ).toBe(409);
      expect(
        Number(
          (
            await admin.query(
              `SELECT count(*)::integer AS n FROM pgboss.job
        WHERE name=$1`,
              [attachmentQueue],
            )
          ).rows[0].n,
        ),
      ).toBe(2);
      const attachment = await post(
        `/v1/mailbox-sources/${sourceId}/attachment-claims`,
        {},
        scanner(`a2-attachment-claim-${randomUUID()}`),
      );
      expect(attachment.status, JSON.stringify(attachment.body)).toBe(201);
      expect([firstEvent, secondEvent]).toContain(attachment.body['eventId']);
      const attachmentHeartbeat = await post(
        `/v1/mailbox-sources/${sourceId}/attachments/${String(attachment.body['jobId'])}/heartbeat`,
        { deliveryGeneration: attachment.body['deliveryGeneration'] },
        scanner(`a2-attachment-heartbeat-${randomUUID()}`),
      );
      expect(attachmentHeartbeat.status, JSON.stringify(attachmentHeartbeat.body)).toBe(200);
      const premature = await post(
        `/v1/mailbox-sources/${sourceId}/attachments/${String(attachment.body['jobId'])}/complete`,
        { deliveryGeneration: attachment.body['deliveryGeneration'] },
        scanner(`a2-attachment-premature-${randomUUID()}`),
      );
      expect(premature.status, JSON.stringify(premature.body)).toBe(409);
      expect(
        (await admin.query('SELECT state FROM pgboss.job WHERE id=$1', [attachment.body['jobId']]))
          .rows[0].state,
      ).toBe('active');
      const pdf = await finalizeArtifactViaApi(
        { post, putContent, ada: scanner },
        'mailbox attachment source',
        `a2-mailbox-pdf-${randomUUID()}`,
      );
      const envelope = await finalizeArtifactViaApi(
        { post, putContent, ada: scanner },
        JSON.stringify({ sourceArtifactId: pdf.artifactId }),
        `a2-mailbox-envelope-${randomUUID()}`,
      );
      const admission = {
        namespace: 'gmail:invoice',
        sourceArtifactId: pdf.artifactId,
        contentSha256: pdf.sha256,
        configurationSha256: 'a'.repeat(64),
        installationId: ids.installationA,
        maxAttempts: 2,
        retryDelaySeconds: 1,
        inputAttachments: [
          {
            artifactId: pdf.artifactId,
            sha256: pdf.sha256,
            byteLength: pdf.byteLength,
            mediaType: pdf.mediaType,
          },
        ],
        intake: {
          source,
          externalEventId: attachment.body['eventId'],
          artifactId: envelope.artifactId,
          sourceType: 'gmail.invoice',
          artifact: {
            sha256: envelope.sha256,
            byteLength: envelope.byteLength,
            mediaType: envelope.mediaType,
            classification: envelope.classification,
          },
        },
      };
      expect(
        (
          await post(
            '/v1/processing-items/admit',
            admission,
            scanner(`a2-unfenced-${randomUUID()}`),
          )
        ).status,
      ).toBe(409);
      const wrongNamespace = await post(
        `/v1/mailbox-sources/${sourceId}/attachments/${String(attachment.body['jobId'])}/admit`,
        {
          deliveryGeneration: attachment.body['deliveryGeneration'],
          admission: { ...admission, namespace: 'other-tenant-processing' },
        },
        scanner(`a2-mailbox-wrong-namespace-${randomUUID()}`),
      );
      expect(wrongNamespace.status, JSON.stringify(wrongNamespace.body)).toBe(409);
      const admitPath = `/v1/mailbox-sources/${sourceId}/attachments/${String(attachment.body['jobId'])}/admit`;
      const admitRequest = {
        deliveryGeneration: attachment.body['deliveryGeneration'],
        admission,
      };
      await whileFrozen(async () => {
        expect(
          (
            await post(
              '/v1/processing-items/admit',
              admission,
              scanner(`a2-frozen-direct-${randomUUID()}`),
            )
          ).status,
        ).toBe(503);
        expect(
          (await post(admitPath, admitRequest, scanner(`a2-frozen-admit-${randomUUID()}`))).status,
        ).toBe(503);
        expect(
          (
            await admin.query(
              `SELECT count(*)::int AS n FROM core.processing_receipts r
               JOIN core.case_intakes i ON i.tenant_id=r.tenant_id AND i.intake_id=r.intake_id
               WHERE i.tenant_id=$1 AND i.source=$2 AND i.external_event_id=$3`,
              [ids.tenantA, source, attachment.body['eventId']],
            )
          ).rows[0].n,
        ).toBe(0);
      });
      const admitted = await post(
        admitPath,
        admitRequest,
        scanner(`a2-mailbox-admit-${randomUUID()}`),
      );
      expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
      const receiptLookup = await post(
        '/v1/case-intakes/lookup',
        { source, externalEventId: attachment.body['eventId'] },
        scanner(`a2-mailbox-receipt-lookup-${randomUUID()}`),
      );
      expect(receiptLookup.status, JSON.stringify(receiptLookup.body)).toBe(200);
      const processingLookup = await post(
        '/v1/processing-items/lookup',
        { namespace: 'gmail:invoice', contentSha256: pdf.sha256 },
        scanner(`a2-mailbox-processing-lookup-${randomUUID()}`),
      );
      expect(processingLookup.status, JSON.stringify(processingLookup.body)).toBe(200);
      expect(processingLookup.body['processingId']).toBe(admitted.body['processingId']);
      const ackPath = `/v1/mailbox-sources/${sourceId}/attachments/${String(attachment.body['jobId'])}/complete`;
      const ackBody = { deliveryGeneration: attachment.body['deliveryGeneration'] };
      const ackHeaders = scanner(`a2-mailbox-ack-${randomUUID()}`);
      const acknowledged = await post(ackPath, ackBody, ackHeaders);
      expect(acknowledged.status, JSON.stringify(acknowledged.body)).toBe(200);
      expect(acknowledged.body).toMatchObject({
        sourceId,
        eventId: attachment.body['eventId'],
        processingId: admitted.body['processingId'],
      });
      expect(await post(ackPath, ackBody, ackHeaders)).toEqual(acknowledged);
      expect(
        (await admin.query('SELECT state FROM pgboss.job WHERE id=$1', [attachment.body['jobId']]))
          .rows[0].state,
      ).toBe('completed');
      const remaining = await post(
        `/v1/mailbox-sources/${sourceId}/attachment-claims`,
        {},
        scanner(`a2-attachment-remaining-${randomUUID()}`),
      );
      expect(remaining.status, JSON.stringify(remaining.body)).toBe(201);
      await admin.query(
        `UPDATE core.capability_grants SET revoked_at=clock_timestamp()
        WHERE tenant_id=$1 AND principal_id=$2 AND capability='discovery.scan'`,
        [ids.tenantA, scannerId],
      );
      const remainingHeartbeat = `/v1/mailbox-sources/${sourceId}/attachments/${String(remaining.body['jobId'])}/heartbeat`;
      expect(
        (
          await post(
            remainingHeartbeat,
            { deliveryGeneration: remaining.body['deliveryGeneration'] },
            scanner(`a2-revoked-heartbeat-${randomUUID()}`),
          )
        ).status,
      ).toBe(403);
      await admin.query(
        `UPDATE core.capability_grants SET revoked_at=NULL
        WHERE tenant_id=$1 AND principal_id=$2 AND capability='discovery.scan'`,
        [ids.tenantA, scannerId],
      );
      await admin.query(
        `UPDATE pgboss.job SET started_on=clock_timestamp()-interval '3 seconds',
        expire_seconds=1 WHERE id=$1`,
        [remaining.body['jobId']],
      );
      expect(
        (
          await post(
            remainingHeartbeat,
            { deliveryGeneration: remaining.body['deliveryGeneration'] },
            scanner(`a2-stale-heartbeat-${randomUUID()}`),
          )
        ).status,
      ).toBe(409);
      const staleAdmit = await post(
        `/v1/mailbox-sources/${sourceId}/attachments/${String(remaining.body['jobId'])}/admit`,
        {
          deliveryGeneration: remaining.body['deliveryGeneration'],
          admission: {
            ...admission,
            intake: { ...admission.intake, externalEventId: remaining.body['eventId'] },
          },
        },
        scanner(`a2-stale-admission-${randomUUID()}`),
      );
      expect(staleAdmit.status, JSON.stringify(staleAdmit.body)).toBe(409);
      expect(
        Number(
          (
            await admin.query(
              `SELECT count(*)::integer AS n FROM core.case_intakes
               WHERE tenant_id=$1 AND source=$2 AND external_event_id=$3`,
              [ids.tenantA, source, remaining.body['eventId']],
            )
          ).rows[0].n,
        ),
      ).toBe(0);
      const populatedState = {
        historyId: '91',
        pendingMessageId: 'message-91',
        pendingAttachmentRef: 'part-91',
        sourceArtifactId: randomUUID(),
      };
      // Checkpoint events require a real actor. Seed legacy cursor history through
      // the authenticated CAS command, retaining its original populated version.
      await expect(
        admin.query(
          `INSERT INTO core.discovery_checkpoints
        (tenant_id,namespace,checkpoint_key,version,state)
        VALUES($1,'gmail:invoice','populated-library-key',7,$2::jsonb)`,
          [ids.tenantA, JSON.stringify(populatedState)],
        ),
      ).rejects.toMatchObject({
        message: 'authentication_required',
        detail: 'missing request context',
      });
      expect(
        (
          await admin.query(
            `SELECT count(*)::integer AS n FROM core.discovery_checkpoints
        WHERE tenant_id=$1 AND namespace='gmail:invoice' AND checkpoint_key='populated-library-key'`,
            [ids.tenantA],
          )
        ).rows[0].n,
      ).toBe(0);
      for (let version = 1; version <= 7; version++) {
        const seeded = await post(
          '/v1/discovery-checkpoints',
          {
            namespace: 'gmail:invoice',
            key: 'populated-library-key',
            expectedVersion: version - 1,
            state: version === 7 ? populatedState : {},
          },
          scanner(`a2-populated-checkpoint-${version}-${randomUUID()}`),
        );
        expect(seeded.status, JSON.stringify(seeded.body)).toBe(200);
        expect(seeded.body['version']).toBe(version);
      }
      const populatedSource = `gmail:${createHash('sha256').update(randomUUID()).digest('hex')}`;
      const populated = await post(
        '/v1/mailbox-sources',
        {
          source: populatedSource,
          namespace: 'gmail:invoice',
          checkpointKey: 'populated-library-key',
          scannerPrincipalId: scannerId,
        },
        ada(`a2-mailbox-populated-register-${randomUUID()}`),
      );
      expect(populated.status, JSON.stringify(populated.body)).toBe(201);
      const populatedClaim = await post(
        `/v1/mailbox-sources/${String(populated.body['sourceId'])}/scan-claims`,
        {},
        scanner(`a2-mailbox-populated-claim-${randomUUID()}`),
      );
      expect(populatedClaim.status, JSON.stringify(populatedClaim.body)).toBe(201);
      expect(populatedClaim.body).toMatchObject({
        source: populatedSource,
        checkpointVersion: 7,
        checkpointState: populatedState,
      });
      for (let version = 1; version <= 3; version++) {
        const seeded = await post(
          '/v1/discovery-checkpoints',
          {
            namespace: 'gmail:invoice',
            key: 'pending-upload-drain-key',
            expectedVersion: version - 1,
            state: version === 3 ? { source_artifact: { artifact_id: randomUUID() } } : {},
          },
          scanner(`a2-undrained-checkpoint-${version}-${randomUUID()}`),
        );
        expect(seeded.status, JSON.stringify(seeded.body)).toBe(200);
        expect(seeded.body['version']).toBe(version);
      }
      const undrained = await post(
        '/v1/mailbox-sources',
        {
          source: `gmail:${createHash('sha256').update(randomUUID()).digest('hex')}`,
          namespace: 'gmail:invoice',
          checkpointKey: 'pending-upload-drain-key',
          scannerPrincipalId: scannerId,
        },
        ada(`a2-mailbox-undrained-register-${randomUUID()}`),
      );
      expect(undrained.status, JSON.stringify(undrained.body)).toBe(409);
    } finally {
      await admin.query(
        `UPDATE core.memberships SET role_name='member'
        WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL`,
        [ids.tenantA, ids.ada],
      );
    }
  }, 120_000);

  it('fences provider tokens at queue expiry and reconciles redelivery before another write', async () => {
    await admin.query(
      `INSERT INTO core.capability_grants
      (tenant_id,grant_id,principal_id,capability,scope)
      VALUES($1,gen_random_uuid(),$2,'action.execute','{}'::jsonb)
      ON CONFLICT DO NOTHING`,
      [ids.tenantA, ids.ada],
    );
    const commands = createCoordinatorCommandPort(coordinatorPool);
    await commands.execute({
      name: 'coordinator.providers.operation',
      input: {
        provider: 'test',
        operation: 'a2-authority',
        idempotent: true,
        hasStatusLookup: true,
        requiresApproval: false,
        riskClass: 'low',
      },
      fence: 'action',
    });
    await commands.execute({
      name: 'coordinator.providers.configure',
      input: {
        tenantId: ids.tenantA,
        provider: 'test',
        credentialAccount: 'a2-authority',
        resourceKey: `a2-provider-${randomUUID()}`,
      },
      fence: 'action',
    });
    const manifest = await finalizeArtifactViaApi(
      { post, putContent, ada },
      JSON.stringify({ operation: 'a2-authority', nonce: randomUUID() }),
      `a2-provider-manifest-${randomUUID()}`,
      { mediaType: 'application/json' },
    );
    const created = await post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'a2-authority',
        operation: 'a2-authority',
        idempotencyKey: `a2-authority-${randomUUID()}`,
        inputSha256: manifest.sha256,
        inputArtifactId: manifest.artifactId,
        inputAttachments: [],
      },
      ada(`a2-authority-create-${randomUUID()}`),
    );
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const actionQueue = createCoordinatorActionQueue(
      coordinatorPool,
      adapters.createTransactionalApiQueue(),
    );
    const claim = await actionQueue.claim('dispatch');
    expect(claim?.actionId).toBe(created.body['actionId']);
    expect(claim?.dispatchToken).toMatch(/^[0-9a-f]{64}$/);
    const invoke = async (suffix: string, body?: unknown) => {
      const response = await fetch(`${base}/v1/provider-dispatches/${claim!.attemptId}${suffix}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          authorization: `Bearer ${claim!.dispatchToken}`,
          'content-type': 'application/json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return response.status;
    };
    expect(await invoke('')).toBe(200);
    await admin.query(
      `UPDATE pgboss.job SET heartbeat_on=clock_timestamp()-interval '90 seconds'
      WHERE id=$1`,
      [claim!.jobId],
    );
    expect(await invoke('')).toBe(409);
    expect(
      await invoke('/validate', { generation: claim!.generation, inputSha256: manifest.sha256 }),
    ).toBe(409);
    expect(
      await invoke('/consume', { generation: claim!.generation, inputSha256: manifest.sha256 }),
    ).toBe(409);
    const content = JSON.stringify({ status: 'not_applied' });
    expect(
      await invoke('/evidence', {
        generation: claim!.generation,
        mediaType: 'application/json',
        sha256: createHash('sha256').update(content).digest('hex'),
        content,
      }),
    ).toBe(409);
    await admin.query(
      `UPDATE pgboss.job SET started_on=clock_timestamp()-interval '3 seconds',
      expire_seconds=1,retry_delay=0 WHERE id=$1`,
      [claim!.jobId],
    );
    await admin.query('RESET ROLE');
    await admin.query(`UPDATE pgboss.queue SET monitor_on=NULL
      WHERE name='agentdb.action.dispatch'`);
    await admin.query('SET ROLE agentdb_owner');
    const supervisor = new PgBoss({
      ...connection('agentdb_queue_coordinator'),
      schema: 'pgboss',
      migrate: false,
      createSchema: false,
      supervise: false,
      schedule: false,
    });
    await supervisor.start();
    try {
      await supervisor.supervise('agentdb.action.dispatch');
    } finally {
      await supervisor.stop({ graceful: false, timeout: 1000 });
    }
    const redeliveryState = (
      await admin.query(
        `SELECT state,retry_count,retry_limit,
      started_on,expire_seconds,heartbeat_on,heartbeat_seconds,completed_on
      FROM pgboss.job WHERE id=$1`,
        [claim!.jobId],
      )
    ).rows[0];
    expect(redeliveryState).toMatchObject({ state: 'retry', retry_count: 0 });
    expect(await actionQueue.claim('dispatch')).toBeUndefined();
    expect(
      (await admin.query('SELECT retry_count FROM pgboss.job WHERE id=$1', [claim!.jobId])).rows[0]
        .retry_count,
    ).toBe(1);
    expect(await invoke('')).toBe(409);
    const review = await admin.query(
      `SELECT a.lifecycle,q.pgboss_job_id
      FROM core.actions a JOIN core.action_queue_jobs q USING(tenant_id,action_id)
      WHERE a.tenant_id=$1 AND a.action_id=$2 AND q.kind='reconcile'`,
      [ids.tenantA, claim!.actionId],
    );
    expect(review.rows[0].lifecycle).toBe('reconciliation_required');
    expect(review.rows[0].pgboss_job_id).toBeTruthy();
    expect(
      (
        await admin.query(
          `SELECT quarantined FROM core.provider_resource_ownership
      WHERE tenant_id=$1 AND action_id=$2`,
          [ids.tenantA, claim!.actionId],
        )
      ).rows[0].quarantined,
    ).toBe(true);
    const source = await finalizeArtifactViaApi(
      { post, putContent, ada },
      `A2 reconciliation source ${randomUUID()}`,
      `a2-recon-source-${randomUUID()}`,
    );
    const envelope = await finalizeArtifactViaApi(
      { post, putContent, ada },
      JSON.stringify({ sourceArtifactId: source.artifactId }),
      `a2-recon-envelope-${randomUUID()}`,
    );
    const processing = await post(
      '/v1/processing-items/admit',
      {
        namespace: 'a2:reconciliation-review',
        sourceArtifactId: source.artifactId,
        contentSha256: source.sha256,
        configurationSha256: 'a'.repeat(64),
        installationId: ids.installationA,
        maxAttempts: 2,
        retryDelaySeconds: 1,
        inputAttachments: [
          {
            artifactId: source.artifactId,
            sha256: source.sha256,
            byteLength: source.byteLength,
            mediaType: source.mediaType,
          },
        ],
        intake: {
          source: 'test',
          externalEventId: `a2-recon-${randomUUID()}`,
          artifactId: envelope.artifactId,
          sourceType: 'test.document',
          artifact: {
            sha256: envelope.sha256,
            byteLength: envelope.byteLength,
            mediaType: envelope.mediaType,
            classification: envelope.classification,
          },
        },
      },
      ada(`a2-recon-processing-${randomUUID()}`),
    );
    expect(processing.status, JSON.stringify(processing.body)).toBe(202);
    const paused = await admin.query(
      `UPDATE core.processing_items SET state='paused',
      reason_code='awaiting_action',awaited_action_id=$2
      WHERE processing_id=$1 RETURNING work_item_id`,
      [processing.body['processingId'], claim!.actionId],
    );
    await admin.query(
      `INSERT INTO core.action_work_bindings(tenant_id,action_id,work_item_id)
      VALUES($1,$2,$3)`,
      [ids.tenantA, claim!.actionId, paused.rows[0].work_item_id],
    );
    const reconcileJobId = review.rows[0].pgboss_job_id;
    await admin.query('UPDATE pgboss.job SET retry_delay=0 WHERE id=$1', [reconcileJobId]);
    const reconcileSupervisor = new PgBoss({
      ...connection('agentdb_queue_coordinator'),
      schema: 'pgboss',
      migrate: false,
      createSchema: false,
      supervise: false,
      schedule: false,
    });
    await reconcileSupervisor.start();
    try {
      for (let generation = 0; generation < 3; generation++) {
        const readback = await actionQueue.claim('reconcile');
        expect(readback?.jobId).toBe(reconcileJobId);
        expect(readback?.deliveryGeneration).toBe(generation);
        // Missing evidence downgrades "applied". Even with evidence, a
        // quarantined resource downgrades "not_applied". Both retain the
        // same bounded read-back job rather than acknowledging uncertainty.
        if (generation === 1)
          await admin.query(
            `INSERT INTO core.action_evidence_artifacts
          (tenant_id,action_id,attempt_id,artifact_id) VALUES($1,$2,$3,$4)`,
            [ids.tenantA, claim!.actionId, readback!.attemptId, manifest.artifactId],
          );
        await actionQueue.settle(
          readback!,
          'reconcile',
          (['applied', 'not_applied', 'unknown'] as const)[generation]!,
        );
        if (generation < 2) {
          expect(
            (
              await admin.query(
                'SELECT lifecycle FROM core.actions WHERE tenant_id=$1 AND action_id=$2',
                [ids.tenantA, claim!.actionId],
              )
            ).rows[0].lifecycle,
          ).toBe('reconciliation_required');
        }
        if (generation < 2) await reconcileSupervisor.supervise('agentdb.action.reconcile');
      }
    } finally {
      await reconcileSupervisor.stop({ graceful: false, timeout: 1000 });
    }
    expect(
      (await admin.query('SELECT state,retry_count FROM pgboss.job WHERE id=$1', [reconcileJobId]))
        .rows[0],
    ).toEqual({ state: 'failed', retry_count: 2 });
    expect(
      (
        await admin.query(
          'SELECT lifecycle FROM core.actions WHERE tenant_id=$1 AND action_id=$2',
          [ids.tenantA, claim!.actionId],
        )
      ).rows[0].lifecycle,
    ).toBe('review_required');
    expect(
      (
        await admin.query(
          'SELECT state,reason_code FROM core.processing_items WHERE processing_id=$1',
          [processing.body['processingId']],
        )
      ).rows[0],
    ).toEqual({ state: 'review_required', reason_code: 'action_reconciliation_retry_exhausted' });
    expect(
      (
        await admin.query(
          `SELECT count(*)::int AS n FROM core.action_queue_jobs
      WHERE tenant_id=$1 AND action_id=$2 AND kind='reconcile'`,
          [ids.tenantA, claim!.actionId],
        )
      ).rows[0].n,
    ).toBe(1);
  }, 120_000);
});
