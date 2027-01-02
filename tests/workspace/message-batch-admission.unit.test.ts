import { messageKeys, sealed } from './message-encryption.fixture.ts';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { ApiTransactionalQueuePort, RequestIdentity } from '@agentdb/application';
import { createCoalescer } from '../../packages/database/src/messaging/coalescer.ts';
import {
  createExternalMessageBackend,
  DEFAULT_SHARED_OUTBOX_ADMIT_BATCH,
  DEFAULT_SHARED_OUTBOX_ADMIT_WINDOW_MS,
  SHARED_OUTBOX_COALESCER_KEY,
} from '../../packages/database/src/messaging/external.ts';
import {
  entryScopedFailure,
  type Settled,
} from '../../packages/database/src/messaging/outbound.ts';
import { CommandError } from '../../packages/database/src/sql.ts';

type Entry = { id: string; bad?: boolean };

function harness(options: { windowMs?: number; maxBatch?: number } = {}) {
  const batches: { key: string; ids: string[] }[] = [];
  const gates: (() => void)[] = [];
  let hold = false;
  let failNext: unknown;
  const coalescer = createCoalescer<Entry, string>({
    windowMs: options.windowMs ?? 5,
    maxBatch: options.maxBatch ?? 4,
    retryAlone: entryScopedFailure,
    async run(key, entries) {
      batches.push({ key, ids: entries.map((e) => e.id) });
      if (hold) await new Promise<void>((resolve) => gates.push(resolve));
      if (failNext) {
        const error = failNext;
        failNext = undefined;
        throw error;
      }
      // An invalid entry is refused alone, like a database row with status 'invalid'.
      if (entries.length > 1 && entries.some((e) => e.bad))
        throw new CommandError('permission_denied', 'recipient');
      return entries.map(
        (e): Settled<string> =>
          e.bad
            ? { ok: false, error: new CommandError('validation_failed', e.id) }
            : { ok: true, value: `${key}/${e.id}` },
      );
    },
  });
  return {
    coalescer,
    batches,
    hold(on: boolean) {
      hold = on;
    },
    release() {
      for (const gate of gates.splice(0)) gate();
    },
    failNext(error: unknown) {
      failNext = error;
    },
  };
}

