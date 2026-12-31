import pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { RequestIdentity } from '@agentdb/contracts';
import { claimQueueWork } from '../../packages/database/src/queue-delivery/claim.ts';
import { claimQueueItem } from '../../packages/database/src/commands/worker.ts';
import {
  PREPARED_FRAME_STATEMENTS,
  executeFrame,
  runFrame,
} from '../../packages/database/src/internal/frame.ts';
import { withQueueTransaction } from '../../packages/database/src/queue-delivery/transaction.ts';
import { createWorkerResolver } from '../../packages/database/src/worker-resolver.ts';
import {
  PG_TLS_SESSION_MAX_AGE_MS,
  PQ_TLS_POLICY,
  withPgTlsSessionReuse,
} from '../../packages/platform-runtime/src/pq-tls.ts';

const POOL_ID = '66666666-6666-4666-8666-666666666666';
const identity: RequestIdentity = {
  scope: 'worker',
  tenantId: '22222222-2222-4222-8222-222222222222',
  principalId: '33333333-3333-4333-8333-333333333333',
  requestId: '44444444-4444-4444-8444-444444444444',
  correlationId: '55555555-5555-4555-8555-555555555555',
  workerPoolId: POOL_ID,
};

/** A client that records statements and answers the claim statement with `claim`. */
function recordingPool(claim: Record<string, unknown> | null) {
  const statements: Array<{ text: string; values: unknown[] | undefined }> = [];
  const client = {
    query: async (text: string, values?: unknown[]) => {
      statements.push({ text, values });
      if (/AS claim/.test(text)) return { rows: [{ claim }] };
      return { rows: [] };
    },
    release: vi.fn(),
  };
  const pool = { connect: async () => client } as unknown as pg.Pool;
  return { pool, statements };
}

describe('claimQueueWork: lock, replay and claim in one statement', () => {
  it('sends exactly one statement between context setup and COMMIT', async () => {
    const { pool, statements } = recordingPool({ kind: 'work', workItemId: 'w' });
    const claim = await claimQueueWork(pool, identity, POOL_ID, 'key-1');
    expect(claim).toEqual({ kind: 'work', workItemId: 'w' });
    const claimStatements = statements.filter((s) => /cmd_claim_work/.test(s.text));
    expect(claimStatements).toHaveLength(1);
    // BEGIN, context GUCs, the claim, COMMIT: nothing else, in particular no separate lock
    // or replay round trip.
    expect(statements.map((s) => s.text.split(/\s/)[0])).toEqual([
      'BEGIN',
      'SELECT',
      'WITH',
      'COMMIT',
    ]);
    expect(statements.some((s) => /^SELECT pg_advisory_xact_lock/.test(s.text))).toBe(false);
    expect(statements.some((s) => /^SELECT core\.queue_replay_claim/.test(s.text))).toBe(false);
  });

  it('orders lock, then replay, then a claim that only runs when replay found nothing', async () => {
    const { pool, statements } = recordingPool(null);
    await claimQueueWork(pool, identity, POOL_ID, 'key-1');
    const text = statements.find((s) => /cmd_claim_work/.test(s.text))!.text;
    const lock = text.indexOf('pg_advisory_xact_lock');
    const replay = text.indexOf('queue_replay_claim');
    const claim = text.indexOf('cmd_claim_work');
    expect(lock).toBeGreaterThan(-1);
    expect(replay).toBeGreaterThan(lock);
    expect(claim).toBeGreaterThan(replay);
    expect(text).toContain('FROM _lock');
    expect(text).toMatch(/WHERE \(SELECT claim FROM _replay\) IS NULL/);
    expect(text).toMatch(/_lock AS MATERIALIZED/);
    expect(text).toMatch(/_replay AS MATERIALIZED/);
  });

  it('binds the key, hash and lock key as parameters, never into the text', async () => {
    const { pool, statements } = recordingPool(null);
    await claimQueueWork(pool, identity, POOL_ID, "key'; DROP TABLE core.queue; --");
    const sent = statements.find((s) => /cmd_claim_work/.test(s.text))!;
    expect(sent.text).not.toContain('DROP TABLE');
    expect(sent.values).toHaveLength(5);
    expect(sent.values?.[4]).toMatch(new RegExp(`^${identity.principalId}:queue-[0-9a-f]{64}$`));
  });

  it('returns undefined when nothing is ready', async () => {
    const { pool } = recordingPool(null);
    await expect(claimQueueWork(pool, identity, POOL_ID, 'key-1')).resolves.toBeUndefined();
  });

  it('claimQueueItem without a lock key sends one statement without the lock', async () => {
    const statements: string[] = [];
    const client = {
      query: async (text: string) => {
        statements.push(text);
        return { rows: [{ claim: { kind: 'work', workItemId: 'w' } }] };
      },
    };
    await claimQueueItem(client, { idempotencyKey: 'k', requestHash: Buffer.alloc(32) });
    expect(statements).toHaveLength(1);
    expect(statements[0]).not.toContain('pg_advisory_xact_lock');
  });

  it('completes an intake claim with extra queries, and any other kind with none', async () => {
    const intakeStatements: string[] = [];
    const intakeClient = {
      query: async (text: string) => {
        intakeStatements.push(text);
        return /AS claim/.test(text)
          ? {
              rows: [
                { claim: { kind: 'intake', workItemId: '77777777-7777-4777-8777-777777777777' } },
              ],
            }
          : { rows: [] };
      },
    };
    await claimQueueItem(intakeClient, { idempotencyKey: 'k', requestHash: Buffer.alloc(32) });
    expect(intakeStatements.length).toBeGreaterThan(1);

    for (const kind of ['work', 'task', undefined]) {
      const statements: string[] = [];
      const client = {
        query: async (text: string) => {
          statements.push(text);
          return { rows: [{ claim: { kind, workItemId: 'w' } }] };
        },
      };
      await claimQueueItem(client, { idempotencyKey: 'k', requestHash: Buffer.alloc(32) });
      expect(statements).toHaveLength(1);
    }
  });
});

