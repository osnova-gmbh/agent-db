import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { QueueSqlExecutor } from '@agentdb/application';

const { sent, inserted } = vi.hoisted(() => ({
  sent: [] as Array<{ name: string; options: Record<string, unknown> }>,
  inserted: [] as Array<{ name: string; jobs: Array<Record<string, unknown>> }>,
}));
vi.mock('../../packages/queue-pgboss/node_modules/pg-boss/dist/index.js', () => ({
  PgBoss: class {
    on() {}
    async start() {}
    async send(name: string, _data: unknown, options: Record<string, unknown>) {
      sent.push({ name, options });
      return 'job-1';
    }
    async insert(name: string, jobs: Array<Record<string, unknown>>) {
      inserted.push({ name, jobs });
      return jobs.map((job) => job['id']);
    }
  },
}));
const { createPgBossAdapters, sendPriority } = await import(
  '../../packages/queue-pgboss/src/internal/adapter.ts'
);

const db: QueueSqlExecutor = { executeSql: async () => ({ rows: [] }) };
const connection = { host: '127.0.0.1', port: 1, database: 'x', user: 'x', password: 'x' };

describe('pg-boss priority passthrough', () => {
  it('validates the priority as a pg-boss integer', () => {
    expect(sendPriority(undefined)).toEqual({});
    expect(sendPriority(0)).toEqual({ priority: 0 });
    expect(sendPriority(-42)).toEqual({ priority: -42 });
    for (const bad of [1.5, Number.NaN, 2 ** 31, -(2 ** 31) - 1, Number.MAX_SAFE_INTEGER + 2])
      expect(() => sendPriority(bad)).toThrow('invalid queue priority');
  });

  it('passes priority to send and to every job of sendMany, and omits it when absent', async () => {
    sent.length = 0;
    inserted.length = 0;
    const queue = createPgBossAdapters(connection).createTransactionalApiQueue();
    // The adapter checks payloads against the queue payload contract before any write.
    const timer = () => ({ tenantId: randomUUID(), timerId: randomUUID(), waitId: randomUUID() });
    await queue.send('agentdb.timer', timer(), { retryLimit: 1, retryDelay: 2, priority: -7 }, db);
    await queue.send('agentdb.timer', timer(), { retryLimit: 1, retryDelay: 2 }, db);
    await queue.sendMany(
      'agentdb.timer',
      [
        { id: 'a', data: timer() },
        { id: 'b', data: timer() },
      ],
      { retryLimit: 1, retryDelay: 2, priority: -3 },
      db,
    );
    expect(sent[0]?.options).toMatchObject({ retryLimit: 1, retryDelay: 2, priority: -7 });
    expect(sent[1]?.options).not.toHaveProperty('priority');
    expect(inserted[0]?.jobs.map((job) => job['priority'])).toEqual([-3, -3]);
    await expect(
      queue.send('agentdb.timer', timer(), { retryLimit: 1, retryDelay: 2, priority: 0.5 }, db),
    ).rejects.toThrow('invalid queue priority');
  });
});
