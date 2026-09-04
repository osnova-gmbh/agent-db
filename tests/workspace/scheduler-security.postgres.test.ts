import { createHash, randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { createCoordinatorCommandPort } from '../../packages/database/src/index.ts';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const port = 55488;
const CANARY = 'CANARY_scheduler_security_do_not_print';
const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-scheduler-security',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_scheduler_security_pg',
  AGENTDB_PG_NETWORK: 'agentdb_scheduler_security_net',
};

function hashToken(token: Buffer): Buffer {
  return createHash('sha256').update(token).digest();
}

describe('coordinator scheduler security on PostgreSQL 17', () => {
  const apiPool = new pg.Pool({
    host: '127.0.0.1',
    port,
    user: 'agentdb_api',
    password: CANARY,
    database: 'agentdb',
    max: 4,
  });
  const coordinatorPool = new pg.Pool({
    host: '127.0.0.1',
    port,
    user: 'agentdb_coordinator',
    password: CANARY,
    database: 'agentdb',
    max: 4,
  });
  const ownerPool = new pg.Pool({
    host: '127.0.0.1',
    port,
    user: 'agentdb_migrator',
    password: CANARY,
    database: 'agentdb',
    max: 2,
  });

  async function ownerQuery<T extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values: unknown[] = [],
  ) {
    const client = await ownerPool.connect();
    try {
      await client.query('SET ROLE agentdb_owner');
      return client.query<T>(text, values);
    } finally {
      client.release();
    }
  }

  async function seedWorkerPrincipal(workerId: string) {
    const publisherId = randomUUID();
    const definitionId = randomUUID();
    const versionId = randomUUID();
    const poolId = randomUUID();
    await ownerQuery(
      `INSERT INTO core.publishers (publisher_id, slug, display_name, status)
       VALUES ($1::uuid, 'sec-pub', 'Security Publisher', 'active')`,
      [publisherId],
    );
    await ownerQuery(
      `INSERT INTO core.agent_definitions (definition_id, publisher_id, stable_key, display_name, status)
       VALUES ($1::uuid, $2::uuid, 'sec-agent', 'Security Agent', 'active')`,
      [definitionId, publisherId],
    );
    await ownerQuery(
      `INSERT INTO core.agent_versions (
         version_id, definition_id, version_label, executable_sha256, manifest_sha256, status
       ) VALUES ($1::uuid, $2::uuid, '1.0.0', decode(repeat('ab', 32), 'hex'), decode(repeat('cd', 32), 'hex'), 'published')`,
      [versionId, definitionId],
    );
    await ownerQuery(
      `INSERT INTO core.deployment_pools (
         pool_id, definition_id, version_id, name, status, executable_sha256, manifest_sha256
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'sec-pool', 'active', decode(repeat('ab', 32), 'hex'), decode(repeat('cd', 32), 'hex'))`,
      [poolId, definitionId, versionId],
    );
    await ownerQuery(
      `INSERT INTO core.principals (principal_id, kind, status, display_name)
       VALUES ($1::uuid, 'service', 'active', 'sec-worker')`,
      [workerId],
    );
    await ownerQuery(
      `INSERT INTO core.pool_workers (pool_id, worker_id, principal_id, status)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'active')`,
      [poolId, randomUUID(), workerId],
    );
  }

  async function insertTenant(slug: string) {
    const tenantId = randomUUID();
    const auditStreamId = randomUUID();
    await ownerQuery(
      `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle)
       VALUES ($1::uuid, $2, $3, 'active')`,
      [tenantId, slug, slug],
    );
    await ownerQuery(
      `INSERT INTO core.event_streams (
         tenant_id, stream_id, stream_key, current_position, current_hash
       ) VALUES ($1::uuid, $2::uuid, 'tenant-audit', 0, decode(repeat('00', 32), 'hex'))`,
      [tenantId, auditStreamId],
    );
    return tenantId;
  }

  async function seedTaskWorkItem(tenantId: string) {
    const workspaceId = randomUUID();
    const caseId = randomUUID();
    const taskId = randomUUID();
    const workItemId = randomUUID();
    await ownerQuery(
      `INSERT INTO core.workspaces (tenant_id, workspace_id, slug, display_name, lifecycle)
       VALUES ($1::uuid, $2::uuid, $3, 'Security Workspace', 'active')`,
      [tenantId, workspaceId, `ws-${workspaceId.slice(0, 8)}`],
    );
    await ownerQuery(
      `INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
       VALUES ($1::uuid, $2::uuid, 'case', 1, $3::uuid), ($1::uuid, $4::uuid, 'task', 1, $3::uuid)`,
      [tenantId, caseId, workspaceId, taskId],
    );
    await ownerQuery(
      `INSERT INTO core.cases (tenant_id, case_id, workspace_id, lifecycle, title)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'open', 'Security Case')`,
      [tenantId, caseId, workspaceId],
    );
    await ownerQuery(
      `INSERT INTO core.tasks (tenant_id, task_id, case_id, lifecycle, title)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'ready', 'Security Task')`,
      [tenantId, taskId, caseId],
    );
    await ownerQuery(
      `INSERT INTO core.event_streams (
         tenant_id, stream_id, stream_key, current_position, current_hash
       ) VALUES
         ($1::uuid, $2::uuid, 'case:' || $2::text, 0, decode(repeat('00', 32), 'hex')),
         ($1::uuid, $3::uuid, 'task:' || $3::text, 0, decode(repeat('00', 32), 'hex'))`,
      [tenantId, caseId, taskId],
    );
    await ownerQuery(
      `INSERT INTO core.work_items (
         tenant_id, work_item_id, root_work_item_id, parent_shape,
         case_id, task_id, lifecycle, generation
       ) VALUES ($1::uuid, $2::uuid, $2::uuid, 'task', $3::uuid, $4::uuid, 'queued', 1)`,
      [tenantId, workItemId, caseId, taskId],
    );
    return { workspaceId, caseId, taskId, workItemId };
  }

  beforeAll(async () => {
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
  }, 240_000);

  afterAll(async () => {
    await apiPool.end().catch(() => undefined);
    await coordinatorPool.end().catch(() => undefined);
    await ownerPool.end().catch(() => undefined);
    await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('denies API role access to coordinator maintenance and scheduler commands', async () => {
    const token = hashToken(randomBytes(32));
    await expect(
      apiPool.query(`SELECT core.cmd_claim_maintenance($1, $2, $3::uuid, $4, $5, $6)`, [
        'scheduler.outbox',
        'family',
        randomUUID(),
        'api-caller',
        token,
        30,
      ]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      apiPool.query(`SELECT core.cmd_claim_queue_outbox($1, $2, $3, $4)`, [
        5,
        'api-caller',
        token,
        30,
      ]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(apiPool.query(`SELECT core.cmd_claim_due_timers($1)`, [5])).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('rejects deterministic attempt token forgery and accepts opaque credentials', async () => {
    const workerId = randomUUID();
    const attemptId = randomUUID();
    const dispatchId = randomUUID();
    const tenantId = await insertTenant('sec-tenant-a');
    await ownerQuery(
      `INSERT INTO core.principals (principal_id, kind, status, display_name)
       VALUES ($1::uuid, 'service', 'active', 'sec-worker')
       ON CONFLICT DO NOTHING`,
      [workerId],
    );
    const { workItemId } = await seedTaskWorkItem(tenantId);
    await ownerQuery(
      `INSERT INTO core.queue_dispatches (
         tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'agentdb.work', 'job-sec', 1, 'pending')`,
      [tenantId, dispatchId, workItemId],
    );
    const secret = randomBytes(32);
    const digest = hashToken(secret);
    await ownerQuery(
      `INSERT INTO core.work_attempts (
         tenant_id, attempt_id, work_item_id, dispatch_id, worker_principal_id,
         generation, token_hash, lease_expires_at, lifecycle
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 1, $6, now() + interval '15 minutes', 'active')`,
      [tenantId, attemptId, workItemId, dispatchId, workerId, digest],
    );
    const forged = createHash('sha256')
      .update(Buffer.from(`agentdb.attempt.v1${attemptId}:1:${workerId}`, 'utf8'))
      .digest('hex');
    await expect(
      ownerQuery(
        `SELECT * FROM core.verify_attempt_credential($1::uuid, $2, $3::uuid, NULL::uuid)`,
        [workerId, forged, attemptId],
      ),
    ).rejects.toThrow(/authentication_required|P0001/);
    const verified = await ownerQuery<{ attempt_id: string; generation: number }>(
      `SELECT attempt_id, generation FROM core.verify_attempt_credential($1::uuid, $2, $3::uuid, NULL::uuid)`,
      [workerId, secret.toString('hex'), attemptId],
    );
    expect(verified.rows[0]?.generation).toBe(1);
  });

  it('claims only caller-owned outbox rows and reclaims expired publishing leases', async () => {
    const tenantId = await insertTenant('outbox-tenant-a');
    const pendingIds = [randomUUID(), randomUUID()];
    for (const outboxId of pendingIds) {
      await ownerQuery(
        `INSERT INTO core.outbox_messages (tenant_id, outbox_id, destination, payload, lifecycle, generation)
         VALUES ($1::uuid, $2::uuid, 'queue.publication', '{"jobId":"j"}'::jsonb, 'pending', 1)`,
        [tenantId, outboxId],
      );
    }
    const expiredId = randomUUID();
    await ownerQuery(
      `INSERT INTO core.outbox_messages (
         tenant_id, outbox_id, destination, payload, lifecycle, generation, lease_expires_at, claimed_by
       ) VALUES ($1::uuid, $2::uuid, 'queue.publication', '{"jobId":"expired"}'::jsonb, 'publishing', 2, now() - interval '1 minute', 'stale-coordinator')`,
      [tenantId, expiredId],
    );
    const liveId = randomUUID();
    await ownerQuery(
      `INSERT INTO core.outbox_messages (
         tenant_id, outbox_id, destination, payload, lifecycle, generation, lease_expires_at, claimed_by
       ) VALUES ($1::uuid, $2::uuid, 'queue.publication', '{"jobId":"live"}'::jsonb, 'publishing', 3, now() + interval '5 minutes', 'other-coordinator')`,
      [tenantId, liveId],
    );
    const tokenA = hashToken(randomBytes(32));
    const tokenB = hashToken(randomBytes(32));
    const claimA = await coordinatorPool.query<{
      cmd_claim_queue_outbox: Array<{ outboxId: string }>;
    }>(`SELECT core.cmd_claim_queue_outbox($1, $2, $3, $4) AS cmd_claim_queue_outbox`, [
      2,
      'coord-a',
      tokenA,
      30,
    ]);
    const claimB = await coordinatorPool.query<{
      cmd_claim_queue_outbox: Array<{ outboxId: string }>;
    }>(`SELECT core.cmd_claim_queue_outbox($1, $2, $3, $4) AS cmd_claim_queue_outbox`, [
      2,
      'coord-b',
      tokenB,
      30,
    ]);
    const idsA = (claimA.rows[0]?.cmd_claim_queue_outbox ?? []).map((row) => row.outboxId);
    const idsB = (claimB.rows[0]?.cmd_claim_queue_outbox ?? []).map((row) => row.outboxId);
    expect(idsA.length).toBeGreaterThan(0);
    expect(idsB.length).toBeGreaterThan(0);
    expect(idsA.some((id) => idsB.includes(id))).toBe(false);
    expect([...idsA, ...idsB]).toContain(expiredId);
    expect([...idsA, ...idsB]).not.toContain(liveId);
  });

  it('does not overwrite a satisfied wait during due timer processing', async () => {
    const tenantId = await insertTenant('timer-tenant-a');
    const { caseId } = await seedTaskWorkItem(tenantId);
    const waitId = randomUUID();
    const timerId = randomUUID();
    await ownerQuery(
      `UPDATE core.cases SET lifecycle = 'waiting' WHERE tenant_id = $1::uuid AND case_id = $2::uuid`,
      [tenantId, caseId],
    );
    await ownerQuery(
      `INSERT INTO core.waits (tenant_id, wait_id, case_id, kind, lifecycle, mandatory, due_at)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'time', 'pending', true, now() - interval '1 minute')`,
      [tenantId, waitId, caseId],
    );
    await ownerQuery(
      `INSERT INTO core.timers (tenant_id, timer_id, wait_id, due_at, lifecycle)
       VALUES ($1::uuid, $2::uuid, $3::uuid, now() - interval '1 minute', 'scheduled')`,
      [tenantId, timerId, waitId],
    );
    await ownerQuery(
      `UPDATE core.waits SET lifecycle = 'satisfied', version = version + 1 WHERE tenant_id = $1::uuid AND wait_id = $2::uuid`,
      [tenantId, waitId],
    );
    const claimed = await coordinatorPool.query<{ cmd_claim_due_timers: unknown }>(
      `SELECT core.cmd_claim_due_timers($1) AS cmd_claim_due_timers`,
      [5],
    );
    expect(claimed.rows[0]?.cmd_claim_due_timers).toEqual([]);
    const wait = await ownerQuery(
      `SELECT lifecycle FROM core.waits WHERE tenant_id = $1::uuid AND wait_id = $2::uuid`,
      [tenantId, waitId],
    );
    expect(wait.rows[0]?.['lifecycle']).toBe('satisfied');
  });

  it('rejects stale heartbeats and expires running executions once', async () => {
    const tenantId = await insertTenant('attempt-tenant-a');
    const workerId = randomUUID();
    const attemptId = randomUUID();
    const dispatchId = randomUUID();
    await seedWorkerPrincipal(workerId);
    const { workItemId } = await seedTaskWorkItem(tenantId);
    await ownerQuery(
      `UPDATE core.work_items
          SET lifecycle = 'claimed', current_attempt_id = $3::uuid
        WHERE tenant_id = $1::uuid AND work_item_id = $2::uuid`,
      [tenantId, workItemId, attemptId],
    );
    await ownerQuery(
      `INSERT INTO core.queue_dispatches (tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'agentdb.work', 'hb-job', 1, 'published')`,
      [tenantId, dispatchId, workItemId],
    );
    const secret = randomBytes(32);
    await ownerQuery(
      `INSERT INTO core.work_attempts (
         tenant_id, attempt_id, work_item_id, dispatch_id, worker_principal_id,
         generation, token_hash, lease_expires_at, lifecycle
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 1, $6, now() - interval '1 minute', 'active')`,
      [tenantId, attemptId, workItemId, dispatchId, workerId, hashToken(secret)],
    );
    const requestId = randomUUID();
    const correlationId = randomUUID();
    const workerClient = await apiPool.connect();
    try {
      await workerClient.query('BEGIN');
      await workerClient.query(
        `SELECT core.begin_request('worker', NULL, $1::uuid, $2::uuid, $3::uuid)`,
        [workerId, requestId, correlationId],
      );
      await expect(
        workerClient.query(`SELECT core.cmd_heartbeat_attempt($1::uuid, 1)`, [attemptId]),
      ).rejects.toThrow(/stale_attempt|lease expired|P0001/);
    } finally {
      await workerClient.query('ROLLBACK').catch(() => undefined);
      workerClient.release();
    }
    const expired = await coordinatorPool.query<{ cmd_expire_stale_work_attempts: unknown }>(
      `SELECT core.cmd_expire_stale_work_attempts($1) AS cmd_expire_stale_work_attempts`,
      [5],
    );
    expect(Array.isArray(expired.rows[0]?.cmd_expire_stale_work_attempts)).toBe(true);
    const attempt = await ownerQuery(
      `SELECT lifecycle FROM core.work_attempts WHERE attempt_id = $1::uuid`,
      [attemptId],
    );
    expect(attempt.rows[0]?.['lifecycle']).toBe('expired');
    const again = await coordinatorPool.query<{ cmd_expire_stale_work_attempts: unknown }>(
      `SELECT core.cmd_expire_stale_work_attempts($1) AS cmd_expire_stale_work_attempts`,
      [5],
    );
    expect(again.rows[0]?.cmd_expire_stale_work_attempts).toEqual([]);
    const replacements = await ownerQuery(
      `SELECT count(*)::int AS count FROM core.queue_dispatches WHERE supersedes_dispatch_id = $1::uuid`,
      [dispatchId],
    );
    expect(Number(replacements.rows[0]?.['count'])).toBe(1);
  });

  it('fences scheduler families through maintenance claims', async () => {
    const commands = createCoordinatorCommandPort(coordinatorPool, { instanceId: 'sec-test' });
    const claim = await commands.execute({
      name: 'coordinator.maintenance.claim',
      input: {
        jobKind: 'scheduler.outbox',
        resourceType: 'family',
        resourceId: '00000000-0000-4000-8000-000000000001',
        claimedBy: 'sec-test',
      },
      fence: 'outbox',
    });
    expect(claim).toMatchObject({ claimId: expect.any(String), generation: expect.any(Number) });
    await expect(
      commands.execute({
        name: 'coordinator.maintenance.finish',
        input: {
          claimId: String((claim as { claimId: string }).claimId),
          generation: Number((claim as { generation: number }).generation) + 1,
          token: (claim as { token: Buffer }).token,
        },
        fence: 'outbox',
      }),
    ).rejects.toThrow(/stale_attempt|P0001/);
  });

  it('returns idempotent replacement dispatch without duplicating outbox rows', async () => {
    const tenantId = await insertTenant('replace-tenant-a');
    const dispatchId = randomUUID();
    const { workItemId } = await seedTaskWorkItem(tenantId);
    await ownerQuery(
      `INSERT INTO core.queue_dispatches (tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'agentdb.work', 'replace-job', 1, 'pending')`,
      [tenantId, dispatchId, workItemId],
    );
    const replacement = randomUUID();
    const first = await coordinatorPool.query(
      `SELECT core.cmd_replace_dispatch($1::uuid, $2::uuid) AS body`,
      [dispatchId, replacement],
    );
    const second = await coordinatorPool.query(
      `SELECT core.cmd_replace_dispatch($1::uuid, $2::uuid) AS body`,
      [dispatchId, randomUUID()],
    );
    expect(first.rows[0]?.['body']).toMatchObject({ dispatchId: replacement });
    expect(second.rows[0]?.['body']).toMatchObject({ idempotent: true, dispatchId: replacement });
    const outboxCount = await ownerQuery(
      `SELECT count(*)::int AS count
         FROM core.outbox_messages
        WHERE tenant_id = $1::uuid
          AND destination = 'queue.publication'
          AND payload->>'dispatchId' = $2`,
      [tenantId, replacement],
    );
    expect(Number(outboxCount.rows[0]?.['count'])).toBe(1);
  });
});