interface WireLog {
  readonly events: string[];
}

/** A node-postgres-shaped client whose wire connection records what a frame writes. */
function wireClient(options: { failAt?: number } = {}) {
  const log: WireLog = { events: [] };
  const connection = {
    stream: { cork: () => log.events.push('cork'), uncork: () => log.events.push('uncork') },
    parse: (m: { name: string; text: string }) => log.events.push(`parse:${m.name || '-'}`),
    bind: (m: { statement: string; values: unknown[] }) =>
      log.events.push(`bind:${m.statement || '-'}:${m.values.length}`),
    describe: () => log.events.push('describe'),
    execute: () => log.events.push('execute'),
    sync: () => log.events.push('sync'),
  };
  let frames = 0;
  const client = {
    connection,
    query: (query: pg.Query) => {
      frames += 1;
      const before = log.events.filter((e) => e === 'execute').length;
      (query as unknown as { submit(c: unknown): unknown }).submit(connection);
      const count = log.events.filter((e) => e === 'execute').length - before;
      const cb = (query as unknown as { callback: (e: unknown, r?: unknown) => void }).callback;
      queueMicrotask(() => {
        if (options.failAt === frames)
          return cb(Object.assign(new Error('boom'), { code: '22012' }));
        // node-postgres answers a one-statement frame with a bare result, not an array.
        const results = Array.from({ length: count }, () => ({ rows: [], command: 'SELECT' }));
        cb(null, count === 1 ? results[0] : results);
      });
    },
  };
  return { client: client as unknown as pg.PoolClient, log };
}

