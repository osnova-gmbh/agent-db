// Live durability chaos proofs on PostgreSQL 17: a real API, coordinator sweep and
// pool-worker HTTP surface over the migrated v2 corpus. Nothing here mocks PostgreSQL or
// the queue. Connections are severed for real, with pg_terminate_backend and with a local
// TCP proxy cut between a pool and PostgreSQL.
import { randomUUID } from 'node:crypto';
import net from 'node:net';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import {
  createApiQueueDelivery,
  createCommandPort,
  createPrincipalMembershipDirectory,
  withQueueTransaction,
  type TransactionContextIdentity,
} from '../../packages/database/src/index.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

type Body = Record<string, unknown>;
type Response = { status: number; body: Body };
type Claim = ReturnType<typeof parseClaimResource> & { subject: string };

const RESULT_SHA = 'a'.repeat(64);
const COMMIT_QUERY = Buffer.from('COMMIT\0', 'utf8');
// Enough concurrent admissions that terminations land on backends that are starting up,
// mid-statement and around release.
const BURST = 48;

async function waitUntil(
  predicate: () => boolean | Promise<boolean>,
  timeoutMs = 10_000,
  stepMs = 50,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, stepMs));
  }
  throw new Error(`condition not met within ${timeoutMs}ms`);
}

/**
 * A loopback TCP proxy between a pool and PostgreSQL. cutAll() severs every relayed
 * connection mid-flight; loseNextCommitAck() relays the next COMMIT to PostgreSQL, withholds
 * its acknowledgement and then severs the connection, so the server commits while the client
 * only sees a lost connection.
 */
class ChaosProxy {
  port = 0;
  private readonly server = net.createServer((client) => this.accept(client));
  private readonly pairs = new Set<{ client: net.Socket; upstream: net.Socket }>();
  private commitAckLoss = false;

  constructor(private readonly target: { host: string; port: number }) {}

  async start(): Promise<void> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', () => resolve()));
    this.port = (this.server.address() as net.AddressInfo).port;
  }

  connections(): number {
    return this.pairs.size;
  }

  cutAll(): number {
    const count = this.pairs.size;
    for (const pair of [...this.pairs]) this.sever(pair);
    return count;
  }

  loseNextCommitAck(): void {
    this.commitAckLoss = true;
  }

  async close(): Promise<void> {
    this.cutAll();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private accept(client: net.Socket): void {
    const upstream = net.connect(this.target.port, this.target.host);
    const pair = { client, upstream };
    this.pairs.add(pair);
    let withhold = false;
    client.on('data', (chunk: Buffer) => {
      upstream.write(chunk);
      if (this.commitAckLoss && chunk.includes(COMMIT_QUERY)) {
        this.commitAckLoss = false;
        withhold = true;
        // PostgreSQL applies the COMMIT; its acknowledgement never reaches the client.
        setTimeout(() => this.sever(pair), 500);
      }
    });
    upstream.on('data', (chunk: Buffer) => {
      if (!withhold) client.write(chunk);
    });
    const close = () => this.sever(pair);
    for (const socket of [client, upstream]) {
      socket.on('error', close);
      socket.on('close', close);
    }
  }

  private sever(pair: { client: net.Socket; upstream: net.Socket }): void {
    this.pairs.delete(pair);
    pair.client.destroy();
    pair.upstream.destroy();
  }
}

