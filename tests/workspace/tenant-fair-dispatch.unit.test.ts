import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { QueueSqlExecutor } from '@agentdb/application';
import {
  FAIR_PRIORITY_FLOOR,
  fairQueuePriority,
} from '../../packages/database/src/queue-delivery/fair-priority.ts';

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

describe('fair priority SQL result', () => {
  const client = (rows: unknown[]) => ({
    query: vi.fn(async () => ({ rows })),
  });

  it('selects the named migration function and returns its non-positive integer', async () => {
    const fake = client([{ priority: -4 }]);
    await expect(
      fairQueuePriority(fake as never, 'core.queue_transaction_fair_priority($1::uuid)', ['d']),
    ).resolves.toBe(-4);
    expect(fake.query).toHaveBeenCalledWith(
      'SELECT core.queue_transaction_fair_priority($1::uuid) AS priority',
      ['d'],
    );
  });

  it.each([[1], [-0.5], [FAIR_PRIORITY_FLOOR - 1], ['-1'], [null]])(
    'rejects %s',
    async (priority) => {
      await expect(
        fairQueuePriority(
          client([{ priority }]) as never,
          'core.queue_admission_fair_priority($1::uuid)',
          ['d'],
        ),
      ).rejects.toMatchObject({ code: 'validation_failed' });
    },
  );
});

/** Migration 000322's priority: -(seconds since 2026-01-01 + 60 * earlier unsettled jobs). */
const agedPriority = (seconds: number, count: number) => -(seconds + 60 * Math.min(count, 10000));
/** Migration 000321's priority, which never aged. */
const unagedPriority = (_seconds: number, count: number) => -Math.min(count, 10000);

type Job = { tenant: number; priority: number; count: number; seq: number; started: boolean };

/** Bound jobs plus pg-boss fetch order (priority DESC, created_on, id). */
function shared(priorityOf: (seconds: number, count: number) => number) {
  const unsettled: Job[] = [];
  let seq = 0;
  return {
    unsettled,
    bind(tenant: number, seconds: number) {
      const count = unsettled.filter((job) => job.tenant === tenant).length;
      const job = {
        tenant,
        priority: priorityOf(seconds, count),
        count,
        seq: seq++,
        started: false,
      };
      unsettled.push(job);
      return job;
    },
    fetch() {
      const ready = unsettled
        .filter((job) => !job.started)
        .sort((a, b) => b.priority - a.priority || a.seq - b.seq);
      if (ready[0]) ready[0].started = true;
      return ready[0];
    },
    settle(job: Job) {
      unsettled.splice(unsettled.indexOf(job), 1);
    },
  };
}

/**
 * Model of migrations 000321/000322 plus pg-boss fetch order: each new job gets the aged
 * priority, fetch takes the best ready job, started jobs stay unsettled until they settle.
 * The run lasts under a minute, so aging does not reorder anything inside it.
 */
describe('fair-share start order model', () => {
  function run(seed: number) {
    let state = seed;
    const random = () => {
      state = (state * 1103515245 + 12345) % 2 ** 31;
      return state / 2 ** 31;
    };
    const tenants = 2 + Math.floor(random() * 4);
    const queue = shared(agedPriority);
    const { unsettled } = queue;
    let tick = 0;
    const now = () => 1000 + Math.floor(tick / 10);
    const bind = (tenant: number) => queue.bind(tenant, now());
    const fetch = () => queue.fetch();
    // Tenant 0 is busy: a large backlog arrives first.
    for (let index = 0; index < 200; index += 1) bind(0);
    for (let step = 0; step < 400; step += 1, tick += 1) {
      const action = random();
      if (action < 0.3) bind(Math.floor(random() * tenants));
      else if (action < 0.4) bind(0);
      else if (action < 0.8) {
        // A light tenant's first job waits behind at most one job of each other tenant.
        const light = 1 + Math.floor(random() * (tenants - 1));
        if (unsettled.some((job) => job.tenant === light)) continue;
        const job = bind(light);
        expect(job.count).toBe(0);
        let before = 0;
        while (!job.started) {
          expect(fetch()).toBeDefined();
          if (!job.started) before += 1;
        }
        expect(before).toBeLessThanOrEqual(tenants - 1);
      } else {
        fetch();
        const started = unsettled.filter((job) => job.started);
        const done = started[Math.floor(random() * started.length)];
        if (done) queue.settle(done);
      }
      // Invariant: at most m+1 unsettled jobs of a tenant were bound with count <= m.
      for (let tenant = 0; tenant < tenants; tenant += 1) {
        const counts = unsettled
          .filter((job) => job.tenant === tenant)
          .map((job) => job.count)
          .sort((a, b) => a - b);
        counts.forEach((count, index) => expect(count).toBeGreaterThanOrEqual(index));
      }
    }
    // Nothing is lost: every bound job still starts.
    while (fetch());
    expect(unsettled.every((job) => job.started)).toBe(true);
  }

  it.each([1, 2, 3, 42, 1234, 99991])('keeps the bound for seed %i', (seed) => run(seed));
});

/**
 * Review finding: under 000321 a busy tenant's old job kept the low priority it was bound
 * with, while later jobs, its own included once its backlog shrank, were bound higher. One
 * worker starts one job a second; each second the light tenant binds one job, and the busy
 * tenant binds one more once its backlog is down to two jobs. The worker never idles.
 */
describe("aging: a busy tenant's old job cannot starve", () => {
  const BACKLOG = 50;
  function simulate(priorityOf: (seconds: number, count: number) => number, seconds: number) {
    const queue = shared(priorityOf);
    const backlog = Array.from({ length: BACKLOG }, () => queue.bind(0, 0));
    const last = backlog[BACKLOG - 1]!;
    for (let second = 1; second <= seconds; second += 1) {
      queue.bind(1, second);
      if (queue.unsettled.filter((job) => job.tenant === 0).length <= 2) queue.bind(0, second);
      const started = queue.fetch();
      // A started job settles before the next second.
      if (started) queue.settle(started);
      if (last.started) return second;
    }
    return undefined;
  }

  it('starves the oldest backlog job without aging (000321)', () => {
    expect(simulate(unagedPriority, 20_000)).toBeUndefined();
  });

  it('starts it once newer binds sort behind it (000322)', () => {
    const started = simulate(agedPriority, 20_000);
    expect(started).toBeDefined();
    // Bound at second 0 with 49 earlier jobs: every job bound after second 60 * 49 sorts
    // behind it, so it starts within that window plus the jobs bound before it ended.
    expect(started!).toBeLessThanOrEqual(60 * (BACKLOG - 1) + 2 * BACKLOG);
  });
});