describe('per-caller admission coalescer', () => {
  it('sends a batch when its window ends or when it is full', async () => {
    vi.useFakeTimers();
    try {
      const h = harness({ windowMs: 5, maxBatch: 3 });
      const first = h.coalescer.submit('a', { id: '1' });
      await vi.advanceTimersByTimeAsync(4);
      expect(h.batches).toEqual([]);
      const second = h.coalescer.submit('a', { id: '2' });
      await vi.advanceTimersByTimeAsync(1);
      expect(h.batches).toEqual([{ key: 'a', ids: ['1', '2'] }]);
      expect(await Promise.all([first, second])).toEqual(['a/1', 'a/2']);
      // A full batch goes at once, without waiting for the window.
      const full = ['3', '4', '5'].map((id) => h.coalescer.submit('a', { id }));
      await vi.advanceTimersByTimeAsync(0);
      expect(h.batches.at(-1)).toEqual({ key: 'a', ids: ['3', '4', '5'] });
      await Promise.all(full);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps one batch in flight per caller and batches what arrived meanwhile', async () => {
    const h = harness({ windowMs: 0, maxBatch: 2 });
    h.hold(true);
    const first = h.coalescer.submit('a', { id: '1' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(h.batches).toHaveLength(1);
    const later = ['2', '3', '4'].map((id) => h.coalescer.submit('a', { id }));
    const other = h.coalescer.submit('b', { id: 'x' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    // Caller b is independent; caller a waits for its running batch.
    expect(h.batches.map((b) => b.key)).toEqual(['a', 'b']);
    h.hold(false);
    h.release();
    expect(await first).toBe('a/1');
    expect(await Promise.all(later)).toEqual(['a/2', 'a/3', 'a/4']);
    expect(await other).toBe('b/x');
    expect(h.batches).toEqual([
      { key: 'a', ids: ['1'] },
      { key: 'b', ids: ['x'] },
      { key: 'a', ids: ['2', '3'] },
      { key: 'a', ids: ['4'] },
    ]);
  });

  it('passes duplicate message ids of one caller in the same batch to the database', async () => {
    const h = harness({ windowMs: 1, maxBatch: 8 });
    const results = await Promise.all([
      h.coalescer.submit('a', { id: 'same' }),
      h.coalescer.submit('a', { id: 'same' }),
    ]);
    expect(h.batches).toEqual([{ key: 'a', ids: ['same', 'same'] }]);
    expect(results).toEqual(['a/same', 'a/same']);
  });

  it('isolates an invalid entry: its refusal never fails the others', async () => {
    const h = harness({ windowMs: 1, maxBatch: 8 });
    const settled = await Promise.allSettled([
      h.coalescer.submit('a', { id: '1' }),
      h.coalescer.submit('a', { id: 'bad', bad: true }),
      h.coalescer.submit('a', { id: '3' }),
    ]);
    expect(settled.map((s) => s.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
    expect((settled[1] as PromiseRejectedResult).reason).toMatchObject({
      code: 'validation_failed',
    });
    // The failed batch was retried one message at a time.
    expect(h.batches).toEqual([
      { key: 'a', ids: ['1', 'bad', '3'] },
      { key: 'a', ids: ['1'] },
      { key: 'a', ids: ['bad'] },
      { key: 'a', ids: ['3'] },
    ]);
  });

  it('rejects only its own batch on a deadline or database error', async () => {
    const h = harness({ windowMs: 0, maxBatch: 2 });
    h.failNext(new CommandError('database_timeout', undefined, true));
    const failed = [h.coalescer.submit('a', { id: '1' }), h.coalescer.submit('a', { id: '2' })];
    const settled = await Promise.allSettled(failed);
    expect(settled.every((s) => s.status === 'rejected')).toBe(true);
    expect((settled[0] as PromiseRejectedResult).reason).toMatchObject({
      code: 'database_timeout',
    });
    // Not retried per message, and the caller's next batch and other callers go on.
    expect(h.batches).toEqual([{ key: 'a', ids: ['1', '2'] }]);
    expect(
      await Promise.all([
        h.coalescer.submit('a', { id: '3' }),
        h.coalescer.submit('b', { id: '4' }),
      ]),
    ).toEqual(['a/3', 'b/4']);
    h.failNext(new Error('connection terminated'));
    await expect(h.coalescer.submit('a', { id: '5' })).rejects.toThrow('connection terminated');
    expect(await h.coalescer.submit('a', { id: '6' })).toBe('a/6');
  });

  it('drains queued and running batches on shutdown and refuses new messages', async () => {
    const h = harness({ windowMs: 5, maxBatch: 2 });
    h.hold(true);
    const running = h.coalescer.submit('a', { id: '1' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    const queued = [h.coalescer.submit('a', { id: '2' }), h.coalescer.submit('b', { id: '3' })];
    const drained = h.coalescer.drain();
    await expect(h.coalescer.submit('a', { id: 'late' })).rejects.toMatchObject({
      code: 'overloaded',
    });
    h.hold(false);
    h.release();
    await drained;
    expect(await running).toBe('a/1');
    expect(await Promise.all(queued)).toEqual(['a/2', 'b/3']);
    expect(h.coalescer.size).toBe(0);
  });

  it('refuses unbounded windows and batch sizes', () => {
    const run = async () => [];
    for (const bad of [
      { windowMs: 6, maxBatch: 10 },
      { windowMs: -1, maxBatch: 10 },
      { windowMs: 1, maxBatch: 0 },
      { windowMs: 1, maxBatch: 257 },
    ])
      expect(() => createCoalescer({ ...bad, run, retryAlone: () => false })).toThrow(/bounded/);
  });
});

describe('cross-caller shared outbox coalescing defaults', () => {
  it('defaults to a 2 ms window and 128-message batch across all callers with zero pg-boss or FOR SHARE SQL', async () => {
    expect(DEFAULT_SHARED_OUTBOX_ADMIT_WINDOW_MS).toBe(2);
    expect(DEFAULT_SHARED_OUTBOX_ADMIT_BATCH).toBe(128);
    expect(SHARED_OUTBOX_COALESCER_KEY).toBe('shared-outbox');

    const sqlLog: string[] = [];
    const insertBatchSizes: number[] = [];
    let sequence = 0;

    const fakePool = {
      options: { connectionTimeoutMillis: 1000 },
      async connect() {
        return {
          async query(text: string, values?: unknown[]) {
            sqlLog.push(text);
            if (text.includes('AS pending')) {
              const tenants = (values?.[0] as string[]) ?? [];
              const principals = (values?.[1] as string[]) ?? [];
              return {
                rows: tenants.map((tenantId, i) => ({
                  now_ms: Date.now(),
                  tenant_id: tenantId,
                  principal_id: principals[i]!,
                  pending: 0,
                })),
              };
            }
            if (text.includes('core.outbox_admit_pending(')) {
              const tenants = (values?.[0] as string[]) ?? [];
              const principals = (values?.[1] as string[]) ?? [];
              const recipients = (values?.[2] as string[]) ?? [];
              const messageIds = (values?.[3] as string[]) ?? [];
              const traceparents = (values?.[7] as (string | null)[]) ?? [];
              insertBatchSizes.push(tenants.length);
              return {
                rows: tenants.map((tenantId, i) => ({
                  tenant_id: tenantId,
                  principal_id: principals[i]!,
                  recipient_id: recipients[i]!,
                  message_id: messageIds[i]!,
                  delivery_id: `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`,
                  outcome: 'pending',
                  receipt: null,
                  traceparent: traceparents[i] ?? null,
                })),
              };
            }
            return { rows: [] };
          },
          release() {},
        };
      },
    } as unknown as Pool;

    const forbiddenQueue = new Proxy(
      {},
      {
        get(_target, prop) {
          throw new Error(`pg-boss must not be called for shared outbox: ${String(prop)}`);
        },
      },
    ) as ApiTransactionalQueuePort;

    const backend = createExternalMessageBackend(
      fakePool,
      forbiddenQueue,
      [
        {
          messageKeys,
          id: 'peer-a',
          destinationId: 'a'.repeat(64),
          operations: ['op.v1'],
          validate: (input) => input,
          acceptOrInspect: async () => ({ state: 'completed' }),
        },
      ],
      {
        maxConcurrentAdmissions: 256,
        admissionTimeoutMs: 5000,
        retryLimit: 2,
        retryDelaySeconds: 1,
        timeoutMs: 1000,
        maxTtlSeconds: 300,
        retentionSeconds: 600,
        maxPayloadBytes: 65536,
        maxPending: 100,
      },
    );

    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    const callers: RequestIdentity[] = Array.from({ length: 50 }, (_, i) => ({
      scope: 'tenant',
      tenantId: '00000000-0000-4000-8000-000000000001',
      principalId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      requestId: `10000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      correlationId: `20000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    }));

    // 50 concurrent callers x 4 messages = 200 messages -> coalesced into 128 + 72.
    const tasks = await Promise.all(
      callers.flatMap((caller, c) =>
        Array.from({ length: 4 }, (_, m) =>
          backend.accept(
            caller,
            sealed(caller, {
              recipientId: 'peer-a',
              messageId: `msg-${c}-${m}`,
              operation: 'op.v1',
              input: { caller: c, msg: m },
              expiresAt,
            }),
          ),
        ),
      ),
    );
    await backend.drain();

    expect(tasks).toHaveLength(200);
    expect(new Set(tasks.map((t) => t.taskId)).size).toBe(200);
    expect(insertBatchSizes).toEqual([128, 72]);
    expect(sqlLog.some((sql) => /\bFOR\s+SHARE\b/i.test(sql))).toBe(false);
    expect(sqlLog.some((sql) => sql.includes('queue_require_recovery_active'))).toBe(false);
    expect(sqlLog.some((sql) => sql.includes('begin_request'))).toBe(false);
  });
});
