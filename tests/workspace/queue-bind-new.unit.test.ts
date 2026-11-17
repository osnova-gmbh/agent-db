import type { PoolClient } from 'pg';
import type { ApiTransactionalQueuePort } from '@agentdb/application';
import { describe, expect, it, vi } from 'vitest';
import {
  assumeQueueRole,
  bindNewQueueDispatches,
} from '../../packages/database/src/queue-delivery/bind-new.ts';

const workQueue = 'agentdb.work.example';
const actionQueue = 'agentdb.action.dispatch';
const timerQueue = 'agentdb.timer';
const jobIds = new Map([
  [workQueue, 'work-job'],
  [actionQueue, 'action-job'],
  [timerQueue, 'timer-job'],
]);
const successOrder = [
  'targets',
  'fence',
  `ensure:${workQueue}`,
  `send:${workQueue}`,
  'bind:work',
  `ensure:${actionQueue}`,
  `send:${actionQueue}`,
  'bind:action',
  `ensure:${timerQueue}`,
  `send:${timerQueue}`,
  'bind:timer',
  'cancellations',
  'lock:review',
  'cancel:review',
  'finish:review',
];

function bindingFixture(failAt?: string) {
  const events: string[] = [];
  const failure = new Error('injected queue failure');
  const record = (event: string) => {
    events.push(event);
    if (event === failAt) throw failure;
  };
  const cancellations = [{ jobId: 'review-job', queueName: 'agentdb.action.review.tenant' }];
  const targets = {
    dispatches: [
      {
        dispatchId: 'dispatch',
        queueName: workQueue,
        businessKey: 'work-key',
        retryLimit: 4,
        retryDelay: 11,
        startAfter: '2030-01-01T00:00:00Z',
      },
    ],
    actions: [
      {
        tenantId: 'tenant',
        actionId: 'action',
        kind: 'dispatch',
        transitionVersion: '9',
        queueName: actionQueue,
        businessKey: 'action-key',
        retryLimit: 2,
        retryDelay: 60,
      },
    ],
    timers: [
      {
        tenantId: 'tenant',
        timerId: 'timer',
        waitId: 'wait',
        queueName: timerQueue,
        startAfter: '2030-02-01T00:00:00Z',
      },
    ],
    reviewCancellations: null,
  };
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    if (sql.startsWith('SET LOCAL ROLE ') || sql === 'SET LOCAL search_path = pg_catalog, pgboss') {
      return { rows: [] };
    }
    if (sql.startsWith('WITH dispatch_targets AS MATERIALIZED')) {
      record('targets');
      return { rows: [{ targets }] };
    }
    if (sql === 'SELECT core.queue_require_recovery_active()') {
      record('fence');
      return { rows: [] };
    }
    if (sql === 'SELECT test_queue_send($1)') {
      expect(jobIds.has(String(values[0]))).toBe(true);
      return { rows: [] };
    }
    if (sql.startsWith('SELECT core.queue_bind_transaction_job(')) {
      record('bind:work');
      expect(values).toEqual(['dispatch', 'work-job']);
      return { rows: [] };
    }
    if (sql.startsWith('SELECT core.queue_bind_action_job(')) {
      record('bind:action');
      expect(values).toEqual(['tenant', 'action', 'dispatch', '9', 'action-job']);
      return { rows: [] };
    }
    if (sql.startsWith('SELECT core.queue_bind_timer_job(')) {
      record('bind:timer');
      expect(values).toEqual(['tenant', 'timer', 'timer-job']);
      return { rows: [] };
    }
    if (sql === 'SELECT core.queue_action_review_cancellations() AS targets') {
      record('cancellations');
      return { rows: [{ targets: cancellations }] };
    }
    if (sql === 'SELECT state FROM pgboss.job WHERE id=$1::uuid AND name=$2 FOR UPDATE') {
      record('lock:review');
      expect(values).toEqual(['review-job', 'agentdb.action.review.tenant']);
      return { rows: [{ state: 'active' }] };
    }
    if (sql === 'SELECT core.queue_finish_action_review_cancellation($1::uuid)') {
      record('finish:review');
      expect(values).toEqual(['review-job']);
      return { rows: [] };
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const client = { query } as unknown as PoolClient;
  const queue = {
    capability: 'api-transactional-queue',
    start: vi.fn(async () => undefined),
    ensureQueue: vi.fn(async (name: string) => {
      record(`ensure:${name}`);
    }),
    send: vi.fn<ApiTransactionalQueuePort['send']>(async (name, _data, _policy, db) => {
      record(`send:${name}`);
      await db.executeSql('SELECT test_queue_send($1)', [name]);
      const id = jobIds.get(name);
      if (!id) throw new Error(`Unexpected queue: ${name}`);
      return id;
    }),
    fetch: vi.fn(async () => undefined),
    touch: vi.fn(async () => 1),
    complete: vi.fn(async () => 1),
    fail: vi.fn(async () => 1),
    cancel: vi.fn<ApiTransactionalQueuePort['cancel']>(async (name, id) => {
      record('cancel:review');
      expect([name, id]).toEqual(['agentdb.action.review.tenant', 'review-job']);
      return 1;
    }),
    schedule: vi.fn(async () => undefined),
  } satisfies ApiTransactionalQueuePort;
  return { client, queue, query, events, failure };
}

describe('transaction target bundle binding', () => {
  it('binds mixed work, action and timer jobs before discovering review cancellations', async () => {
    const fixture = bindingFixture();
    expect(await bindNewQueueDispatches(fixture.client, fixture.queue, 'agentdb_queue_api')).toBe(
      3,
    );
    expect(fixture.events).toEqual(successOrder);
    expect(fixture.query).toHaveBeenCalledWith(
      expect.stringMatching(/^WITH dispatch_targets AS MATERIALIZED/),
      [true],
    );
    expect(
      fixture.queue.send.mock.calls.map(([name, data, policy]) => ({ name, data, policy })),
    ).toEqual([
      {
        name: workQueue,
        data: { dispatchId: 'dispatch', businessKey: 'work-key' },
        policy: { retryLimit: 4, retryDelay: 11, startAfter: '2030-01-01T00:00:00Z' },
      },
      {
        name: actionQueue,
        data: {
          tenantId: 'tenant',
          actionId: 'action',
          kind: 'dispatch',
          transitionVersion: '9',
          businessKey: 'action-key',
        },
        policy: { retryLimit: 2, retryDelay: 60 },
      },
      {
        name: timerQueue,
        data: { tenantId: 'tenant', timerId: 'timer', waitId: 'wait' },
        policy: { retryLimit: 3, retryDelay: 60, startAfter: '2030-02-01T00:00:00Z' },
      },
    ]);
  });

  it('binds coordinator work without requesting API-only review cancellations', async () => {
    const fixture = bindingFixture();
    expect(
      await bindNewQueueDispatches(fixture.client, fixture.queue, 'agentdb_queue_coordinator'),
    ).toBe(3);
    expect(fixture.events).toEqual(successOrder.slice(0, successOrder.indexOf('cancellations')));
    expect(fixture.query).toHaveBeenCalledWith(
      expect.stringMatching(/^WITH dispatch_targets AS MATERIALIZED/),
      [false],
    );
    expect(fixture.queue.cancel).not.toHaveBeenCalled();
  });

  it.each([
    `send:${workQueue}`,
    'bind:work',
    `send:${actionQueue}`,
    'bind:action',
    `send:${timerQueue}`,
    'bind:timer',
    'cancel:review',
  ])('propagates failure at %s and stops later queue operations', async (failAt) => {
    const fixture = bindingFixture(failAt);
    await expect(
      bindNewQueueDispatches(fixture.client, fixture.queue, 'agentdb_queue_api'),
    ).rejects.toBe(fixture.failure);
    expect(fixture.events).toEqual(successOrder.slice(0, successOrder.indexOf(failAt) + 1));
  });

  it('keeps a stale review cancellation unfinished', async () => {
    const fixture = bindingFixture();
    fixture.queue.cancel.mockResolvedValueOnce(0);
    await expect(
      bindNewQueueDispatches(fixture.client, fixture.queue, 'agentdb_queue_api'),
    ).rejects.toMatchObject({ code: 'stale_attempt' });
    expect(fixture.events).toEqual(successOrder.slice(0, successOrder.indexOf('cancel:review')));
  });
});

describe('transaction-local queue role', () => {
  it.each(['agentdb_queue_api', 'agentdb_queue_coordinator'] as const)(
    'sets %s and its search path in one query',
    async (role) => {
      const query = vi.fn(async () => [{ rows: [] }, { rows: [] }]);
      const client = { query } as unknown as PoolClient;
      await assumeQueueRole(client, role);
      expect(query).toHaveBeenCalledTimes(1);
      expect(query).toHaveBeenCalledWith(
        `SET LOCAL ROLE ${role}; SET LOCAL search_path = pg_catalog, pgboss`,
      );
    },
  );

  it('propagates a failed role or search-path change', async () => {
    const failure = new Error('queue role setup failed');
    const query = vi.fn().mockRejectedValueOnce(failure);
    const client = { query } as unknown as PoolClient;
    await expect(assumeQueueRole(client, 'agentdb_queue_api')).rejects.toBe(failure);
    expect(query).toHaveBeenCalledTimes(1);
  });
});
