import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import type { ApiTransactionalQueuePort, RequestIdentity } from '@agentdb/application';
import { createExternalMessageBackend } from '../../packages/database/src/messaging/external.ts';

const identity: RequestIdentity = {
  scope: 'tenant',
  tenantId: 'tenant-a',
  principalId: 'caller-a',
};
const limits = {
  maxConcurrentAdmissions: 4,
  admissionTimeoutMs: 1000,
  retryLimit: 1,
  retryDelaySeconds: 1,
  timeoutMs: 1000,
  maxTtlSeconds: 60,
  retentionSeconds: 60,
  maxPayloadBytes: 4096,
  maxPending: 10,
};

// A fake pool that records the peak number of simultaneously held connections.
function countingPool(rows: number) {
  let active = 0;
  const stats = { peak: 0, connects: 0 };
  const deliveries = Array.from({ length: rows }, (_, i) => ({
    delivery_id: `10000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
    recipient_id: 'peer',
    intent: { contextId: 'ctx' },
    outcome: 'pending',
    receipt: null,
  }));
  const respond = async (sql: string) => {
    if (sql.includes('count(*)')) return [{ count: String(rows) }];
    if (sql.includes('FROM core.message_outbound WHERE recipient_id=$1 AND')) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return deliveries;
    }
    return [{}];
  };
  const pool = {
    options: { connectionTimeoutMillis: 1000 },
    async connect() {
      stats.connects++;
      active++;
      stats.peak = Math.max(stats.peak, active);
      return {
        query: async (sql: string) => ({ rows: await respond(sql) }),
        release: () => {
          active--;
        },
      };
    },
  } as unknown as Pool;
  return { pool, stats };
}

describe('external message listing', () => {
  it('projects a full page without fanning out one pooled transaction per task', async () => {
    const { pool, stats } = countingPool(50);
    const backend = createExternalMessageBackend(
      pool,
      {} as ApiTransactionalQueuePort,
      [
        {
          id: 'peer',
          destinationId: 'a'.repeat(64),
          operations: ['peer.op.v1'],
          validate: (input) => input,
          acceptOrInspect: async () => ({}),
        },
      ],
      limits,
    );
    const page = await backend.list(identity, 'peer', 50);
    expect(page.tasks).toHaveLength(50);
    expect(page.tasks[0]).toMatchObject({
      taskId: '10000000-0000-0000-0000-000000000000',
      contextId: 'ctx',
    });
    // The page and its projections come from one pooled transaction.
    expect(stats.connects).toBe(1);
    expect(stats.peak).toBe(1);
  });
});
