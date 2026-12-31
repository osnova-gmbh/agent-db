import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  withQueueTransaction,
  type TransactionContextIdentity,
} from '../../packages/database/src/index.ts';
import { claimQueueWork } from '../../packages/database/src/queue-delivery/claim.ts';
import {
  composePaths,
  composeQuery,
  composeReset,
  composeUp,
  testFixtureNames,
} from '../../scripts/compose.mjs';

// Migration 20261231000100__claim_hot_path: run admission takes the tenant module-admission
// lock (168) shared, module control still excludes it, and the rewritten claim, completion and
// query admission keep their answers while writing each row and idempotency record once.
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const password = 'claim-hot-path-canary';
const port = 55494;
const MODULE_LOCK = 'SELECT pg_advisory_xact_lock(hashtextextended($1, 168))';

type Stats = Record<string, { ins: number; upd: number; del: number }>;

async function xactStats(client: pg.ClientBase): Promise<Stats> {
  const { rows } = await client.query<{ relname: string; ins: string; upd: string; del: string }>(
    `SELECT relname, n_tup_ins::text AS ins, n_tup_upd::text AS upd, n_tup_del::text AS del
       FROM pg_stat_xact_user_tables WHERE schemaname = 'core'
        AND relname IN ('runs', 'queue', 'idempotency_records', 'work_attempts')`,
  );
  const out: Stats = {};
  for (const name of ['runs', 'queue', 'idempotency_records', 'work_attempts'])
    out[name] = { ins: 0, upd: 0, del: 0 };
  for (const r of rows) out[r.relname] = { ins: +r.ins, upd: +r.upd, del: +r.del };
  return out;
}

// Pending per-backend counters survive until they are flushed, so measure inside one transaction.
async function writesOf<T>(
  client: pg.ClientBase,
  work: () => Promise<T>,
): Promise<{ value: T; stats: Stats }> {
  const before = await xactStats(client);
  const value = await work();
  const after = await xactStats(client);
  const stats: Stats = {};
  for (const [name, a] of Object.entries(after)) {
    const b = before[name]!;
    stats[name] = { ins: a.ins - b.ins, upd: a.upd - b.upd, del: a.del - b.del };
  }
  return { value, stats };
}

