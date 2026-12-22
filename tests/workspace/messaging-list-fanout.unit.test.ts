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

// A fake pool that records the peak number of simultaneously held connections
// and every statement with its parameters.
function countingPool(rows: number) {
  let active = 0;
  const stats = { peak: 0, connects: 0 };
  const statements: { sql: string; values: unknown[] }[] = [];
  const deliveries = Array.from({ length: rows }, (_, i) => ({
    delivery_id: `10000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
    recipient_id: 'peer',
    principal_id: 'caller-a',
    intent: { contextId: 'ctx' },
    outcome: 'pending',
    receipt: null,
  }));
  const respond = async (sql: string) => {
    if (sql.includes('count(*)')) return [{ count: String(rows) }];
    if (sql.includes('SELECT * FROM core.message_outbound')) return deliveries;
    return [{}];
  };
  const pool = {
    options: { connectionTimeoutMillis: 1000 },
    async connect() {
      stats.connects++;
      active++;
      stats.peak = Math.max(stats.peak, active);
      return {
        query: async (sql: string, values: unknown[] = []) => {
          statements.push({ sql, values });
          return { rows: await respond(sql) };
        },
        release: () => {
          active--;
        },
      };
    },
  } as unknown as Pool;
  return { pool, stats, statements };
}

describe('external message listing', () => {
  it('projects a full page without fanning out one pooled transaction per task', async () => {
    const { pool, stats, statements } = countingPool(50);
    const deliveries = (i: number) => `10000000-0000-0000-0000-${String(i).padStart(12, '0')}`;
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
      taskId: deliveries(0),
      contextId: 'ctx',
      state: 'queued',
    });
    // One transaction projects the whole page from the outbox rows.
    expect(stats.connects).toBe(1);
    expect(stats.peak).toBe(1);
    // The recipient grant is checked in that transaction before any row is read,
    // and only the caller's own messages are selected.
    const check = statements.findIndex((s) => s.sql.includes('core.require_message_capability'));
    const select = statements.findIndex((s) =>
      s.sql.includes('SELECT * FROM core.message_outbound'),
    );
    expect(check).toBeGreaterThanOrEqual(0);
    expect(statements[check]!.values).toEqual(['peer', 'read']);
    expect(select).toBeGreaterThan(check);
    expect(statements[select]!.values.slice(0, 3)).toEqual(['tenant-a', 'caller-a', 'peer']);
  });
});
