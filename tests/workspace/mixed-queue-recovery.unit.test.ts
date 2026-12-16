import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import type { ApiTransactionalQueuePort, RequestIdentity } from '@agentdb/application';
import { parseClaimWorkRequest } from '@agentdb/contracts';
import { claimQueueWork } from '../../packages/database/src/queue-delivery/claim.js';

const poolId = '10000000-0000-4000-8000-000000000001';
const queueName = `agentdb.work.${poolId}`;
const worker: RequestIdentity = {
  scope: 'worker',
  principalId: '10000000-0000-4000-8000-000000000002',
  requestId: '10000000-0000-4000-8000-000000000003',
  correlationId: '10000000-0000-4000-8000-000000000004',
};

// Synthetic transport order only: operator holds are deliberately external
// annotations, not invented core fields or a new invoice eligibility policy.
function fixture(options: { member?: boolean; live?: boolean; refuseBinding?: boolean } = {}): {
  items: Array<{ dispatchId: string; operatorHold: boolean }>;
  pool: Pool;
  queue: ApiTransactionalQueuePort;
  query: (sql: string, values?: unknown[]) => Promise<unknown>;
  release: () => void;
} {
  const items = [
    { dispatchId: '20000000-0000-4000-8000-000000000001', operatorHold: true },
    { dispatchId: '20000000-0000-4000-8000-000000000002', operatorHold: true },
    { dispatchId: '20000000-0000-4000-8000-000000000003', operatorHold: false },
  ];
  let next = 0;
  let receipt: unknown = null;
  const query = vi.fn(async (sql: string, values?: unknown[]) => {
    if (sql.includes('worker_queue_names')) {
      if (options.member === false) throw new Error('permission_denied');
      return { rows: [{ names: [queueName] }] };
    }
    if (sql.includes('queue_replay_claim')) return { rows: [{ claim: receipt }] };
    if (sql.includes('FROM pgboss.job')) {
      return { rows: [{ live: true, expirationDeadline: '2099-01-01', heartbeatDeadline: null }] };
    }
    if (sql.includes('queue_claim_delivery')) {
      if (options.refuseBinding) throw new Error('stale_attempt');
      receipt = { dispatchId: values![0], attemptId: 'synthetic-attempt' };
      return { rows: [{ claim: receipt }] };
    }
    if (sql.includes('AS live')) return { rows: [{ live: options.live !== false }] };
    return { rows: [] };
  });
  const release = vi.fn();
  const pool = { connect: vi.fn(async () => ({ query, release })) } as unknown as Pool;
  const queue: ApiTransactionalQueuePort = {
    capability: 'api-transactional-queue',
    start: vi.fn(),
    ensureQueue: vi.fn(),
    send: vi.fn(),
    fetch: vi.fn(async () => {
      const item = items[next++];
      return item && { id: item.dispatchId, retryCount: 0, data: { dispatchId: item.dispatchId } };
    }),
    sendMany: vi.fn(),
    fetchMany: vi.fn(),
    completeMany: vi.fn(),
    touch: vi.fn(),
    complete: vi.fn(),
    fail: vi.fn(),
    cancel: vi.fn(),
    schedule: vi.fn(),
  };
  return { items, pool, queue, query, release };
}

describe('mixed stopped replay pool recovery boundary', () => {
  it('one ordinary poll claims the first held item, not the later eligible invoice', async () => {
    const f = fixture();
    const result = await claimQueueWork(f.pool, f.queue, worker, poolId, 'one-poll');
    expect(result).toMatchObject({ dispatchId: f.items[0]!.dispatchId });
    expect(f.queue.fetch).toHaveBeenCalledOnce();
    expect(f.queue.fetch).toHaveBeenCalledWith(queueName, expect.anything());
    expect(f.items.map((item) => item.operatorHold)).toEqual([true, true, false]);
    expect(f.query).toHaveBeenCalledWith('COMMIT');
    expect(f.queue.cancel).not.toHaveBeenCalled();
    expect(f.queue.fail).not.toHaveBeenCalled();
  });

  it('replaying the same claim key cannot advance past the holds', async () => {
    const f = fixture();
    const first = await claimQueueWork(f.pool, f.queue, worker, poolId, 'same');
    expect(await claimQueueWork(f.pool, f.queue, worker, poolId, 'same')).toEqual(first);
    expect(f.queue.fetch).toHaveBeenCalledOnce();
  });

  it.each(['processingId', 'dispatchId', 'installationId', 'skip', 'exclude', 'eligibleOnly'])(
    'rejects worker-controlled %s before it can select or skip work',
    (key) => {
      expect(() => parseClaimWorkRequest({ poolId, [key]: poolId })).toThrow();
    },
  );

  it('refuses tenant callers before connecting to the queue', async () => {
    const f = fixture();
    await expect(
      claimQueueWork(f.pool, f.queue, { ...worker, scope: 'tenant' }, poolId, 'tenant'),
    ).rejects.toThrow('permission_denied');
    expect(f.pool.connect).not.toHaveBeenCalled();
  });

  it('checks pool membership before any fetch', async () => {
    const f = fixture({ member: false });
    await expect(claimQueueWork(f.pool, f.queue, worker, poolId, 'denied')).rejects.toThrow(
      'permission_denied',
    );
    expect(f.queue.fetch).not.toHaveBeenCalled();
    expect(f.query).toHaveBeenCalledWith('ROLLBACK');
  });

  it.each([{ live: false }, { refuseBinding: true }])(
    'rolls back a fenced delivery without trying the next job: %j',
    async (options) => {
      const f = fixture(options);
      await expect(claimQueueWork(f.pool, f.queue, worker, poolId, 'fenced')).rejects.toThrow();
      expect(f.queue.fetch).toHaveBeenCalledOnce();
      expect(f.query).toHaveBeenCalledWith('ROLLBACK');
      expect(f.query).not.toHaveBeenCalledWith('COMMIT');
      expect(f.queue.cancel).not.toHaveBeenCalled();
    },
  );
});
