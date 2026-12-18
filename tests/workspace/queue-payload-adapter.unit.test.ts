import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { QueueSqlExecutor } from '@agentdb/application';

// The pg-boss adapter checks every payload before it reaches pg-boss's shared tables.
const { writes, createdQueues, updatedQueues, sendOptions, insertJobs, existingQueues } =
  vi.hoisted(() => ({
    writes: [] as string[],
    createdQueues: [] as { name: string; options?: Record<string, unknown> }[],
    updatedQueues: [] as { name: string; options?: Record<string, unknown> }[],
    sendOptions: [] as { name: string; options?: Record<string, unknown> }[],
    insertJobs: [] as { name: string; jobs: Record<string, unknown>[] }[],
    existingQueues: new Map<string, { policy?: string; deleteAfterSeconds?: number }>(),
  }));
vi.mock('../../packages/queue-pgboss/node_modules/pg-boss/dist/index.js', () => ({
  PgBoss: class {
    on() {}
    async start() {}
    async getQueue(name: string) {
      return existingQueues.get(name) ?? null;
    }
    async createQueue(name: string, options?: Record<string, unknown>) {
      createdQueues.push({ name, options });
      existingQueues.set(name, {
        ...(typeof options?.['policy'] === 'string' ? { policy: options['policy'] } : {}),
        ...(typeof options?.['deleteAfterSeconds'] === 'number'
          ? { deleteAfterSeconds: options['deleteAfterSeconds'] }
          : {}),
      });
    }
    async updateQueue(name: string, options?: Record<string, unknown>) {
      updatedQueues.push({ name, options });
      const prev = existingQueues.get(name) ?? {};
      existingQueues.set(name, {
        ...prev,
        ...(typeof options?.['deleteAfterSeconds'] === 'number'
          ? { deleteAfterSeconds: options['deleteAfterSeconds'] }
          : {}),
      });
    }
    async send(name: string, _data: unknown, options?: Record<string, unknown>) {
      writes.push(`send:${name}`);
      sendOptions.push({ name, options });
      return 'job-1';
    }
    async insert(name: string, jobs: Record<string, unknown>[]) {
      writes.push(`insert:${name}`);
      insertJobs.push({ name, jobs });
      return jobs.map((_, index) => String(index));
    }
    async schedule(name: string, _cron: string, _data: unknown, options?: Record<string, unknown>) {
      writes.push(`schedule:${name}`);
      sendOptions.push({ name, options });
    }
  },
}));
const { COMPLETED_JOB_RETENTION_SECONDS, createPgBossAdapters } = await import(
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

  it('sets 15-minute (900s) completed job retention on new and existing queues and jobs', async () => {
    expect(COMPLETED_JOB_RETENTION_SECONDS).toBe(900);
    createdQueues.length = 0;
    updatedQueues.length = 0;
    sendOptions.length = 0;
    insertJobs.length = 0;
    existingQueues.clear();

    const freshAdapters = createPgBossAdapters(connection);
    const freshApi = freshAdapters.createTransactionalApiQueue();
    const newQueue = `agentdb.work.${randomUUID()}`;
    await freshApi.ensureQueue(newQueue);
    expect(createdQueues.find((q) => q.name === newQueue)?.options).toMatchObject({
      deleteAfterSeconds: 900,
    });

    const legacyQueue = `agentdb.work.${randomUUID()}`;
    existingQueues.set(legacyQueue, { deleteAfterSeconds: 604800 });
    await freshApi.ensureQueue(legacyQueue);
    expect(updatedQueues.find((q) => q.name === legacyQueue)?.options).toEqual({
      deleteAfterSeconds: 900,
    });

    await freshApi.send(newQueue, dispatch(), policy, db);
    expect(sendOptions.at(-1)?.options).toMatchObject({ deleteAfterSeconds: 900 });

    await freshApi.sendMany(newQueue, [{ id: randomUUID(), data: dispatch() }], policy, db);
    expect(insertJobs.at(-1)?.jobs[0]).toMatchObject({ deleteAfterSeconds: 900 });
  });
});