describe('single-Sync transaction frames', () => {
  it('writes every statement corked and ends the frame with one Sync', async () => {
    const { client, log } = wireClient();
    await executeFrame(client, [
      { text: 'BEGIN', describe: false },
      { text: 'SELECT set_config($1, $2, true)', values: ['a', 'b'], prepare: true },
      { text: 'SELECT 1', prepare: true },
    ]);
    expect(log.events[0]).toBe('cork');
    expect(log.events.at(-1)).toBe('uncork');
    expect(log.events.filter((e) => e === 'sync')).toHaveLength(1);
    expect(log.events.at(-2)).toBe('sync');
    expect(log.events.filter((e) => e === 'execute')).toHaveLength(3);
    // BEGIN stays unnamed and undescribed; the two prepared statements are named.
    expect(log.events.filter((e) => e.startsWith('parse:-'))).toHaveLength(1);
    expect(log.events.filter((e) => e.startsWith('parse:agentdb_frame_'))).toHaveLength(2);
    expect(log.events.filter((e) => e === 'describe')).toHaveLength(2);
  });

  it('parses a named statement once per connection and binds it by name afterwards', async () => {
    const { client, log } = wireClient();
    const frame = [{ text: 'SELECT $1::int', values: [1], prepare: true }];
    await executeFrame(client, frame);
    await executeFrame(client, frame);
    expect(log.events.filter((e) => e.startsWith('parse:'))).toHaveLength(1);
    expect(log.events.filter((e) => e.startsWith('bind:agentdb_frame_'))).toHaveLength(2);
    expect(log.events.filter((e) => e === 'sync')).toHaveLength(2);
  });

  it('bounds named statements per connection and sends the rest unnamed', async () => {
    const { client, log } = wireClient();
    for (let i = 0; i < PREPARED_FRAME_STATEMENTS + 3; i += 1) {
      await executeFrame(client, [{ text: `SELECT ${i}`, prepare: true }]);
    }
    expect(log.events.filter((e) => e.startsWith('parse:agentdb_frame_'))).toHaveLength(
      PREPARED_FRAME_STATEMENTS,
    );
    expect(log.events.filter((e) => e === 'parse:-')).toHaveLength(3);
  });

  it('rejects with the server error and stops naming statements afterwards', async () => {
    const { client, log } = wireClient({ failAt: 1 });
    await expect(
      executeFrame(client, [{ text: 'SELECT 1/0', prepare: true }]),
    ).rejects.toMatchObject({ code: '22012' });
    log.events.length = 0;
    await executeFrame(client, [{ text: 'SELECT 1/0', prepare: true }]);
    expect(log.events).toContain('parse:-');
    expect(log.events.some((e) => e.startsWith('parse:agentdb_frame_'))).toBe(false);
  });

  it('runs on any other client one statement at a time, never overlapping', async () => {
    let running = 0;
    let overlapped = false;
    const client = {
      query: async () => {
        running += 1;
        if (running > 1) overlapped = true;
        await Promise.resolve();
        running -= 1;
        return { rows: [] };
      },
    };
    const results = await runFrame(client as unknown as pg.PoolClient, [
      { text: 'BEGIN' },
      { text: 'SELECT 1' },
    ]);
    expect(results).toHaveLength(2);
    expect(overlapped).toBe(false);
  });

  it('opens a worker-attempt transaction with BEGIN, context and verification in one Sync', async () => {
    const { client, log } = wireClient();
    const origQuery = client.query.bind(client) as unknown as (q: pg.Query) => void;
    let committed = false;
    (client as unknown as { query: unknown }).query = (q: pg.Query | string) => {
      if (typeof q === 'string') {
        if (q === 'COMMIT') committed = true;
        return Promise.resolve({ rows: [] });
      }
      const cb = (q as unknown as { callback: (e: unknown, r?: unknown) => void }).callback;
      (q as unknown as { submit(c: unknown): unknown }).submit(
        (client as unknown as { connection: unknown }).connection,
      );
      queueMicrotask(() =>
        cb(null, [
          { rows: [], command: 'BEGIN' },
          { rows: [], command: 'SELECT' },
          {
            rows: [
              {
                tenantId: identity.tenantId,
                attemptId: '88888888-8888-4888-8888-888888888888',
                workItemId: 'w',
                runId: 'r',
                generation: 1,
                leaseExpiresAt: new Date(),
              },
            ],
            command: 'SELECT',
          },
        ]),
      );
      return undefined;
    };
    void origQuery;
    const pool = { connect: async () => ({ ...client, release: vi.fn() }) } as unknown as pg.Pool;
    const verified = vi.fn();
    await withQueueTransaction(
      pool,
      {
        ...identity,
        attemptId: '88888888-8888-4888-8888-888888888888',
        attemptToken: 'token',
      },
      async ({ verifiedAttempt }) => verified(verifiedAttempt?.generation),
      { expectedGeneration: 1 },
    );
    expect(verified).toHaveBeenCalledWith(1);
    expect(committed).toBe(true);
    expect(log.events.filter((e) => e === 'sync')).toHaveLength(1);
    expect(log.events.filter((e) => e === 'execute')).toHaveLength(3);
  });
});