describe('agent run durability under live chaos on PostgreSQL 17', () => {
  let stack: QueryWaitStack;
  let ids: Record<string, string>;
  let killer: pg.Client;
  // Process-level failures (for example an unhandled 'error' from a severed checked-out
  // connection) are collected so a scenario that would crash the API fails the proof.
  const processFailures: unknown[] = [];
  const onProcessFailure = (error: unknown) => processFailures.push(error);

  beforeAll(async () => {
    process.on('uncaughtException', onProcessFailure);
    stack = await startQueryWaitStack({
      project: 'durability-chaos-' + randomUUID(),
      port: await freeResourcePort(),
      adminPort: await freeResourcePort(),
    });
    ids = stack.ids;
    // A backend may signal backends of its own role: this agentdb_api session terminates the
    // API pool's connections the way an operator, failover or network fault would.
    killer = new pg.Client({ ...stack.apiConnection });
    killer.on('error', () => undefined);
    await killer.connect();
    const version = await killer.query<{ v: string }>(
      "SELECT current_setting('server_version_num') AS v",
    );
    expect(Math.floor(Number(version.rows[0]!.v) / 10_000)).toBe(17);
  }, 600_000);

  // Failures never bleed across scenarios, and every scenario ends with none.
  beforeEach(() => {
    processFailures.length = 0;
  });
  afterEach(() => {
    expect(processFailures).toEqual([]);
  });

  afterAll(async () => {
    process.off('uncaughtException', onProcessFailure);
    await killer?.end().catch(() => undefined);
    await stack?.stop();
  }, 300_000);

  const admit = async (text: string, key = randomUUID()): Promise<Response> =>
    stack.post(
      '/v1/queries',
      { installationId: ids.installationA, input: { text } },
      stack.ada(key),
    );

  const admitted = async (text: string): Promise<string> => {
    const result = await admit(text);
    expect(result.status, JSON.stringify(result.body)).toBe(202);
    return String(result.body['itemId']);
  };

  const claim = async (itemId: string, subject = 'worker-1', key = randomUUID()) => {
    const claimed = await stack.withOnlyFixtureDispatch(itemId, () =>
      stack.post('/v1/worker/claims', { poolId: ids.pool }, stack.worker(subject, key)),
    );
    expect(claimed.status, JSON.stringify(claimed.body)).toBe(201);
    return { ...parseClaimResource(claimed.body), subject } as Claim;
  };

  const attempt = (work: Claim, verb: string, body: Body, key = randomUUID()) =>
    stack.post(
      `/v1/worker/attempts/${work.attemptId}/${verb}`,
      { generation: work.generation, ...body },
      stack.workerAttempt(work.token, key, work.subject),
    );

  const events = async (type: string, attemptId: string): Promise<number> => {
    const rows = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.events
        WHERE tenant_id = $1 AND event_type = $2 AND payload->>'attemptId' = $3`,
      [ids.tenantA, type, attemptId],
    );
    return Number(rows.rows[0]!['n']);
  };

  const queueRow = async (itemId: string) =>
    (
      await stack.ownerQuery(
        `SELECT state, generation, run_id::text AS run_id FROM core.queue
          WHERE tenant_id = $1 AND item_id = $2::uuid`,
        [ids.tenantA, itemId],
      )
    ).rows[0] as { state: string; generation: number; run_id: string | null };

  const orphanedLeases = async (): Promise<number> => {
    // A claimed row must always have exactly one active attempt of its generation.
    const rows = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.queue q
        WHERE q.tenant_id = $1 AND q.state = 'claimed'
          AND NOT EXISTS (SELECT FROM core.work_attempts a WHERE a.tenant_id = q.tenant_id
            AND a.work_item_id = q.item_id AND a.generation = q.generation AND a.lifecycle = 'active')`,
      [ids.tenantA],
    );
    return Number(rows.rows[0]!['n']);
  };

  const queueCount = async (): Promise<number> =>
    Number(
      (
        await stack.ownerQuery('SELECT count(*)::int AS n FROM core.queue WHERE tenant_id = $1', [
          ids.tenantA,
        ])
      ).rows[0]!['n'],
    );

  const pendingIdempotency = async (keys: readonly string[]): Promise<number> =>
    Number(
      (
        await stack.ownerQuery(
          `SELECT count(*)::int AS n FROM core.idempotency_records
            WHERE idempotency_key = ANY($1::text[]) AND status <> 'completed'`,
          [keys],
        )
      ).rows[0]!['n'],
    );

  /** Terminates every other agentdb_api backend matching the filter; returns how many. */
  const terminateApiBackends = async (filter = 'true'): Promise<number> => {
    const result = await killer.query<{ n: number }>(
      `SELECT count(pg_terminate_backend(pid))::int AS n FROM pg_stat_activity
        WHERE usename = 'agentdb_api' AND pid <> pg_backend_pid() AND ${filter}`,
    );
    return result.rows[0]?.n ?? 0;
  };

  /** Holds a row lock on one tenant row in its own transaction until release(). */
  const holdRowLock = async (sql: string, values: unknown[]) => {
    const holder = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
    holder.on('error', () => undefined);
    await holder.connect();
    await holder.query('BEGIN');
    await holder.query('SET LOCAL ROLE agentdb_owner');
    await holder.query("SELECT set_config('agentdb.scope', 'platform', true)");
    const locked = await holder.query(sql, values);
    expect(locked.rowCount).toBe(1);
    return async () => {
      await holder.query('COMMIT').catch(() => undefined);
      await holder.end().catch(() => undefined);
    };
  };

  const tenantIdentity = (): TransactionContextIdentity => ({
    scope: 'tenant',
    tenantId: ids.tenantA!,
    principalId: ids.ada!,
    requestId: randomUUID(),
    correlationId: randomUUID(),
  });

  it('admits racing duplicates once and replays the same response after an API restart', async () => {
    const key = randomUUID();
    const before = await queueCount();
    const racing = await Promise.all(
      Array.from({ length: 8 }, () => admit('racing duplicate admission', key)),
    );
    for (const result of racing) expect(result.status, JSON.stringify(result.body)).toBe(202);
    const itemIds = new Set(racing.map((result) => String(result.body['itemId'])));
    expect(itemIds.size).toBe(1);
    expect(await queueCount()).toBe(before + 1);

    await stack.restartApi();
    const replay = await admit('racing duplicate admission', key);
    expect(replay.status).toBe(202);
    expect(replay.body).toEqual(racing[0]!.body);
    const conflict = await admit('a different payload under the same key', key);
    expect(conflict.status).toBe(409);
    expect(conflict.body['code']).toBe('idempotency_conflict');
    expect(await queueCount()).toBe(before + 1);
    expect(await pendingIdempotency([key])).toBe(0);
    expect(processFailures).toEqual([]);
  });

  it('creates one attempt for racing claims under one key and fences a different key', async () => {
    const itemId = await admitted('racing claims');
    const key = randomUUID();
    const racing = await stack.withOnlyFixtureDispatch(itemId, () =>
      Promise.all(
        Array.from({ length: 6 }, () =>
          stack.post('/v1/worker/claims', { poolId: ids.pool }, stack.worker('worker-1', key)),
        ),
      ),
    );
    for (const result of racing) expect(result.status, JSON.stringify(result.body)).toBe(201);
    const attempts = new Set(racing.map((result) => String(result.body['attemptId'])));
    expect(attempts.size).toBe(1);
    const rows = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.work_attempts WHERE tenant_id = $1 AND work_item_id = $2::uuid`,
      [ids.tenantA, itemId],
    );
    expect(rows.rows[0]!['n']).toBe(1);
    // Each replay rotates the token; only the newest is live, and it settles the attempt once.
    const newest = await stack.withOnlyFixtureDispatch(itemId, () =>
      stack.post('/v1/worker/claims', { poolId: ids.pool }, stack.worker('worker-1', key)),
    );
    expect(newest.status).toBe(201);
    const work = { ...parseClaimResource(newest.body), subject: 'worker-1' } as Claim;
    const stale = { ...work, token: String(racing[0]!.body['token']) };
    expect((await attempt(stale, 'heartbeat', {})).status).toBe(401);
    expect((await attempt(work, 'complete', { resultSha256: RESULT_SHA })).status).toBe(200);
    expect(await events('attempt.completed', work.attemptId)).toBe(1);
    expect(await orphanedLeases()).toBe(0);
  });

  it('fences a stalled worker after lease expiry and lets the successor finish alone', async () => {
    const itemId = await admitted('lease takeover');
    const zombie = await claim(itemId, 'worker-1');
    const started = await attempt(zombie, 'executions', {});
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    expect((await attempt(zombie, 'heartbeat', {})).status).toBe(200);

    await stack.expireFixtureAttempt(zombie.attemptId);
    expect(await queueRow(itemId)).toMatchObject({
      state: 'ready',
      generation: zombie.generation + 1,
    });
    const successor = await claim(itemId, 'worker-2');
    expect(successor.attemptId).not.toBe(zombie.attemptId);
    expect(successor.generation).toBe(zombie.generation + 1);
    expect(successor.runId).toBe(zombie.runId);

    // The zombie wakes: every write with its fenced credential is refused.
    const completeKey = randomUUID();
    for (const [verb, body, key] of [
      ['heartbeat', {}, randomUUID()],
      ['complete', { resultSha256: RESULT_SHA }, completeKey],
      ['fail', { retryable: true }, randomUUID()],
      ['executions', {}, randomUUID()],
    ] as const) {
      const refused = await attempt(zombie, verb, body, key);
      expect([401, 409], `${verb}: ${JSON.stringify(refused.body)}`).toContain(refused.status);
    }
    // Its old token on the successor's attempt, and its old generation, are refused too.
    expect((await attempt({ ...successor, token: zombie.token }, 'heartbeat', {})).status).toBe(
      401,
    );
    expect(
      (await attempt({ ...successor, generation: zombie.generation }, 'heartbeat', {})).status,
    ).toBeGreaterThanOrEqual(400);

    expect((await attempt(successor, 'heartbeat', {})).status).toBe(200);
    const done = await attempt(successor, 'complete', { resultSha256: RESULT_SHA });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    // A zombie replay after the successor finished still cannot claim the result.
    expect([401, 409]).toContain(
      (await attempt(zombie, 'complete', { resultSha256: RESULT_SHA }, completeKey)).status,
    );
    expect(await events('attempt.completed', zombie.attemptId)).toBe(0);
    expect(await events('attempt.completed', successor.attemptId)).toBe(1);
    const attempts = await stack.ownerQuery(
      `SELECT attempt_id::text AS id, lifecycle FROM core.work_attempts
        WHERE tenant_id = $1 AND work_item_id = $2::uuid ORDER BY generation`,
      [ids.tenantA, itemId],
    );
    expect(attempts.rows).toEqual([
      { id: zombie.attemptId, lifecycle: 'expired' },
      { id: successor.attemptId, lifecycle: 'completed' },
    ]);
    expect(await queueRow(itemId)).toMatchObject({ state: 'done' });
    const run = await stack.ownerQuery('SELECT lifecycle FROM core.runs WHERE run_id = $1::uuid', [
      successor.runId,
    ]);
    expect(run.rows[0]!['lifecycle']).toBe('succeeded');
    expect(await orphanedLeases()).toBe(0);
  });

  it('never orphans a claimed row whose queue lock is busy during the lease sweep', async () => {
    const itemId = await admitted('busy lease sweep');
    const work = await claim(itemId);
    // A foreign-key insert or any other transaction can hold a row lock on the queue row.
    const release = await holdRowLock(
      'SELECT item_id FROM core.queue WHERE tenant_id = $1 AND item_id = $2::uuid FOR KEY SHARE',
      [ids.tenantA, itemId],
    );
    try {
      await stack.ownerQuery(
        `UPDATE core.work_attempts SET lease_expires_at = clock_timestamp() - interval '1 second'
          WHERE attempt_id = $1::uuid`,
        [work.attemptId],
      );
      const busy = await stack.coordinatorQuery('SELECT core.sweep_expired_leases(1000) AS n');
      expect(busy.rows[0]!['n']).toBe(0);
      // Not swept, yet fenced: the lapsed lease admits no write from the stalled worker.
      expect(await queueRow(itemId)).toMatchObject({
        state: 'claimed',
        generation: work.generation,
      });
      expect(await orphanedLeases()).toBe(0);
      expect((await attempt(work, 'heartbeat', {})).status).toBe(401);
    } finally {
      await release();
    }
    const swept = await stack.coordinatorQuery('SELECT core.sweep_expired_leases(1000) AS n');
    expect(swept.rows[0]!['n']).toBe(1);
    expect(await queueRow(itemId)).toMatchObject({
      state: 'ready',
      generation: work.generation + 1,
    });
    const retry = await claim(itemId);
    expect(retry.generation).toBe(work.generation + 1);
    expect((await attempt(retry, 'complete', { resultSha256: RESULT_SHA })).status).toBe(200);
    expect(await orphanedLeases()).toBe(0);
  });

  it('replays a committed fail settlement whose response was lost, once, under races', async () => {
    const itemId = await admitted('fail replay');
    const work = await claim(itemId);
    const key = randomUUID();
    const racing = await Promise.all(
      Array.from({ length: 4 }, () => attempt(work, 'fail', { retryable: true }, key)),
    );
    for (const result of racing) expect(result.status, JSON.stringify(result.body)).toBe(200);
    expect(new Set(racing.map((result) => JSON.stringify(result.body))).size).toBe(1);
    expect(racing[0]!.body).toMatchObject({
      attemptId: work.attemptId,
      generation: work.generation,
      lifecycle: 'failed',
      itemState: 'ready',
    });
    // The client lost the response and the API restarted: the replay returns the receipt.
    await stack.restartApi();
    const replay = await attempt(work, 'fail', { retryable: true }, key);
    expect(replay.status, JSON.stringify(replay.body)).toBe(200);
    expect(replay.body).toEqual(racing[0]!.body);
    // A different body under the key is not answered with that receipt.
    expect((await attempt(work, 'fail', { retryable: false }, key)).status).toBe(401);
    expect(await events('attempt.failed', work.attemptId)).toBe(1);
    expect(await queueRow(itemId)).toMatchObject({
      state: 'ready',
      generation: work.generation + 1,
    });
    expect(await pendingIdempotency([key])).toBe(0);
  });

  it('replays a completion across an API restart without a second step commit', async () => {
    const itemId = await admitted('completion replay');
    const work = await claim(itemId);
    const key = randomUUID();
    const done = await attempt(work, 'complete', { resultSha256: RESULT_SHA }, key);
    expect(done.status).toBe(200);
    const version = await stack.ownerQuery(
      'SELECT version FROM core.runs WHERE run_id = $1::uuid',
      [work.runId],
    );
    await stack.restartApi();
    const replay = await attempt(work, 'complete', { resultSha256: RESULT_SHA }, key);
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(done.body);
    expect(
      (await attempt(work, 'complete', { resultSha256: 'b'.repeat(64) }, key)).status,
    ).toBeGreaterThanOrEqual(400);
    expect(await events('attempt.completed', work.attemptId)).toBe(1);
    const after = await stack.ownerQuery('SELECT version FROM core.runs WHERE run_id = $1::uuid', [
      work.runId,
    ]);
    expect(after.rows).toEqual(version.rows);
  });

  it('cancels a running run and admits no zombie step commit afterwards', async () => {
    const itemId = await admitted('cancel mid-run');
    const work = await claim(itemId);
    expect((await attempt(work, 'executions', {})).status).toBe(201);
    const run = await stack.ownerQuery('SELECT version FROM core.runs WHERE run_id = $1::uuid', [
      work.runId,
    ]);
    const version = Number(run.rows[0]!['version']);
    const stale = await stack.post(
      `/v1/runs/${work.runId}/cancel`,
      { expectedVersion: version + 1 },
      stack.ada(randomUUID()),
    );
    expect(stale.status, JSON.stringify(stale.body)).toBe(409);
    expect(stale.body['code']).toBe('version_conflict');
    const key = randomUUID();
    const cancelled = await stack.post(
      `/v1/runs/${work.runId}/cancel`,
      { expectedVersion: version },
      stack.ada(key),
    );
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(cancelled.body).toMatchObject({ lifecycle: 'cancelled' });
    const replay = await stack.post(
      `/v1/runs/${work.runId}/cancel`,
      { expectedVersion: version },
      stack.ada(key),
    );
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(cancelled.body);

    for (const [verb, body] of [
      ['heartbeat', {}],
      ['complete', { resultSha256: RESULT_SHA }],
      ['fail', { retryable: true }],
    ] as const) {
      expect([401, 409], verb).toContain((await attempt(work, verb, body)).status);
    }
    const state = await stack.ownerQuery(
      `SELECT r.lifecycle AS run, q.state AS queue, a.lifecycle AS attempt
         FROM core.runs r JOIN core.queue q ON q.tenant_id = r.tenant_id AND q.run_id = r.run_id
         JOIN core.work_attempts a ON a.tenant_id = q.tenant_id AND a.work_item_id = q.item_id
        WHERE r.run_id = $1::uuid`,
      [work.runId],
    );
    expect(state.rows).toEqual([{ run: 'cancelled', queue: 'done', attempt: 'cancelled' }]);
    expect(await events('attempt.completed', work.attemptId)).toBe(0);
    expect(await events('attempt.failed', work.attemptId)).toBe(0);
  });

  it('rolls back a step whose backend is terminated in flight and keeps the API alive', async () => {
    const itemId = await admitted('terminated step');
    const work = await claim(itemId);
    const key = randomUUID();
    // The completion blocks on the attempt row lock inside its transaction.
    const release = await holdRowLock(
      'SELECT attempt_id FROM core.work_attempts WHERE attempt_id = $1::uuid FOR UPDATE',
      [work.attemptId],
    );
    let blocked: Promise<Response>;
    try {
      blocked = attempt(work, 'complete', { resultSha256: RESULT_SHA }, key);
      await waitUntil(
        async () =>
          Number(
            (
              await killer.query(
                `SELECT count(*)::int AS n FROM pg_stat_activity
                  WHERE usename = 'agentdb_api' AND wait_event_type = 'Lock'`,
              )
            ).rows[0]!['n'],
          ) === 1,
      );
      expect(await terminateApiBackends("wait_event_type = 'Lock'")).toBe(1);
      const severed = await blocked;
      // The outcome is reported as unknown (reconcile by replay), never as an internal error.
      expect(severed.status, JSON.stringify(severed.body)).toBe(504);
      expect(severed.body['code']).toBe('database_response_timeout');
    } finally {
      await release();
    }
    // Nothing committed: the attempt is still live and its step is not recorded.
    expect(await events('attempt.completed', work.attemptId)).toBe(0);
    expect(await queueRow(itemId)).toMatchObject({ state: 'claimed' });
    expect(await pendingIdempotency([key])).toBe(0);
    // The same API process and pool serve the retry, which commits exactly once.
    const retried = await attempt(work, 'complete', { resultSha256: RESULT_SHA }, key);
    expect(retried.status, JSON.stringify(retried.body)).toBe(200);
    expect((await attempt(work, 'complete', { resultSha256: RESULT_SHA }, key)).body).toEqual(
      retried.body,
    );
    expect(await events('attempt.completed', work.attemptId)).toBe(1);
    expect(processFailures).toEqual([]);
  });

  it('converges a burst of admissions through repeated backend terminations', async () => {
    const before = await queueCount();
    const keys = Array.from({ length: BURST }, () => randomUUID());
    let terminating = true;
    let terminated = 0;
    const chaos = (async () => {
      while (terminating) {
        terminated += await terminateApiBackends().catch(() => 0);
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    })();
    const first = await Promise.all(keys.map((key, i) => admit(`burst ${i}`, key)));
    terminating = false;
    await chaos;
    expect(terminated).toBeGreaterThan(0);
    for (const result of first) {
      // Either the admission committed, or the request reports a retryable/unknown outcome.
      expect([202, 503, 504], JSON.stringify(result.body)).toContain(result.status);
    }
    const replays = await Promise.all(keys.map((key, i) => admit(`burst ${i}`, key)));
    for (const [i, result] of replays.entries()) {
      expect(result.status, JSON.stringify(result.body)).toBe(202);
      if (first[i]!.status === 202) expect(result.body).toEqual(first[i]!.body);
    }
    expect(new Set(replays.map((result) => String(result.body['itemId']))).size).toBe(BURST);
    expect(await queueCount()).toBe(before + BURST);
    expect(await pendingIdempotency(keys)).toBe(0);
    expect(processFailures).toEqual([]);
  });

  it('recovers pools, rolls back and replays idempotently across a real TCP cut', async () => {
    const proxy = new ChaosProxy({
      host: String(stack.apiConnection.host),
      port: Number(stack.apiConnection.port),
    });
    await proxy.start();
    const proxied = new pg.Pool({ ...stack.apiConnection, port: proxy.port, max: 4 });
    proxied.on('error', () => undefined);
    const delivery = createApiQueueDelivery(proxied);
    const admitVia = (text: string, key: string) =>
      delivery.admit(
        tenantIdentity(),
        'queries.accept',
        { installationId: ids.installationA, inputText: text },
        key,
      ) as Promise<Body>;
    try {
      // 1. The connection is cut inside the transaction, after the admission statement ran.
      const before = await queueCount();
      const cutKey = randomUUID();
      const failure = await withQueueTransaction(proxied, tenantIdentity(), async ({ client }) => {
        await createCommandPort(client).execute({
          name: 'queries.accept',
          input: {
            installationId: ids.installationA,
            inputText: 'tcp cut',
            idempotencyKey: cutKey,
          },
        });
        expect(proxy.cutAll()).toBeGreaterThan(0);
        await client.query('SELECT 1');
      }).then(
        () => undefined,
        (error: unknown) => error,
      );
      expect(failure).toMatchObject({ code: 'database_response_timeout' });
      expect(await queueCount()).toBe(before);
      expect(await pendingIdempotency([cutKey])).toBe(0);
      // The pool reconnects through the proxy; the retry commits exactly once.
      const recovered = await admitVia('tcp cut', cutKey);
      expect(recovered['itemId']).toEqual(expect.any(String));
      expect(await admitVia('tcp cut', cutKey)).toEqual(recovered);
      expect(await queueCount()).toBe(before + 1);

      // 2. PostgreSQL commits but the acknowledgement is lost with the connection.
      const ackKey = randomUUID();
      proxy.loseNextCommitAck();
      await expect(admitVia('lost commit ack', ackKey)).rejects.toMatchObject({
        code: 'database_response_timeout',
      });
      expect(await queueCount()).toBe(before + 2);
      const stored = await stack.ownerQuery(
        `SELECT response FROM core.idempotency_records
          WHERE tenant_id = $1 AND idempotency_key = $2 AND status = 'completed'`,
        [ids.tenantA, ackKey],
      );
      expect(stored.rowCount).toBe(1);
      const replayed = await admitVia('lost commit ack', ackKey);
      expect(replayed['itemId']).toBe((stored.rows[0]!['response'] as Body)['itemId']);
      await expect(admitVia('another payload', ackKey)).rejects.toMatchObject({
        code: 'idempotency_conflict',
      });
      expect(await queueCount()).toBe(before + 2);

      // 3. The LISTEN revocation listener flushes its cache on the cut and reconnects.
      const revocations: unknown[] = [];
      const directory = createPrincipalMembershipDirectory(proxied, {
        cacheTtlMs: 60_000,
        reconnectBaseDelayMs: 50,
        reconnectMaxDelayMs: 200,
        onRevocation: (event) => revocations.push(event),
      });
      try {
        await directory.startInvalidationListener();
        expect(directory.isListening()).toBe(true);
        const resolved = await directory.resolvePrincipalWithGrants('https://idp.example', 'ada');
        expect(resolved.identity?.principalId).toBe(ids.ada);
        expect(directory.getCacheSize()).toBeGreaterThan(0);
        expect(proxy.cutAll()).toBeGreaterThan(0);
        await waitUntil(() => directory.getCacheSize() === 0);
        await waitUntil(() => directory.isListening());
        const seen = revocations.length;
        await stack.ownerQuery(
          `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability, scope)
           VALUES ($1, gen_random_uuid(), $2, 'cases.read', '{}'::jsonb)`,
          [ids.tenantA, ids.ada],
        );
        await waitUntil(() => revocations.length > seen);
      } finally {
        await directory.close();
      }
    } finally {
      await proxied.end().catch(() => undefined);
      await proxy.close();
    }
    expect(processFailures).toEqual([]);
  });

  it('keeps a live lease across a PostgreSQL restart and settles it once', async () => {
    const itemId = await admitted('postgres restart');
    const work = await claim(itemId);
    expect((await attempt(work, 'heartbeat', {})).status).toBe(200);
    await stack.restartPostgres();
    await killer.end().catch(() => undefined);
    killer = new pg.Client({ ...stack.apiConnection });
    killer.on('error', () => undefined);
    await killer.connect();
    // The pools discard their dead connections and the committed lease survives the restart.
    await waitUntil(async () => (await attempt(work, 'heartbeat', {})).status === 200, 20_000);
    const key = randomUUID();
    const done = await attempt(work, 'complete', { resultSha256: RESULT_SHA }, key);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect((await attempt(work, 'complete', { resultSha256: RESULT_SHA }, key)).body).toEqual(
      done.body,
    );
    expect(await events('attempt.completed', work.attemptId)).toBe(1);
    expect(await orphanedLeases()).toBe(0);
    expect(processFailures).toEqual([]);
  });

  it('recovers an abandoned lease through the restarted coordinator', async () => {
    const itemId = await admitted('coordinator restart');
    const work = await claim(itemId);
    await stack.ownerQuery(
      `UPDATE core.work_attempts SET lease_expires_at = clock_timestamp() - interval '1 second'
        WHERE attempt_id = $1::uuid`,
      [work.attemptId],
    );
    // The worker crashed and the coordinator restarts: its own sweep requeues the work.
    await stack.restartCoordinator();
    await waitUntil(async () => (await queueRow(itemId)).state === 'ready', 30_000, 250);
    expect(await queueRow(itemId)).toMatchObject({ generation: work.generation + 1 });
    expect((await attempt(work, 'heartbeat', {})).status).toBe(401);
    const retry = await claim(itemId, 'worker-2');
    expect((await attempt(retry, 'complete', { resultSha256: RESULT_SHA })).status).toBe(200);
    expect(await events('attempt.completed', retry.attemptId)).toBe(1);
    expect(await orphanedLeases()).toBe(0);
    expect(processFailures).toEqual([]);
  });
});
