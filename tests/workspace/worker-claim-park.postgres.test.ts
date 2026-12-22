import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../packages/db-core/src/migration/index.ts';

/**
 * The worker hot path on the single queue (migration 20261218000450): claim, heartbeat,
 * executions, checkpoints, park, complete and fail as the Runtime worker routes call them,
 * lease expiry and exactly-once crash redelivery, the dead letter, and the coordinator sweeps
 * (due timers, expired leases, retention), on PostgreSQL 17 with no broker.
 * Set AGENTDB_EXTERNAL_PG=1 to use an already running server on the test port.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_worker_claim_park_pg17_do_not_print';
const testPort = process.env['AGENTDB_WORKER_CLAIM_TEST_PORT'] ?? '55452';
const external = process.env['AGENTDB_EXTERNAL_PG'] === '1';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';

function roleConfig(user: string, password = CANARY): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(external ? (process.env['AGENTDB_EXTERNAL_PG_PORT'] ?? '55447') : testPort),
    connectionTimeoutMillis: 5_000,
    user,
    password,
    database: 'agentdb',
  };
}

async function admin(sql: string): Promise<void> {
  const client = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

async function startEphemeralPostgres(name: string): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
  const args = ['run', '-d', '--rm', '--name', name, '--cpus', '1', '--memory', '1g'];
  args.push('-p', `127.0.0.1:${testPort}:5432`);
  for (const env of [
    'POSTGRES_USER=agentdb_local',
    'POSTGRES_PASSWORD=replace-me-local-only',
    'POSTGRES_DB=agentdb',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    'LANG=C.UTF-8',
    'LC_ALL=C.UTF-8',
  ])
    args.push('-e', env);
  const extraLabel = process.env['AGENTDB_DOCKER_LABEL'];
  if (extraLabel) args.push('--label', extraLabel);
  args.push(pgImage, 'postgres', '-c', 'statement_timeout=30s', '-c', 'max_connections=50');
  await execFileAsync(dockerBin, args);
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const ok = await admin('SELECT 1')
      .then(() => true)
      .catch(() => false);
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL container ${name} did not become ready in time`);
}

type Row = Record<string, unknown>;
type Claim = {
  attemptId: string;
  workItemId: string;
  generation: number;
  token: string;
  runId: string;
  kind: string;
  route: { definitionId: string; installationId: string };
  resume?: {
    checkpointId: string;
    priorExecutionId: string;
    sha256: string;
    delivery: { inlineUtf8: string };
  };
};
type Worker = { tenant: string; principal: string; worker: string; pool: string };

const sha = (value: string) => createHash('sha256').update(value).digest();

describe('worker claim, park and delivery on core.queue', () => {
  it('claims, settles, redelivers, dead-letters and sweeps on one table', async () => {
    const name = `agentdb-worker-claim-${randomUUID().slice(0, 8)}`;
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    try {
      if (!external) await startEphemeralPostgres(name);
      for (const sql of provisionRoleStatements(env)) await admin(sql);
      await admin('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });

      const api = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
      const coordinator = new pg.Pool({ ...roleConfig('agentdb_coordinator'), max: 2 });
      // Fixture rows of authority tables are seeded by the superuser.
      const seed = new pg.Pool({ ...roleConfig('agentdb_local', 'replace-me-local-only'), max: 2 });
      for (const p of [api, coordinator, seed]) p.on('error', () => undefined);
      try {
        const columns = new Map<string, Set<string>>();
        const cols = await seed.query(
          `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='core'`,
        );
        for (const r of cols.rows as Array<{ table_name: string; column_name: string }>) {
          if (!columns.has(r.table_name)) columns.set(r.table_name, new Set());
          columns.get(r.table_name)!.add(r.column_name);
        }
        // Insert only the columns the table has, so the fixture does not depend on columns
        // that other reconcile slices remove (the legacy routing name of 000300).
        const insert = async (table: string, row: Row) => {
          const keys = Object.keys(row).filter((k) => columns.get(table)?.has(k));
          await seed.query(
            `INSERT INTO core.${table} (${keys.join(',')}) VALUES (${keys.map((_, i) => '$' + (i + 1)).join(',')})`,
            keys.map((k) => row[k]),
          );
        };
        const owner = (sql: string, values: unknown[] = []) => seed.query(sql, values);

        const tenantA = randomUUID();
        const tenantB = randomUUID();
        const slugOf = (id: string) => 't' + id.replace(/-/g, '').slice(0, 12);
        type Agent = { definition: string; installation: string; version: string };
        const agents = new Map<string, Agent>();
        const workers: Worker[] = [];
        const definition = async (tenant: string, pool: string, label: string) => {
          const publisher = randomUUID();
          const def = randomUUID();
          const version = randomUUID();
          const installation = randomUUID();
          const principal = randomUUID();
          await insert('publishers', {
            tenant_id: tenant,
            publisher_id: publisher,
            slug: 'p' + label,
            display_name: label,
          });
          await insert('agent_definitions', {
            tenant_id: tenant,
            definition_id: def,
            publisher_id: publisher,
            slug: 'd' + label,
            display_name: label,
            queue_name: 'q.' + label,
          });
          await insert('agent_versions', {
            tenant_id: tenant,
            version_id: version,
            definition_id: def,
            semantic_version: '1.0.0',
            status: 'published',
            artifact_digest: sha(label),
          });
          await insert('principals', {
            principal_id: principal,
            kind: 'agent',
            display_name: label,
          });
          await insert('agent_installations', {
            tenant_id: tenant,
            installation_id: installation,
            definition_id: def,
            version_id: version,
            principal_id: principal,
          });
          await insert('agent_deployments', {
            tenant_id: tenant,
            definition_id: def,
            installation_id: installation,
            pool_id: pool,
            queue_name: 'q.' + label,
          });
          const agent = { definition: def, installation, version };
          agents.set(label, agent);
          return agent;
        };
        const poolFor = async (tenant: string, label: string) => {
          const pool = randomUUID();
          await insert('deployment_pools', {
            tenant_id: tenant,
            pool_id: pool,
            slug: 'pool' + label,
            display_name: label,
          });
          return pool;
        };
        const enroll = async (tenant: string, pool: string, label: string) => {
          const principal = randomUUID();
          const worker = randomUUID();
          await insert('principals', {
            principal_id: principal,
            kind: 'service',
            display_name: label,
          });
          await insert('pool_workers', {
            tenant_id: tenant,
            worker_id: worker,
            pool_id: pool,
            principal_id: principal,
            worker_name: label,
            token_sha256: sha('worker-token-' + label),
          });
          const w = { tenant, principal, worker, pool };
          workers.push(w);
          return w;
        };

        await insert('tenants', {
          tenant_id: tenantA,
          slug: slugOf(tenantA),
          display_name: 'Tenant A',
        });
        await insert('tenants', {
          tenant_id: tenantB,
          slug: slugOf(tenantB),
          display_name: 'Tenant B',
        });
        const poolA = await poolFor(tenantA, 'a');
        const poolB = await poolFor(tenantB, 'b');
        const a1 = await definition(tenantA, poolA, 'alpha');
        const a2 = await definition(tenantA, poolA, 'beta');
        const b1 = await definition(tenantB, poolB, 'gamma');
        const wA = await enroll(tenantA, poolA, 'worker-a');
        const wA2 = await enroll(tenantA, poolA, 'worker-a2');
        const wB = await enroll(tenantB, poolB, 'worker-b');

        // Queue rows are produced by admission and intake commands of other slices; the
        // fixture writes them directly with their run.
        const enqueue = async (
          tenant: string,
          agent: Agent,
          opts: {
            kind?: 'work' | 'intake';
            priority?: number;
            maxAttempts?: number;
            availableAt?: string;
          } = {},
        ) => {
          const item = randomUUID();
          const kind = opts.kind ?? 'work';
          let run: string | null = null;
          if (kind === 'work') {
            run = randomUUID();
            await insert('runs', {
              tenant_id: tenant,
              run_id: run,
              installation_id: agent.installation,
              definition_id: agent.definition,
              version_id: agent.version,
            });
          }
          await insert('queue', {
            tenant_id: tenant,
            item_id: item,
            definition_id: agent.definition,
            installation_id: agent.installation,
            kind,
            source_id: kind === 'intake' ? randomUUID() : null,
            external_key: kind === 'intake' ? 'mail-' + item : null,
            run_id: run,
            root_item_id: item,
            priority: opts.priority ?? 100,
            max_attempts: opts.maxAttempts ?? 5,
            available_at: opts.availableAt ?? new Date(Date.now() - 1000).toISOString(),
            payload: { input: { artifactId: item, sha256: 'a'.repeat(64) } },
          });
          return item;
        };

        // A worker request: worker scope with the tenant and principal its credential derives.
        const asWorker = async <T>(
          w: Worker,
          fn: (c: pg.PoolClient) => Promise<T>,
          attempt?: string,
        ): Promise<T> => {
          const c = await api.connect();
          try {
            await c.query('BEGIN');
            await c.query(
              `SELECT set_config('agentdb.scope','worker',true), set_config('agentdb.tenant_id',$1,true),
                      set_config('agentdb.principal_id',$2,true), set_config('agentdb.worker_id',$3,true),
                      set_config('agentdb.attempt_id',$4,true)`,
              [w.tenant, w.principal, w.worker, attempt ?? ''],
            );
            const result = await fn(c);
            await c.query('COMMIT');
            return result;
          } catch (error) {
            await c.query('ROLLBACK').catch(() => undefined);
            throw error;
          } finally {
            c.release();
          }
        };
        const call = async (w: Worker, sql: string, values: unknown[], attempt?: string) =>
          asWorker(
            w,
            async (c) => Object.values((await c.query(sql, values)).rows[0] ?? {})[0] as Row | null,
            attempt,
          );
        const claim = async (w: Worker, dispatch: string | null = null, key = randomUUID()) =>
          (await call(w, 'SELECT core.cmd_claim_work($1,$2,$3,$4)', [
            randomUUID(),
            dispatch,
            key,
            sha('claim-' + key),
          ])) as Claim | null;
        const heartbeat = (w: Worker, c: Claim) =>
          call(
            w,
            'SELECT core.cmd_heartbeat_attempt($1,$2)',
            [c.attemptId, c.generation],
            c.attemptId,
          );
        const complete = (w: Worker, c: Claim, key = randomUUID()) =>
          call(
            w,
            'SELECT core.cmd_complete_attempt($1,$2,$3,$4,$5)',
            [c.attemptId, c.generation, 'c'.repeat(64), key, sha('complete-' + key)],
            c.attemptId,
          );
        const fail = (w: Worker, c: Claim, key = randomUUID(), retryable = true) =>
          call(
            w,
            'SELECT core.cmd_fail_attempt($1,$2,$3,$4,$5,$6)',
            [c.attemptId, c.generation, key, sha('fail-' + key), 'boom', retryable],
            c.attemptId,
          );
        const startExecution = async (w: Worker, c: Claim) => {
          const id = randomUUID();
          await call(
            w,
            'SELECT core.cmd_start_execution($1,$2,$3)',
            [id, c.attemptId, c.generation],
            c.attemptId,
          );
          return id;
        };
        const checkpoint = async (w: Worker, c: Claim, execution: string, extra: Row = {}) => {
          const id = randomUUID();
          const state = {
            format: 'agentdb.checkpoint.v2',
            resumeFormat: 'agentdb.checkpoint.v2',
            cursor: { kind: 'proof', value: id },
            pendingWaits: [],
            ...extra,
          };
          await call(
            w,
            'SELECT core.cmd_create_checkpoint($1,$2,$3,$4)',
            [id, execution, c.generation, state],
            c.attemptId,
          );
          return { id, state };
        };
        const park = (w: Worker, c: Claim, cp: string, key = randomUUID()) =>
          call(
            w,
            'SELECT core.cmd_park_attempt($1,$2,$3,$4,$5)',
            [c.attemptId, c.generation, cp, key, sha('park-' + key)],
            c.attemptId,
          );
        const sweep = async (fn: string, args: unknown[] = []) => {
          const c = await coordinator.connect();
          try {
            const placeholders = args.map((_, i) => '$' + (i + 1)).join(',');
            return (await c.query(`SELECT core.${fn}(${placeholders}) AS r`, args)).rows[0].r;
          } finally {
            c.release();
          }
        };
        const item = async (tenant: string, id: string) =>
          (
            await owner(
              'SELECT state, generation, attempt_count, dead_reason, run_id, payload FROM core.queue WHERE tenant_id=$1 AND item_id=$2',
              [tenant, id],
            )
          ).rows[0];
        const expireLease = (tenant: string, attempt: string) =>
          owner(
            `UPDATE core.work_attempts SET lease_expires_at=clock_timestamp()-interval '1 second'
              WHERE tenant_id=$1 AND attempt_id=$2 AND lifecycle='active'`,
            [tenant, attempt],
          );
        const errorCode = async (p: Promise<unknown>) =>
          p.then(
            () => 'ok',
            (e: { message?: string }) => String(e.message ?? e),
          );

        // --- 1. Claim, heartbeat and complete; ordering priority DESC, available_at ASC. ---
        const older = await enqueue(tenantA, a1, {
          availableAt: new Date(Date.now() - 60_000).toISOString(),
        });
        const newer = await enqueue(tenantA, a1);
        const urgent = await enqueue(tenantA, a2, { priority: 500 });
        const first = (await claim(wA))!;
        expect(first.workItemId).toBe(urgent);
        expect(first.route.definitionId).toBe(a2.definition);
        expect(first.token).toMatch(/^[0-9a-f]{64}$/);
        expect(await heartbeat(wA, first)).toMatchObject({
          alive: true,
          generation: first.generation,
        });
        // Another worker of the pool skips the locked row and takes the next one.
        const second = (await claim(wA2))!;
        expect(second.workItemId).toBe(older);
        const completeKey = randomUUID();
        const done = await complete(wA, first, completeKey);
        expect(done).toMatchObject({ lifecycle: 'completed', attemptId: first.attemptId });
        // A lost response replays the exact receipt; a changed request with the key conflicts.
        expect(await complete(wA, first, completeKey)).toEqual(done);
        expect(await item(tenantA, urgent)).toMatchObject({ state: 'done', attempt_count: 1 });
        expect(await errorCode(heartbeat(wA, first))).toContain('stale_attempt');
        expect(
          (
            await owner('SELECT lifecycle FROM core.runs WHERE tenant_id=$1 AND run_id=$2', [
              tenantA,
              first.runId,
            ])
          ).rows,
        ).toEqual([{ lifecycle: 'succeeded' }]);
        expect(await complete(wA2, second)).toMatchObject({ lifecycle: 'completed' });
        const third = (await claim(wA))!;
        expect(third.workItemId).toBe(newer);
        await complete(wA, third);
        expect(await claim(wA)).toBeNull();

        // --- 2. Two tenants, two definitions and both kinds on one table. ---
        const flood = await Promise.all(Array.from({ length: 20 }, () => enqueue(tenantA, a1)));
        const intakeA = await enqueue(tenantA, a2, { kind: 'intake', priority: 200 });
        const onlyB = await enqueue(tenantB, b1);
        // Tenant B's worker is never starved by tenant A's backlog, and never sees A's rows.
        const claimedB = (await claim(wB))!;
        expect(claimedB.workItemId).toBe(onlyB);
        expect(await claim(wB)).toBeNull();
        expect(await errorCode(claim(wB, flood[0]!))).toBe('ok');
        // An intake row gets its run when it is claimed.
        expect((await item(tenantA, intakeA)).run_id).toBeNull();
        const intake = (await claim(wA))!;
        expect(intake).toMatchObject({ workItemId: intakeA, kind: 'intake' });
        expect(intake.runId).toMatch(/^[0-9a-f-]{36}$/);
        expect(await item(tenantA, intakeA)).toMatchObject({
          state: 'claimed',
          run_id: intake.runId,
        });
        expect(
          (
            await owner(
              'SELECT installation_id, definition_id FROM core.runs WHERE tenant_id=$1 AND run_id=$2',
              [tenantA, intake.runId],
            )
          ).rows,
        ).toEqual([{ installation_id: a2.installation, definition_id: a2.definition }]);
        await complete(wA, intake);
        await complete(wB, claimedB);
        // A worker cannot claim for a definition its pool does not deploy.
        expect(await claim(wB, flood[1]!)).toBeNull();
        for (let i = 0; i < flood.length; i += 1) await complete(wA, (await claim(wA))!);
        expect(await claim(wA)).toBeNull();

        // --- 3. Fail: retry with backoff, then dead at max_attempts without blocking. ---
        const poison = await enqueue(tenantA, a1, { maxAttempts: 2, priority: 900 });
        const behind = await enqueue(tenantA, a1, { priority: 100 });
        const p1 = (await claim(wA))!;
        expect(p1.workItemId).toBe(poison);
        expect(await fail(wA, p1)).toMatchObject({ itemState: 'ready' });
        const retried = await item(tenantA, poison);
        expect(retried).toMatchObject({
          state: 'ready',
          generation: p1.generation + 1,
          attempt_count: 1,
        });
        // The backoff keeps the poison row out of the way: the row behind it is claimable.
        const b = (await claim(wA))!;
        expect(b.workItemId).toBe(behind);
        await owner(
          `UPDATE core.queue SET available_at=clock_timestamp()-interval '1 second' WHERE item_id=$1`,
          [poison],
        );
        const p2 = (await claim(wA))!;
        expect(p2).toMatchObject({ workItemId: poison, generation: p1.generation + 1 });
        expect(await fail(wA, p2)).toMatchObject({ itemState: 'dead' });
        expect(await item(tenantA, poison)).toMatchObject({
          state: 'dead',
          dead_reason: 'attempts_exhausted',
          attempt_count: 2,
        });
        const dead = await owner(
          `SELECT count(*)::int AS n FROM core.events WHERE tenant_id=$1 AND event_type='queue.dead_lettered'
             AND payload->>'itemId'=$2`,
          [tenantA, poison],
        );
        expect(dead.rows).toEqual([{ n: 1 }]);
        const signalType = await owner(
          `SELECT count(*)::int AS n FROM core.signal_type_versions WHERE type_key='queue.dead_lettered'`,
        );
        if (signalType.rows[0].n > 0) {
          const signals = await owner(
            `SELECT count(*)::int AS n FROM core.signals WHERE tenant_id=$1 AND signal_type_key='queue.dead_lettered'`,
            [tenantA],
          );
          expect(signals.rows).toEqual([{ n: 1 }]);
        }
        // The dead row is never claimed again; the row behind it completes.
        expect(await complete(wA, b)).toMatchObject({ lifecycle: 'completed' });
        expect(await claim(wA)).toBeNull();
        // A non-retryable failure dead-letters at once with its reason.
        const fatal = await enqueue(tenantA, a1);
        const f1 = (await claim(wA))!;
        await fail(wA, f1, randomUUID(), false);
        expect(await item(tenantA, fatal)).toMatchObject({
          state: 'dead',
          dead_reason: 'boom',
          attempt_count: 1,
        });

        // --- 4. Lease expiry: exactly-once crash redelivery with the verified checkpoint. ---
        const crashing = await enqueue(tenantA, a1);
        const c1 = (await claim(wA))!;
        const exec = await startExecution(wA, c1);
        const saved = await checkpoint(wA, c1, exec);
        await expireLease(tenantA, c1.attemptId);
        // Two coordinators sweep at once: the lease is redelivered exactly once.
        const [s1, s2] = await Promise.all([
          sweep('sweep_expired_leases', [10]),
          sweep('sweep_expired_leases', [10]),
        ]);
        expect(s1 + s2).toBe(1);
        const expired = await owner(
          `SELECT lifecycle FROM core.work_attempts WHERE tenant_id=$1 AND work_item_id=$2`,
          [tenantA, crashing],
        );
        expect(expired.rows).toEqual([{ lifecycle: 'expired' }]);
        expect(await item(tenantA, crashing)).toMatchObject({
          state: 'ready',
          generation: c1.generation + 1,
        });
        const c2 = (await claim(wA2))!;
        expect(c2).toMatchObject({ workItemId: crashing, generation: c1.generation + 1 });
        expect(c2.attemptId).not.toBe(c1.attemptId);
        expect(c2.resume).toMatchObject({ checkpointId: saved.id, priorExecutionId: exec });
        expect(JSON.parse(c2.resume!.delivery.inlineUtf8)).toEqual(saved.state);
        expect(createHash('sha256').update(c2.resume!.delivery.inlineUtf8).digest('hex')).toBe(
          c2.resume!.sha256,
        );
        // The fenced attempt can neither heartbeat nor settle the row.
        expect(await errorCode(heartbeat(wA, c1))).toContain('stale_attempt');
        expect(await errorCode(complete(wA, c1))).toContain('stale_attempt');
        expect(await complete(wA2, c2)).toMatchObject({ lifecycle: 'completed' });
        // A forged latest checkpoint is never resumed, and no older one is used instead.
        const forged = await enqueue(tenantA, a1);
        const g1 = (await claim(wA))!;
        const gexec = await startExecution(wA, g1);
        await checkpoint(wA, g1, gexec);
        await checkpoint(wA, g1, gexec, {
          runtime: {
            execution_id: randomUUID(),
            identity: { tenant_id: tenantA, run_id: g1.runId },
          },
        });
        await expireLease(tenantA, g1.attemptId);
        await sweep('sweep_expired_leases', [10]);
        expect(await item(tenantA, forged)).toMatchObject({
          state: 'dead',
          dead_reason: 'unverified_checkpoint',
        });
        // Expiry at max_attempts dead-letters.
        const lastTry = await enqueue(tenantA, a1, { maxAttempts: 1 });
        const l1 = (await claim(wA))!;
        await expireLease(tenantA, l1.attemptId);
        await sweep('sweep_expired_leases', [10]);
        expect(await item(tenantA, lastTry)).toMatchObject({
          state: 'dead',
          dead_reason: 'lease_expired_attempts_exhausted',
        });

        // --- 5. Park: continuation now, or parked until a timer fires exactly once. ---
        const parking = await enqueue(tenantA, a1);
        const k1 = (await claim(wA))!;
        const kexec = await startExecution(wA, k1);
        const old = await checkpoint(wA, k1, kexec);
        const latest = await checkpoint(wA, k1, kexec);
        expect(await errorCode(park(wA, k1, old.id))).toContain('invalid_transition');
        const parkKey = randomUUID();
        const parked = (await park(wA, k1, latest.id, parkKey))!;
        expect(parked).toMatchObject({
          waiting: false,
          checkpointId: latest.id,
          priorExecutionId: kexec,
        });
        // Park stays idempotent through idempotency_records: the same key replays the receipt.
        expect(await park(wA, k1, latest.id, parkKey)).toEqual(parked);
        expect(await item(tenantA, parking)).toMatchObject({ state: 'done' });
        const successor = String(parked['successorDispatchId']);
        const next = (await claim(wA, successor))!;
        expect(next).toMatchObject({ workItemId: successor, generation: k1.generation + 1 });
        expect(next.resume).toMatchObject({ checkpointId: latest.id, priorExecutionId: kexec });
        await complete(wA, next);

        const sleeping = await enqueue(tenantA, a1);
        const t1 = (await claim(wA))!;
        const texec = await startExecution(wA, t1);
        const tcp = await checkpoint(wA, t1, texec);
        const wait = randomUUID();
        await owner(
          `INSERT INTO core.waits (tenant_id, wait_id, run_id, work_item_id, attempt_id, wait_kind, wake_at)
           VALUES ($1,$2,$3,$4,$5,'timer',clock_timestamp()+interval '1 hour')`,
          [tenantA, wait, t1.runId, sleeping, t1.attemptId],
        );
        expect(await park(wA, t1, tcp.id)).toMatchObject({ waiting: true });
        expect(await item(tenantA, sleeping)).toMatchObject({ state: 'parked' });
        expect(await sweep('sweep_due_timer_waits', [10])).toBe(0);
        await owner(
          `UPDATE core.waits SET wake_at=clock_timestamp()-interval '1 second' WHERE wait_id=$1`,
          [wait],
        );
        const [f1s, f2s] = await Promise.all([
          sweep('sweep_due_timer_waits', [10]),
          sweep('sweep_due_timer_waits', [10]),
        ]);
        expect(f1s + f2s).toBe(1);
        expect(await sweep('sweep_due_timer_waits', [10])).toBe(0);
        const fired = (
          await owner(
            `SELECT continuation_work_item_id AS "continuationItemId", status FROM core.waits WHERE tenant_id=$1 AND wait_id=$2`,
            [tenantA, wait],
          )
        ).rows;
        expect(fired).toMatchObject([{ status: 'satisfied' }]);
        const continuations = await owner(
          'SELECT item_id, state, generation FROM core.queue WHERE tenant_id=$1 AND parent_item_id=$2',
          [tenantA, sleeping],
        );
        expect(continuations.rows).toEqual([
          {
            item_id: fired[0]['continuationItemId'],
            state: 'ready',
            generation: t1.generation + 1,
          },
        ]);
        const woke = (await claim(wA))!;
        expect(woke.workItemId).toBe(fired[0]['continuationItemId']);
        expect(woke.resume).toMatchObject({ checkpointId: tcp.id });
        await complete(wA, woke);

        // --- 6. Checkpoints above the claim limit are rejected when written. ---
        const big = await enqueue(tenantA, a1);
        const big1 = (await claim(wA))!;
        const bexec = await startExecution(wA, big1);
        expect(
          await errorCode(checkpoint(wA, big1, bexec, { blob: 'x'.repeat(70_000) })),
        ).toContain('validation_failed');
        await complete(wA, big1);
        expect((await item(tenantA, big)).state).toBe('done');

        // --- 7. Retention: old done rows go, undiscarded dead rows stay. ---
        await owner(
          `UPDATE core.queue SET updated_at=clock_timestamp()-interval '8 days', dead_at=CASE WHEN state='dead' THEN clock_timestamp()-interval '8 days' END
            WHERE tenant_id=$1 AND state IN ('done','dead')`,
          [tenantA],
        );
        const doneBefore = (
          await owner(
            `SELECT count(*)::int AS n FROM core.queue WHERE tenant_id=$1 AND state='done'`,
            [tenantA],
          )
        ).rows[0].n;
        expect(doneBefore).toBeGreaterThan(20);
        const deleted = await sweep('sweep_queue_retention', [1000, '7 days']);
        const left = await owner(
          `SELECT state, count(*)::int AS n FROM core.queue WHERE tenant_id=$1 GROUP BY state ORDER BY state`,
          [tenantA],
        );
        expect(deleted).toBeGreaterThan(20);
        // Done rows still referenced by a checkpoint or wait stay until those go.
        const deadLeft = left.rows.find((r: Row) => r['state'] === 'dead');
        expect(deadLeft).toEqual({ state: 'dead', n: 4 });
        const doneLeft = (left.rows.find((r: Row) => r['state'] === 'done') ?? { n: 0 })
          .n as number;
        expect(doneLeft).toBeLessThan(doneBefore);
        // A discarded dead row is removed by the next sweep once past the window.
        await owner(
          `UPDATE core.queue SET discarded_at=clock_timestamp()-interval '8 days' WHERE tenant_id=$1 AND item_id=$2`,
          [tenantA, fatal],
        );
        expect(await sweep('sweep_queue_retention', [1000, '7 days'])).toBe(1);
        expect(await item(tenantA, fatal)).toBeUndefined();
        // The coordinator calls each sweep with the batch size only (TS2).
        expect(await sweep('sweep_queue_retention', [1000])).toBe(0);
        expect(await item(tenantA, poison)).toMatchObject({ state: 'dead' });
        // Tenant B's rows are untouched by tenant A's window.
        expect(await item(tenantB, onlyB)).toMatchObject({ state: 'done' });
      } finally {
        await api.end();
        await coordinator.end();
        await seed.end();
      }
    } finally {
      if (!external) await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
    }
  }, 180_000);
});
