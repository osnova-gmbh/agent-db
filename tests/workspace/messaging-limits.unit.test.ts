import pg from 'pg';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { ApiTransactionalQueuePort, RequestIdentity } from '@agentdb/application';
import {
  createApiMessaging,
  type MessagingLimits,
} from '../../packages/database/src/messaging/index.ts';
import {
  createMessageOutbox,
  type OutboundLimits,
} from '../../packages/database/src/messaging/outbound.ts';

const pool = new pg.Pool({ connectionTimeoutMillis: 1000 });
const connect = vi.spyOn(pool, 'connect');
// Construction must validate before attempting any database or queue work.
const queue = {} as ApiTransactionalQueuePort;
const identity: RequestIdentity = {
  scope: 'tenant',
  tenantId: 'fixture-tenant',
  principalId: 'fixture-caller',
  requestId: 'fixture-request',
  correlationId: 'fixture-correlation',
};
const native: MessagingLimits = {
  maxConcurrentAdmissions: 2,
  admissionTimeoutMs: 1000,
  maxPayloadBytes: 65536,
  maxPendingPerCaller: 4,
  maxTtlSeconds: 300,
  retentionSeconds: 600,
  maxPageSize: 10,
};
const outbound: OutboundLimits = {
  maxConcurrentAdmissions: 2,
  admissionTimeoutMs: 1000,
  retryLimit: 3,
  retryDelaySeconds: 1,
  timeoutMs: 1000,
  maxTtlSeconds: 300,
  retentionSeconds: 600,
  maxPayloadBytes: 65536,
  maxPending: 4,
};
afterAll(async (): Promise<void> => {
  expect(connect).not.toHaveBeenCalled();
  await pool.end();
});

function checkLimits<T extends MessagingLimits | OutboundLimits>(
  label: string,
  valid: T,
  create: (limits: T) => unknown,
): void {
  describe(label, () => {
    it('accepts a complete bounded configuration without connecting', () => {
      expect(() => create(valid)).not.toThrow();
    });
    for (const key of Object.keys(valid) as (keyof T)[]) {
      it(`rejects omitted ${String(key)}`, () => {
        const missing = { ...valid } as Partial<T>;
        delete missing[key];
        expect(() => create(missing as T)).toThrow(`${label} limit required: ${String(key)}`);
      });
      it.each([undefined, null, 0, -1, 1.5, NaN, Infinity, '2'])(
        `rejects invalid ${String(key)}: %s`,
        (value) => {
          expect(() => create({ ...valid, [key]: value } as T)).toThrow();
        },
      );
    }
    it('rejects retention shorter than the allowed deadline', () => {
      expect(() => create({ ...valid, retentionSeconds: 1 })).toThrow(
        'retention must cover retry horizon',
      );
    });
  });
}
checkLimits('messaging', native, (limits) => createApiMessaging(pool, queue, [], limits));
checkLimits('outbound', outbound, (limits) =>
  createMessageOutbox(pool, queue, identity, [], limits),
);
it('rejects outbound timeouts beyond the delivery ceiling', () => {
  expect(() =>
    createMessageOutbox(pool, queue, identity, [], { ...outbound, timeoutMs: 60001 }),
  ).toThrow('outbound timeout must not exceed 60000ms');
});

it.each([undefined, null, '', 'not-a-digest', 'a'.repeat(63), 'a'.repeat(65)])(
  'rejects missing or invalid destination fingerprint: %s',
  (destinationId) => {
    expect(() =>
      createMessageOutbox(
        pool,
        queue,
        identity,
        [
          {
            recipientId: 'peer',
            destinationId: destinationId as string,
            deliver: async () => ({ accepted: true, receipt: {} }),
          },
        ],
        outbound,
      ),
    ).toThrow('outbound destination fingerprint required');
  },
);

describe('outbound claim on an empty queue', () => {
  it('asks pg-boss without a transaction and returns nothing', async () => {
    const hasReady = vi.fn().mockResolvedValue(false);
    const fetchMany = vi.fn();
    const empty = { hasReady, fetchMany } as unknown as ApiTransactionalQueuePort;
    const outbox = createMessageOutbox(pool, empty, identity, [], outbound);
    await expect(outbox.claimBatch(64)).resolves.toEqual([]);
    expect(hasReady).toHaveBeenCalledTimes(1);
    expect(hasReady.mock.calls[0]![0]).toMatch(/^agentdb\.message\.outbound\.[0-9a-f]{64}$/);
    // No fetch and no pool checkout: no request context, recovery check or commit.
    expect(fetchMany).not.toHaveBeenCalled();
  });
});