async function waitingOnAdvisory(admin: pg.Pool, pid: number): Promise<boolean> {
  for (let i = 0; i < 100; i += 1) {
    const { rows } = await admin.query<{ w: string | null }>(
      'SELECT wait_event AS w FROM pg_stat_activity WHERE pid = $1',
      [pid],
    );
    if (rows[0]?.w === 'advisory') return true;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return false;
}

describe('claim and run-admission hot path on PostgreSQL 17', () => {
  it('admits runs in parallel, keeps module exclusion, and claims, completes and replays with single writes', async () => {
    const env = {
      ...process.env,
      AGENTDB_DEPLOYMENT_MODE: 'test',
      ...testFixtureNames('claim-hot-path', 'fixed'),
      AGENTDB_PG_HOST: '127.0.0.1',
      POSTGRES_HOST_PORT: String(port),
      [ROLE_CANARY_ENV]: password,
      AGENTDB_PASSWORD_agentdb_api: password,
      AGENTDB_PASSWORD_agentdb_queue_api: password,
      AGENTDB_PASSWORD_agentdb_coordinator: password,
      AGENTDB_PASSWORD_agentdb_queue_coordinator: password,
    };
    await composeReset({ paths, env }).catch(() => undefined);
    const connection = { host: '127.0.0.1', port, database: 'agentdb', password };
    const admin = new pg.Pool({ ...connection, user: 'agentdb_migrator', max: 8 });
    const api = new pg.Pool({
      ...connection,
      user: 'agentdb_api',
      max: 8,
      options: '-c search_path=core,pg_catalog',
    });
    admin.on('error', () => undefined);
    api.on('error', () => undefined);
    try {
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
      for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
      await runCoreMigrations(repoRoot, { ...connection, user: 'agentdb_migrator' });

      const ids = Object.fromEntries(
        [
          'tenant',
          'member',
          'agent',
          'workerPrincipal',
          'publisher',
          'defA',
          'defB',
          'verA',
          'verB',
          'instA',
          'instB',
          'pool',
          'worker',
        ].map((k) => [k, randomUUID()]),
      ) as Record<string, string>;
      const seed = await admin.connect();
      try {
        const q = (sql: string, p: unknown[] = []) => seed.query(sql, p);
        await q('BEGIN');
        await q("SELECT set_config('agentdb.scope', 'platform', true)");
        await q(
          `INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ($1, 'hot', 'Hot')`,
          [ids.tenant],
        );
        await q(
          `INSERT INTO core.principals (principal_id, kind, display_name)
           VALUES ($1, 'user', 'M'), ($2, 'service', 'A'), ($3, 'service', 'W')`,
          [ids.member, ids.agent, ids.workerPrincipal],
        );
        await q(
          `INSERT INTO core.memberships (tenant_id, principal_id, role_name) VALUES ($1, $2, 'member')`,
          [ids.tenant, ids.member],
        );
        await q(
          `INSERT INTO core.publishers (tenant_id, publisher_id, slug, display_name) VALUES ($1, $2, 'pub', 'Pub')`,
          [ids.tenant, ids.publisher],
        );
        for (const [def, ver, inst, slug] of [
          [ids.defA, ids.verA, ids.instA, 'def-a'],
          [ids.defB, ids.verB, ids.instB, 'def-b'],
        ] as const) {
          await q(
            `INSERT INTO core.agent_definitions (tenant_id, definition_id, publisher_id, slug, display_name)
             VALUES ($1, $2, $3, $4, $4)`,
            [ids.tenant, def, ids.publisher, slug],
          );
          await q(
            `INSERT INTO core.agent_versions (tenant_id, version_id, definition_id, semantic_version)
             VALUES ($1, $2, $3, '1.0.0')`,
            [ids.tenant, ver, def],
          );
          await q(
            `INSERT INTO core.agent_installations (tenant_id, installation_id, definition_id, version_id, principal_id)
             VALUES ($1, $2, $3, $4, $5)`,
            [ids.tenant, inst, def, ver, ids.agent],
          );
        }
        await q(
          `INSERT INTO core.deployment_pools (tenant_id, pool_id, slug, display_name) VALUES ($1, $2, 'pool', 'Pool')`,
          [ids.tenant, ids.pool],
        );
        for (const [def, inst] of [
          [ids.defA, ids.instA],
          [ids.defB, ids.instB],
        ] as const)
          await q(
            `INSERT INTO core.agent_deployments (tenant_id, definition_id, installation_id, pool_id)
             VALUES ($1, $2, $3, $4)`,
            [ids.tenant, def, inst, ids.pool],
          );
        await q(
          `INSERT INTO core.pool_workers (tenant_id, worker_id, pool_id, principal_id, worker_name, token_sha256)
           VALUES ($1, $2, $3, $4, 'w', $5)`,
          [
            ids.tenant,
            ids.worker,
            ids.pool,
            ids.workerPrincipal,
            createHash('sha256').update('w').digest(),
          ],
        );
        await q('COMMIT');
      } finally {
        seed.release();
      }

      // Reads of RLS-protected core tables run with the platform scope.
      const platform = async <R extends pg.QueryResultRow>(sql: string, params: unknown[]) => {
        const client = await admin.connect();
        try {
          await client.query('BEGIN');
          await client.query("SELECT set_config('agentdb.scope', 'platform', true)");
          const result = await client.query<R>(sql, params);
          await client.query('COMMIT');
          return result;
        } finally {
          client.release();
        }
      };
      // A run insert as the platform, held open in its own transaction.
      const openRunInsert = async (): Promise<{ client: pg.PoolClient; pid: number }> => {
        const client = await admin.connect();
        const pid = (await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!
          .pid;
        await client.query('BEGIN');
        await client.query("SELECT set_config('agentdb.scope', 'platform', true)");
        return { client, pid };
      };
      const insertRun = (client: pg.PoolClient) =>
        client.query(
          `INSERT INTO core.runs (tenant_id, run_id, installation_id, definition_id, version_id, lifecycle)
           VALUES ($1, gen_random_uuid(), $2, $3, $4, 'queued')`,
          [ids.tenant, ids.instA, ids.defA, ids.verA],
        );

      // a. Two concurrent run admissions of one tenant do not wait for each other.
      const first = await openRunInsert();
      const second = await openRunInsert();
      await insertRun(first.client);
      await insertRun(second.client);
      const { rows: held } = await admin.query<{ mode: string; n: string }>(
        `SELECT mode, count(*)::text AS n FROM pg_locks WHERE locktype = 'advisory'
           AND pid = ANY ($1) AND granted GROUP BY mode`,
        [[first.pid, second.pid]],
      );
      expect(held).toEqual([{ mode: 'ShareLock', n: '2' }]);

      // b. Module control's exclusive lock waits for the admitted runs ...
      const control = await openRunInsert();
      const controlLock = control.client.query(MODULE_LOCK, [ids.tenant]);
      expect(await waitingOnAdvisory(admin, control.pid)).toBe(true);
      await first.client.query('COMMIT');
      await second.client.query('COMMIT');
      first.client.release();
      second.client.release();
      await controlLock;
      // ... and, once held, keeps every new run admission out until it ends.
      const blocked = await openRunInsert();
      const blockedInsert = insertRun(blocked.client);
      expect(await waitingOnAdvisory(admin, blocked.pid)).toBe(true);
      await control.client.query('COMMIT');
      control.client.release();
      await blockedInsert;
      await blocked.client.query('ROLLBACK');
      blocked.client.release();

      // c. Query admission inserts the run and the queue row once, with their final values,
      // and writes one completed idempotency record; the same key replays it.
      const member: TransactionContextIdentity = {
        scope: 'tenant',
        tenantId: ids.tenant,
        principalId: ids.member,
        requestId: randomUUID(),
        correlationId: randomUUID(),
      };
      const runId = randomUUID();
      const itemId = randomUUID();
      const inputArtifact = randomUUID();
      const acceptHash = createHash('sha256').update('accept').digest();
      const accept = (key: string, hash: Buffer, run = runId, item = itemId) =>
        withQueueTransaction(api, member, async ({ client }) => {
          const { value, stats } = await writesOf(client, () =>
            client.query<{ r: Record<string, unknown> }>(
              `SELECT core.cmd_accept_query($1, $2, $3, $4, NULL, $5, $6, $7, $8, NULL, NULL, NULL) AS r`,
              [run, item, inputArtifact, randomUUID(), '{"q":1}', ids.instA, key, hash],
            ),
          );
          return { result: value.rows[0]!.r, stats };
        });
      const accepted = await accept('accept-1', acceptHash);
      expect(accepted.result).toMatchObject({ runId, itemId, status: 'queued' });
      expect(accepted.stats['runs']).toEqual({ ins: 1, upd: 0, del: 0 });
      expect(accepted.stats['queue']).toEqual({ ins: 1, upd: 0, del: 0 });
      expect(accepted.stats['idempotency_records']).toEqual({ ins: 1, upd: 0, del: 0 });
      const replayed = await accept('accept-1', acceptHash, randomUUID(), randomUUID());
      expect(replayed.result).toEqual(accepted.result);
      expect(replayed.stats['runs']!.ins).toBe(0);
      await expect(
        accept('accept-1', createHash('sha256').update('other').digest()),
      ).rejects.toThrow(/idempotency_conflict/);
      const { rows: stored } = await platform<{
        input: Record<string, unknown>;
        payload: Record<string, unknown>;
      }>(
        `SELECT r.input, q.payload FROM core.runs r JOIN core.queue q USING (tenant_id, run_id)
          WHERE r.tenant_id = $1 AND r.run_id = $2`,
        [ids.tenant, runId],
      );
      expect(stored[0]!.input).toMatchObject({
        artifactId: inputArtifact,
        mediaType: 'application/json',
      });
      expect(stored[0]!.payload).toMatchObject({
        input: { artifactId: inputArtifact, delivery: { inlineUtf8: '{"q":1}' } },
        release: { claimPayloadVersion: 2 },
      });
      expect(stored[0]!.payload['context']).toMatchObject({ manifest: { itemCount: 0 } });

      // Ready work without runs: B outranks A by priority; within A the older row is first.
      const seedQueue = await admin.connect();
      const workA1 = randomUUID();
      const workA2 = randomUUID();
      const workB = randomUUID();
      try {
        await seedQueue.query('BEGIN');
        await seedQueue.query("SELECT set_config('agentdb.scope', 'platform', true)");
        await seedQueue.query(
          `INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, priority, available_at)
           VALUES ($1, $2, $3, $4, 'work', 100, clock_timestamp() - interval '2 minutes'),
                  ($1, $5, $3, $4, 'work', 100, clock_timestamp() - interval '1 minute'),
                  ($1, $6, $7, $8, 'work', 200, clock_timestamp())`,
          [ids.tenant, workA1, ids.defA, ids.instA, workA2, workB, ids.defB, ids.instB],
        );
        await seedQueue.query('COMMIT');
      } finally {
        seedQueue.release();
      }

      const worker: TransactionContextIdentity = {
        scope: 'worker',
        tenantId: ids.tenant,
        principalId: ids.workerPrincipal,
        workerId: ids.worker,
        workerPoolId: ids.pool,
        requestId: randomUUID(),
        correlationId: randomUUID(),
      };
      const claimHash = createHash('sha256').update('claim').digest();
      const claimSql = (key: string, hash = claimHash, dispatch: string | null = null) =>
        withQueueTransaction(api, worker, async ({ client }) => {
          const { value, stats } = await writesOf(client, () =>
            client.query<{ r: Record<string, unknown> | null }>(
              'SELECT core.cmd_claim_work($1, $2, $3, $4) AS r',
              [randomUUID(), dispatch, key, hash],
            ),
          );
          return { claim: value.rows[0]!.r, stats };
        });

      // Priority across two definitions of one pool, then FIFO; a claim that creates its run
      // inserts it running, updates the queue row once and records its key once.
      const c1 = await claimSql('claim-1');
      expect(c1.claim).toMatchObject({ workItemId: workB, kind: 'work', parentShape: 'run' });
      expect(c1.stats['runs']).toEqual({ ins: 1, upd: 0, del: 0 });
      expect(c1.stats['queue']).toEqual({ ins: 0, upd: 1, del: 0 });
      expect(c1.stats['work_attempts']).toEqual({ ins: 1, upd: 0, del: 0 });
      expect(c1.stats['idempotency_records']).toEqual({ ins: 1, upd: 0, del: 0 });
      const { rows: claimedRow } = await platform<{ state: string; run: string; life: string }>(
        `SELECT q.state, q.run_id::text AS run, r.lifecycle AS life
           FROM core.queue q JOIN core.runs r USING (tenant_id, run_id)
          WHERE q.tenant_id = $1 AND q.item_id = $2`,
        [ids.tenant, workB],
      );
      expect(claimedRow[0]).toEqual({ state: 'claimed', run: c1.claim!['runId'], life: 'running' });
      // The same key replays the stored claim without a token; another request conflicts.
      const again = await claimSql('claim-1');
      expect(again.claim).toEqual(
        Object.fromEntries(Object.entries(c1.claim!).filter(([k]) => k !== 'token')),
      );
      expect(again.stats['idempotency_records']).toEqual({ ins: 0, upd: 0, del: 0 });
      await expect(claimSql('claim-1', createHash('sha256').update('x').digest())).rejects.toThrow(
        /idempotency_conflict/,
      );
      await expect(claimSql(' ')).rejects.toThrow(/validation_failed/);

      // The exact-item branch claims the named row only.
      const c2 = await claimSql('claim-2', claimHash, workA2);
      expect(c2.claim).toMatchObject({ workItemId: workA2 });
      // The accepted query's row (its run exists) and A1 remain; A's older row comes first.
      const c3 = await claimQueueWork(api, worker, ids.pool, 'claim-3');
      const c3Item = (c3 as Record<string, unknown>)['workItemId'];
      expect([workA1, itemId]).toContain(c3Item);
      const c4 = (await claimQueueWork(api, worker, ids.pool, 'claim-4')) as Record<
        string,
        unknown
      >;
      expect([workA1, itemId].filter((x) => x !== c3Item)).toEqual([c4['workItemId']]);
      // The accepted run already existed: the claim updates it to running instead.
      const queryClaim = [c3, c4].find(
        (c) => (c as Record<string, unknown>)['workItemId'] === itemId,
      ) as Record<string, unknown>;
      expect(queryClaim['runId']).toBe(runId);
      expect(queryClaim['input']).toMatchObject({ artifactId: inputArtifact });
      // A retried claim after commit replays through queue_replay_claim with a fresh token.
      const retried = (await claimQueueWork(api, worker, ids.pool, 'claim-4')) as Record<
        string,
        unknown
      >;
      expect(retried['attemptId']).toBe(c4['attemptId']);
      expect(retried['token']).not.toBe(c4['token']);

      // An empty poll writes nothing: no transaction id, no idempotency record.
      const empty = await withQueueTransaction(api, worker, async ({ client }) => {
        const { value, stats } = await writesOf(client, () =>
          client.query<{ r: unknown }>('SELECT core.cmd_claim_work($1, NULL, $2, $3) AS r', [
            randomUUID(),
            'claim-empty',
            claimHash,
          ]),
        );
        const xid = await client.query<{ x: string | null }>(
          'SELECT txid_current_if_assigned()::text AS x',
        );
        return { claim: value.rows[0]!.r, xid: xid.rows[0]!.x, stats };
      });
      expect(empty.claim).toBeNull();
      expect(empty.xid).toBeNull();
      expect(empty.stats['idempotency_records']).toEqual({ ins: 0, upd: 0, del: 0 });

      // Completion: fenced by generation, one idempotency insert, replay by key.
      const attempt = c1.claim!;
      const attemptIdentity = {
        ...worker,
        attemptId: attempt['attemptId'] as string,
        attemptToken: attempt['token'] as string,
      };
      const completeHash = createHash('sha256').update('complete').digest();
      const complete = (
        identity: TransactionContextIdentity,
        generation: number,
        key: string,
        hash = completeHash,
      ) =>
        withQueueTransaction(api, identity, async ({ client }) =>
          writesOf(client, () =>
            client.query<{ r: Record<string, unknown> }>(
              'SELECT core.cmd_complete_attempt($1, $2, $3, $4, $5) AS r',
              [attempt['attemptId'], generation, 'a'.repeat(64), key, hash],
            ),
          ),
        );
      const generation = attempt['generation'] as number;
      await expect(complete(attemptIdentity, generation + 1, 'complete-stale')).rejects.toThrow(
        /stale_attempt/,
      );
      const completed = await complete(attemptIdentity, generation, 'complete-1');
      expect(completed.value.rows[0]!.r).toEqual({
        attemptId: attempt['attemptId'],
        generation,
        lifecycle: 'completed',
        runId: attempt['runId'],
      });
      expect(completed.stats['idempotency_records']).toEqual({ ins: 1, upd: 0, del: 0 });
      expect(completed.stats['queue']).toEqual({ ins: 0, upd: 1, del: 0 });
      // After commit the key answers from its receipt; another request under it conflicts.
      const completedAgain = await complete(worker, generation, 'complete-1');
      expect(completedAgain.value.rows[0]!.r).toEqual(completed.value.rows[0]!.r);
      await expect(
        complete(worker, generation, 'complete-1', createHash('sha256').update('y').digest()),
      ).rejects.toThrow(/idempotency_conflict/);
      // The attempt is fenced: the same token can no longer settle it under a new key.
      await expect(complete(attemptIdentity, generation, 'complete-2')).rejects.toBeTruthy();
      const { rows: records } = await platform<{ status: string; n: string }>(
        `SELECT status, count(*)::text AS n FROM core.idempotency_records
          WHERE tenant_id = $1 GROUP BY status`,
        [ids.tenant],
      );
      expect(records.map((r) => r.status)).toEqual(['completed']);

      // Batch claim: one transaction, the same priority and FIFO order, one idempotency record.
      const batchB = randomUUID();
      const batchA1 = randomUUID();
      const batchA2 = randomUUID();
      await platform(
        `INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, priority, available_at)
         VALUES ($1, $2, $3, $4, 'work', 300, clock_timestamp() - interval '1 minute'),
                ($1, $5, $6, $7, 'work', 300, clock_timestamp() - interval '2 minutes'),
                ($1, $8, $6, $7, 'work', 100, clock_timestamp() - interval '3 minutes')`,
        [ids.tenant, batchB, ids.defB, ids.instB, batchA1, ids.defA, ids.instA, batchA2],
      );
      const batchHash = createHash('sha256').update('batch').digest();
      const batch = (limit: number, key: string, hash = batchHash) =>
        withQueueTransaction(api, worker, async ({ client }) => {
          const { value, stats } = await writesOf(client, () =>
            client.query<{ r: Record<string, unknown> }>(
              'SELECT core.cmd_claim_work_batch($1, $2, $3) AS r',
              [limit, key, hash],
            ),
          );
          const xid = await client.query<{ x: string | null }>(
            'SELECT txid_current_if_assigned()::text AS x',
          );
          return { result: value.rows[0]!.r, stats, xid: xid.rows[0]!.x };
        });
      const b1 = await batch(2, 'batch-1');
      const b1Claims = b1.result['claims'] as Record<string, unknown>[];
      expect(b1Claims.map((c) => c['workItemId'])).toEqual([batchA1, batchB]);
      expect(b1.result['attemptIds']).toEqual(b1Claims.map((c) => c['attemptId']));
      for (const c of b1Claims) {
        expect(c).toMatchObject({ contractVersion: 'agentdb.claim-resource.v2', kind: 'work' });
        expect(typeof c['token']).toBe('string');
      }
      expect(b1.stats['idempotency_records']).toEqual({ ins: 1, upd: 0, del: 0 });
      expect(b1.stats['work_attempts']).toEqual({ ins: 2, upd: 0, del: 0 });
      // Replay returns the same list of attempts, without tokens, and claims nothing more.
      const b1Again = await batch(2, 'batch-1');
      expect(b1Again.result['attemptIds']).toEqual(b1.result['attemptIds']);
      expect(b1Again.result['claims']).toEqual(
        b1Claims.map((c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'token'))),
      );
      expect(b1Again.stats['work_attempts']).toEqual({ ins: 0, upd: 0, del: 0 });
      await expect(batch(2, 'batch-1', createHash('sha256').update('z').digest())).rejects.toThrow(
        /idempotency_conflict/,
      );
      await expect(batch(3, 'batch-1')).resolves.toBeTruthy(); // same hash: replay, limit ignored
      // A batch of 1 claims the next row only.
      const b2 = await batch(1, 'batch-2');
      expect(
        (b2.result['claims'] as Record<string, unknown>[]).map((c) => c['workItemId']),
      ).toEqual([batchA2]);
      expect(b2.result['attemptIds']).toHaveLength(1);
      // An empty batch answers an empty list and writes nothing.
      const b3 = await batch(5, 'batch-3');
      expect(b3.result).toMatchObject({ claims: [], attemptIds: [] });
      expect(b3.xid).toBeNull();
      expect(b3.stats['idempotency_records']).toEqual({ ins: 0, upd: 0, del: 0 });

      // A row whose definition is not its installation's matches no deployment of the pool:
      // it heads the ready set, yet no claim takes it (it is locked, then passed over).
      const mismatched = randomUUID();
      await platform(
        `INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, priority)
         VALUES ($1, $2, $3, $4, 'work', 999)`,
        [ids.tenant, mismatched, ids.defB, ids.instA],
      );
      const passedOver = await batch(5, 'batch-mismatch');
      expect(passedOver.result).toMatchObject({ claims: [], attemptIds: [] });
      expect((await claimSql('claim-mismatch')).claim).toBeNull();
      const { rows: stillReady } = await platform<{ state: string }>(
        'SELECT state FROM core.queue WHERE tenant_id = $1 AND item_id = $2',
        [ids.tenant, mismatched],
      );
      expect(stillReady[0]!.state).toBe('ready');
      for (const limit of [0, 65])
        await expect(batch(limit, `batch-bad-${limit}`)).rejects.toThrow(/validation_failed/);
      // Batch attempts settle like single ones.
      const settled = await withQueueTransaction(
        api,
        {
          ...worker,
          attemptId: b1Claims[0]!['attemptId'] as string,
          attemptToken: b1Claims[0]!['token'] as string,
        },
        async ({ client }) =>
          (
            await client.query<{ r: Record<string, unknown> }>(
              'SELECT core.cmd_complete_attempt($1, $2, $3, $4, $5) AS r',
              [
                b1Claims[0]!['attemptId'],
                b1Claims[0]!['generation'],
                'b'.repeat(64),
                'batch-done',
                completeHash,
              ],
            )
          ).rows[0]!.r,
      );
      expect(settled).toMatchObject({ lifecycle: 'completed' });

      // With a real backlog, the claim's pick reads the head of queue_ready_head_idx under the
      // planner's own choice: no sequential scan and no sort of the ready set.
      const plan = await (async () => {
        const client = await admin.connect();
        try {
          await client.query('BEGIN');
          await client.query("SELECT set_config('agentdb.scope', 'platform', true)");
          await client.query(
            `INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, priority, available_at)
             SELECT $1, gen_random_uuid(), $2, $3, 'work', (g % 3) * 100, clock_timestamp() - g * interval '1 second'
               FROM generate_series(1, 5000) g`,
            [ids.tenant, ids.defA, ids.instA],
          );
          await client.query('ANALYZE core.queue');
          const { rows } = await client.query<{ 'QUERY PLAN': unknown }>(
            `EXPLAIN (FORMAT JSON) SELECT q.* FROM core.queue q
              WHERE q.tenant_id = $1 AND q.state = 'ready' AND q.available_at <= clock_timestamp()
                AND q.installation_id = ANY ($2::uuid[]) AND q.definition_id = ANY ($3::uuid[])
              ORDER BY q.priority DESC, q.available_at ASC LIMIT 1 FOR UPDATE OF q SKIP LOCKED`,
            [ids.tenant, [ids.instA, ids.instB], [ids.defA, ids.defB]],
          );
          // 5,000 finished attempts: the generic plan of live_worker_attempt's lookup is the
          // unique one-row lookup, not a scan of work_attempts.
          await client.query(
            `INSERT INTO core.work_attempts (tenant_id, attempt_id, work_item_id, run_id, worker_id,
                 generation, attempt_token_sha256, lifecycle, lease_expires_at)
             SELECT $1, gen_random_uuid(), q.item_id, $2, $3, 1, sha256(convert_to(q.item_id::text, 'UTF8')),
                    'completed', clock_timestamp()
               FROM core.queue q WHERE q.tenant_id = $1 AND q.state = 'ready' AND q.run_id IS NULL
                AND q.attempt_count = 0 LIMIT 5000`,
            [ids.tenant, runId, ids.worker],
          );
          await client.query('ANALYZE core.work_attempts');
          await client.query("SET LOCAL plan_cache_mode = 'force_generic_plan'");
          await client.query(
            `PREPARE live_attempt(uuid, uuid) AS SELECT wa.* FROM core.work_attempts wa
              WHERE wa.tenant_id = $1 AND wa.attempt_id = $2 FOR UPDATE`,
          );
          const attemptPlan = await client.query<{ 'QUERY PLAN': unknown }>(
            `EXPLAIN (FORMAT JSON) EXECUTE live_attempt('${ids.tenant}', '${randomUUID()}')`,
          );
          await client.query('DEALLOCATE live_attempt');
          await client.query('ROLLBACK');
          return {
            pick: JSON.stringify(rows[0]!['QUERY PLAN']),
            attempt: JSON.stringify(attemptPlan.rows[0]!['QUERY PLAN']),
          };
        } finally {
          client.release();
        }
      })();
      // A one-row unique lookup: the primary key or the unique attempt_id index.
      expect(plan.attempt).toMatch(
        /"Node Type":"Index Scan".*"Index Name":"work_attempts_(pkey|attempt_uidx)"/,
      );
      expect(plan.attempt).not.toContain('"Node Type":"Seq Scan"');
      expect(plan.pick).toContain('queue_ready_head_idx');
      expect(plan.pick).not.toContain('"Node Type":"Sort"');
      expect(plan.pick).not.toContain('"Node Type":"Seq Scan"');

      // The new indexes exist.
      const { rows: indexes } = await admin.query<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE schemaname = 'core'
           AND indexname IN ('queue_ready_head_idx', 'executions_attempt_idx', 'work_attempts_attempt_uidx')
          ORDER BY indexname`,
      );
      expect(indexes.map((r) => r.indexname)).toEqual([
        'executions_attempt_idx',
        'queue_ready_head_idx',
        'work_attempts_attempt_uidx',
      ]);
      const { rows: fns } = await admin.query<{ proname: string; lang: string }>(
        `SELECT p.proname, l.lanname AS lang FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
          WHERE p.pronamespace = 'core'::regnamespace
            AND p.proname IN ('worker_module_grants', 'worker_installation_ready') ORDER BY 1`,
      );
      expect(fns).toEqual([
        { proname: 'worker_installation_ready', lang: 'plpgsql' },
        { proname: 'worker_module_grants', lang: 'plpgsql' },
      ]);
      for (const fn of ['replay_idempotency', 'record_idempotency', 'claim_ready_work']) {
        const { rows } = await admin.query<{ api: boolean; pub: boolean }>(
          `SELECT has_function_privilege('agentdb_api', p.oid, 'EXECUTE') AS api,
                  has_function_privilege('public', p.oid, 'EXECUTE') AS pub
             FROM pg_proc p WHERE p.pronamespace = 'core'::regnamespace AND p.proname = $1`,
          [fn],
        );
        expect(rows[0], fn).toEqual({ api: false, pub: false });
      }
      const { rows: batchAcl } = await admin.query<{ api: boolean; pub: boolean }>(
        `SELECT has_function_privilege('agentdb_api', 'core.cmd_claim_work_batch(integer, text, bytea)', 'EXECUTE')
                  AND NOT has_function_privilege('agentdb_api', 'core.live_worker_attempt(uuid, integer)', 'EXECUTE') AS api,
                has_function_privilege('public', 'core.cmd_claim_work_batch(integer, text, bytea)', 'EXECUTE') AS pub`,
      );
      expect(batchAcl[0]).toEqual({ api: true, pub: false });

      // live_worker_attempt (through cmd_heartbeat_attempt; agentdb_api cannot call it directly)
      // still refuses every mismatch with the same stale_attempt, and passes only when all checks
      // hold. The attempt GUC is set directly, so the SQL checks run without the TypeScript
      // credential check in front of them.
      const live = c2.claim!;
      const liveAttempt = (gucs: [string, string][], attempt: unknown, generation: unknown) =>
        withQueueTransaction(api, worker, async ({ client }) => {
          for (const [name, value] of gucs)
            await client.query('SELECT set_config($1, $2, true)', [name, value]);
          return (
            await client.query<{ id: string }>(
              "SELECT core.cmd_heartbeat_attempt($1, $2)->>'attemptId' AS id",
              [attempt, generation],
            )
          ).rows[0]!.id;
        });
      const attemptGuc: [string, string] = ['agentdb.attempt_id', live['attemptId'] as string];
      await expect(liveAttempt([attemptGuc], live['attemptId'], live['generation'])).resolves.toBe(
        live['attemptId'],
      );
      for (const [gucs, attempt, generation] of [
        [[], live['attemptId'], live['generation']], // no attempt GUC
        [[attemptGuc], live['attemptId'], (live['generation'] as number) + 1], // stale generation
        [[attemptGuc], c1.claim!['attemptId'], c1.claim!['generation']], // another attempt than the GUC
        [
          [['agentdb.attempt_id', c1.claim!['attemptId'] as string]],
          c1.claim!['attemptId'],
          c1.claim!['generation'],
        ], // finished
        [[attemptGuc, ['agentdb.worker_id', randomUUID()]], live['attemptId'], live['generation']], // wrong worker
      ] as [[string, string][], unknown, unknown][])
        await expect(liveAttempt(gucs, attempt, generation)).rejects.toThrow(/stale_attempt/);
      // An expired lease and a revoked pool membership are refused the same way.
      await platform(
        `UPDATE core.work_attempts SET lease_expires_at = clock_timestamp() - interval '1 second'
          WHERE tenant_id = $1 AND attempt_id = $2`,
        [ids.tenant, live['attemptId']],
      );
      await expect(
        liveAttempt([attemptGuc], live['attemptId'], live['generation']),
      ).rejects.toThrow(/stale_attempt/);
      await platform(
        `UPDATE core.work_attempts SET lease_expires_at = clock_timestamp() + interval '5 minutes'
          WHERE tenant_id = $1 AND attempt_id = $2`,
        [ids.tenant, live['attemptId']],
      );
      await expect(liveAttempt([attemptGuc], live['attemptId'], live['generation'])).resolves.toBe(
        live['attemptId'],
      );
      await platform(
        'UPDATE core.pool_workers SET revoked_at = clock_timestamp() WHERE tenant_id = $1 AND worker_id = $2',
        [ids.tenant, ids.worker],
      );
      await expect(
        liveAttempt([attemptGuc], live['attemptId'], live['generation']),
      ).rejects.toThrow(/stale_attempt|permission_denied|authentication_required/);
    } finally {
      await api.end().catch(() => undefined);
      await admin.end().catch(() => undefined);
      await composeReset({ paths, env }).catch(() => undefined);
    }
  }, 240_000);
});
