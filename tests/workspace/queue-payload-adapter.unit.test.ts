import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { QueueSqlExecutor } from '@agentdb/application';

// The pg-boss adapter checks every payload before it reaches pg-boss's shared tables.
const { writes } = vi.hoisted(() => ({ writes: [] as string[] }));
vi.mock('../../packages/queue-pgboss/node_modules/pg-boss/dist/index.js', () => ({
  PgBoss: class {
    on() {}
    async start() {}
    async createQueue() {}
    async send(name: string) {
      writes.push(`send:${name}`);
      return 'job-1';
    }
    async insert(name: string, jobs: unknown[]) {
      writes.push(`insert:${name}`);
      return jobs.map((_, index) => String(index));
    }
    async schedule(name: string) {
      writes.push(`schedule:${name}`);
    }
  },
}));
const { createPgBossAdapters } = await import(
  '../../packages/queue-pgboss/src/internal/adapter.ts'
);

const db: QueueSqlExecutor = { executeSql: async () => ({ rows: [] }) };
const connection = { host: '127.0.0.1', port: 1, database: 'x', user: 'x', password: 'x' };
const policy = { retryLimit: 1, retryDelay: 2 };
const workQueue = `agentdb.work.${randomUUID()}`;
const dispatch = () => ({ dispatchId: randomUUID(), businessKey: `work:${randomUUID()}` });

describe('pg-boss adapter payload contract at runtime', () => {
  const adapters = createPgBossAdapters(connection);
  const api = adapters.createTransactionalApiQueue();

  it('writes an id-only payload', async () => {
    writes.length = 0;
    await api.send(workQueue, dispatch(), policy, db);
    await api.sendMany(workQueue, [{ id: randomUUID(), data: dispatch() }], policy, db);
    expect(writes).toEqual([`send:${workQueue}`, `insert:${workQueue}`]);
  });

  it.each([
    ['an extra content key', { ...dispatch(), prompt: 'summarise the contract' }],
    ['a nested object', { ...dispatch(), businessKey: { text: 'x' } }],
    ['free text in an id field', { dispatchId: 'Dear customer, ...', businessKey: 'work:x' }],
    ['a missing id', { businessKey: `work:${randomUUID()}` }],
  ])('refuses %s before any pg-boss write', async (_name, data) => {
    writes.length = 0;
    await expect(api.send(workQueue, data, policy, db)).rejects.toThrow('queue payload contract');
    await expect(
      api.sendMany(
        workQueue,
        [
          { id: randomUUID(), data: dispatch() },
          { id: 'b', data },
        ],
        policy,
        db,
      ),
    ).rejects.toThrow('queue payload contract');
    await expect(api.schedule(workQueue, '* * * * *', data, 'key', db)).rejects.toThrow(
      'queue payload contract',
    );
    expect(writes).toEqual([]);
  });

  it('refuses a queue that is not pinned, and a coordinator publish with content', async () => {
    writes.length = 0;
    await expect(api.send('agentdb.unpinned', dispatch(), policy, db)).rejects.toThrow(
      'unknown queue',
    );
    const coordinator = adapters.createCoordinatorQueue();
    await expect(
      coordinator.publish({
        queue: workQueue,
        jobId: `agentdb-dispatch-${randomUUID()}`,
        payload: { kind: 'queue.publication', body: 'tenant content' },
      } as never),
    ).rejects.toThrow('queue payload contract');
    expect(writes).toEqual([]);
  });

  it('never echoes the refused value', async () => {
    const secret = `content-${randomUUID()}`;
    const error = await api
      .send(workQueue, { ...dispatch(), note: secret }, policy, db)
      .catch((e: unknown) => e);
    expect(String(error)).not.toContain(secret);
  });
});
