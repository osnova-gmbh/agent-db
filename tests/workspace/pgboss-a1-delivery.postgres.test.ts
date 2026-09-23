import { fileURLToPath } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { PgBoss } from '../../packages/queue-pgboss/node_modules/pg-boss/dist/index.js';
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
  createApiQueueDelivery,
  createApiRequestUnitOfWork,
  createCoordinatorCommandPort,
} from '../../packages/database/src/index.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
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
import { attemptWorkerHeaders, tenantHeaders, workerHeaders } from './publication-stack.helpers.ts';
import { seedPublication } from './query-wait.seed.ts';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const SHA = 'e'.repeat(64);

describe('pg-boss API delivery boundary', () => {
  let ctx: Awaited<ReturnType<typeof createProofContext>>;
  let admin: pg.Client;
  let corePool: pg.Pool;
  let queuePool: pg.Pool;
  let coordinatorPool: pg.Pool;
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

  beforeAll(async () => {
    ctx = await createProofContext();
    admin = new pg.Client({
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
    corePool = new pg.Pool({ ...ctx.connection('agentdb_api'), max: 8 });
    queuePool = new pg.Pool({ ...ctx.connection('agentdb_queue_api'), max: 8 });
    coordinatorPool = new pg.Pool({ ...ctx.connection('agentdb_coordinator'), max: 4 });
    adapters = createPgBossAdapters(ctx.connection('agentdb_queue_api'));
    const queue = adapters.createTransactionalApiQueue();
    await queue.start();
    artifactsDir = await mkdtemp(join(tmpdir(), 'agentdb-a1-artifacts-'));
    server = createAdminHttpServer({
      unitOfWork: createApiRequestUnitOfWork(corePool, { fenceQueueAttempts: true }),
      queueDelivery: createApiQueueDelivery(queuePool, queue),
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
    await admin?.end().catch(() => undefined);
    if (ctx) await closeProofContext(ctx);
    if (artifactsDir) await rm(artifactsDir, { recursive: true, force: true });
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
    const jobs = await admin.query('SELECT id,name,state,retry_count FROM pgboss.job');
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
    expect((claim['release'] as Record<string, unknown>)['schemaSurface'])
      .toBe('000122__claim_release_schema_head');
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
      ...ctx.connection('agentdb_queue_coordinator'),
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

  it('uses pg-boss retry budget for processing failures without evidence', async () => {
    const source = await finalizeArtifactViaApi(
      { post, putContent, ada },
      'A1 processing source',
      'a1-source',
    );
    const envelope = await finalizeArtifactViaApi(
      { post, putContent, ada },
      JSON.stringify({ sourceArtifactId: source.artifactId }),
      'a1-envelope',
    );
    const admitted = await post(
      '/v1/processing-items/admit',
      {
        namespace: 'a1:retry',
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
          externalEventId: 'a1-processing-retry',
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
      ada('processing-admit'),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    let finalJobId = '';
    for (let n = 0; n < 2; n++) {
      if (n > 0) await new Promise((resolve) => setTimeout(resolve, 1200));
      const claim = await post('/v1/worker/claims', {}, worker(`processing-claim-${n}`));
      expect(claim.status, JSON.stringify(claim.body)).toBe(201);
      const delivery = claim.body['delivery'] as Record<string, unknown>;
      expect(delivery['deliveryGeneration']).toBe(n);
      finalJobId = String(delivery['jobId']);
      const failed = await post(
        `/v1/worker/attempts/${String(claim.body['attemptId'])}/fail`,
        { generation: claim.body['generation'] },
        attemptWorkerHeaders(String(claim.body['token']), `processing-fail-${n}`),
      );
      expect(failed.status, JSON.stringify(failed.body)).toBe(200);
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
  }, 120_000);
});
