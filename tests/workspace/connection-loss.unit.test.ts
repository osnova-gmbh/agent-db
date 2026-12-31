import { EventEmitter } from 'node:events';
import type { Pool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import {
  connectGuarded,
  guardCheckedOutClient,
  hasUnknownQueryOutcome,
} from '../../packages/database/src/connection-recovery.ts';
import { withQueueTransaction } from '../../packages/database/src/queue-delivery/transaction.ts';
import {
  CommandError,
  postgresConnectionLost,
  postgresRequestFailure,
} from '../../packages/database/src/sql.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/unit-of-work.ts';
import { hostErrorClass } from '../../services/agentdb/src/message-host-metrics.ts';
import { statusFor } from '../../services/api/src/errors.ts';

const identity = {
  scope: 'platform' as const,
  principalId: '11111111-1111-4111-8111-111111111111',
  requestId: '22222222-2222-4222-8222-222222222222',
  correlationId: '33333333-3333-4333-8333-333333333333',
};

const severed = [
  Object.assign(new Error('terminating connection due to administrator command'), {
    code: '57P01',
  }),
  Object.assign(new Error('the database system is shutting down'), { code: '57P02' }),
  Object.assign(new Error('connection failure'), { code: '08006' }),
  Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }),
  Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }),
  new Error('Connection terminated unexpectedly'),
  new Error('Client has encountered a connection error and is not queryable'),
];

describe('a severed PostgreSQL connection', () => {
  it('is an unknown outcome (504, reconcile by replay), never an internal error', () => {
    for (const error of severed) {
      expect(postgresConnectionLost(error), error.message).toBe(true);
      expect(hasUnknownQueryOutcome(error), error.message).toBe(true);
      const classified = postgresRequestFailure(error);
      expect(classified).toBeInstanceOf(CommandError);
      expect(classified).toMatchObject({ code: 'database_response_timeout', retryable: false });
      expect(statusFor(classified!.code)).toBe(504);
      expect(hostErrorClass(classified)).toBe('database');
    }
  });

  it('leaves confirmed server failures and caller errors classified as before', () => {
    for (const error of [
      Object.assign(new Error('deadlock detected'), { code: '40P01' }),
      Object.assign(new Error('invalid input syntax'), { code: '22P02' }),
      Object.assign(new Error('duplicate key'), { code: '23505' }),
      new Error('ordinary error'),
      undefined,
    ]) {
      expect(postgresConnectionLost(error)).toBe(false);
    }
    expect(postgresRequestFailure({ code: '40P01' })).toMatchObject({ code: 'version_conflict' });
  });

  it('keeps a checked-out client from crashing the process when its stream ends', () => {
    const client = new EventEmitter();
    guardCheckedOutClient(client);
    guardCheckedOutClient(client);
    expect(client.listenerCount('error')).toBe(1);
    expect(() =>
      client.emit('error', new Error('Connection terminated unexpectedly')),
    ).not.toThrow();
    expect(guardCheckedOutClient({ query: vi.fn() })).toEqual({ query: expect.any(Function) });
  });

  it('guards a new client before checkout resolves, for an error in the same read', async () => {
    // pg-pool emits 'connect', drops its idle listener and resolves the checkout; a FATAL
    // 57P01 parsed in the same read is emitted before any continuation can add a listener.
    const pool = new EventEmitter() as EventEmitter & { connect(): Promise<PoolClient> };
    const fatal = Object.assign(new Error('terminating connection due to administrator command'), {
      code: '57P01',
    });
    pool.connect = async () => {
      const client = Object.assign(new EventEmitter(), { query: vi.fn(), release: vi.fn() });
      pool.emit('connect', client);
      expect(() => client.emit('error', fatal)).not.toThrow();
      return client as unknown as PoolClient;
    };
    const client = await connectGuarded(pool as unknown as Pool);
    expect((client as unknown as EventEmitter).listenerCount('error')).toBe(1);
    await connectGuarded(pool as unknown as Pool);
    expect(pool.listenerCount('connect')).toBe(1);
  });

  for (const [name, run] of [
    ['API request', (pool: Pool) => createApiRequestUnitOfWork(pool).run(identity, async () => 1)],
    ['worker delivery', (pool: Pool) => withQueueTransaction(pool, identity, async () => 1)],
  ] as const) {
    it(`discards the ${name} connection without a rollback and guards its error event`, async () => {
      const emitter = new EventEmitter();
      const query = vi.fn(async (sql: string) => {
        if (sql === 'COMMIT') {
          emitter.emit('error', new Error('Connection terminated unexpectedly'));
          throw new Error('Connection terminated unexpectedly');
        }
        return { rows: [] };
      });
      const release = vi.fn();
      const client = Object.assign(emitter, { query, release }) as unknown as PoolClient;
      const pool = { connect: async () => client } as unknown as Pool;
      await expect(run(pool)).rejects.toMatchObject({ code: 'database_response_timeout' });
      expect(release).toHaveBeenCalledExactlyOnceWith(true);
      expect(query).not.toHaveBeenCalledWith('ROLLBACK');
    });
  }
});