describe('worker credential resolver cache', () => {
  const worker = { workerPrincipalId: 'p', tenantId: 't', workerId: 'w', poolId: 'pool' };

  function listener() {
    const handlers: Record<string, Array<(arg?: unknown) => void>> = {};
    const client = {
      query: vi.fn(async () => undefined),
      on: (event: string, fn: (arg?: unknown) => void) => {
        (handlers[event] ??= []).push(fn);
      },
      end: vi.fn(async () => undefined),
    };
    return {
      client,
      emit: (event: string, arg?: unknown) => handlers[event]?.forEach((fn) => fn(arg)),
    };
  }

  async function settle() {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  }

  it('without a listener asks PostgreSQL on every call', async () => {
    const query = vi.fn(async () => ({ rows: [{ worker }] }));
    const resolve = createWorkerResolver({ query } as unknown as pg.Pool);
    await resolve('aa');
    await resolve('aa');
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('serves a hit for at most 3 s and only while the listener is attached', async () => {
    let now = 1_000;
    const l = listener();
    const query = vi.fn(async () => ({ rows: [{ worker }] }));
    const resolve = createWorkerResolver({ query } as unknown as pg.Pool, {
      listenRevocations: true,
      cacheTtlMs: 60_000,
      now: () => now,
      createListenerClient: async () => l.client as never,
    });
    await resolve('aa'); // starts the listener; the first answer is not cached yet
    await settle();
    expect(resolve.isListening()).toBe(true);
    await resolve('aa');
    await resolve('aa');
    expect(query).toHaveBeenCalledTimes(2);
    now += 2_999;
    await resolve('aa');
    expect(query).toHaveBeenCalledTimes(2);
    now += 2;
    await resolve('aa');
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('drops the cache on a revocation notification', async () => {
    const l = listener();
    const query = vi.fn(async () => ({ rows: [{ worker }] }));
    const resolve = createWorkerResolver({ query } as unknown as pg.Pool, {
      listenRevocations: true,
      createListenerClient: async () => l.client as never,
    });
    await resolve('aa');
    await settle();
    await resolve('aa');
    await resolve('aa');
    expect(query).toHaveBeenCalledTimes(2);
    l.emit('notification', { channel: 'agentdb_revocation', payload: '{"table":"pool_workers"}' });
    await resolve('aa');
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('fails closed when the listener is lost', async () => {
    const l = listener();
    const query = vi.fn(async () => ({ rows: [{ worker }] }));
    const resolve = createWorkerResolver({ query } as unknown as pg.Pool, {
      listenRevocations: true,
      reconnectBaseDelayMs: 60_000,
      createListenerClient: async () => l.client as never,
    });
    await resolve('aa');
    await settle();
    await resolve('aa');
    expect(query).toHaveBeenCalledTimes(2);
    l.emit('end');
    expect(resolve.isListening()).toBe(false);
    await resolve('aa');
    await resolve('aa');
    expect(query).toHaveBeenCalledTimes(4);
    await resolve.close();
  });

  it('does not store an answer that raced an invalidation, nor an unknown credential', async () => {
    const l = listener();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const query = vi
      .fn()
      .mockImplementationOnce(async () => ({ rows: [{ worker }] })) // starts listener
      .mockImplementationOnce(async () => {
        await gate;
        return { rows: [{ worker }] };
      })
      .mockImplementation(async () => ({ rows: [{ worker: null }] }));
    const resolve = createWorkerResolver({ query } as unknown as pg.Pool, {
      listenRevocations: true,
      createListenerClient: async () => l.client as never,
    });
    await resolve('aa');
    await settle();
    const racing = resolve('bb');
    l.emit('notification', { channel: 'agentdb_revocation', payload: '{}' });
    release();
    await racing;
    await resolve('bb');
    await resolve('bb');
    expect(query).toHaveBeenCalledTimes(4);
  });
});

describe('PostgreSQL TLS session reuse', () => {
  const base = { ...PQ_TLS_POLICY, ca: Buffer.from('ca'), rejectUnauthorized: true };

  it('keeps the TLS 1.3 / X25519MLKEM768 policy and offers only a fresh stored session', () => {
    let now = 0;
    const reuse = withPgTlsSessionReuse(base, () => now);
    expect(reuse.ssl).toMatchObject({
      minVersion: 'TLSv1.3',
      maxVersion: 'TLSv1.3',
      ecdhCurve: 'X25519MLKEM768',
      rejectUnauthorized: true,
    });
    expect({ ...reuse.ssl }.session).toBeUndefined();
    const session = Buffer.from('ticket');
    reuse.capture({ connection: { stream: { getSession: () => session } } });
    expect({ ...reuse.ssl }.session).toBe(session);
    now += PG_TLS_SESSION_MAX_AGE_MS + 1;
    expect({ ...reuse.ssl }.session).toBeUndefined();
  });

  it('ignores a client without a TLS stream', () => {
    const reuse = withPgTlsSessionReuse(base);
    reuse.capture({ connection: { stream: {} } });
    reuse.capture(undefined);
    expect({ ...reuse.ssl }.session).toBeUndefined();
  });
});
