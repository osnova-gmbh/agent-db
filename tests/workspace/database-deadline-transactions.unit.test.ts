import pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { RequestIdentity } from '@agentdb/contracts';
import type { ApiTransactionalQueuePort } from '@agentdb/application';
import { claimQueueWork } from '../../packages/database/src/queue-delivery/claim.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/unit-of-work.ts';
import { withQueueTransaction } from '../../packages/database/src/queue-delivery/transaction.ts';

const identity: RequestIdentity = {
  scope: 'tenant',
  tenantId: '22222222-2222-4222-8222-222222222222',
  principalId: '33333333-3333-4333-8333-333333333333',
  requestId: '44444444-4444-4444-8444-444444444444',
  correlationId: '55555555-5555-4555-8555-555555555555',
};

describe('deadline classification across raw transaction boundaries', () => {
  it('preserves a recovery-freeze rejection at the queue transaction boundary', async () => {
    const statements: string[] = [];
    const work = vi.fn();
    const release = vi.fn();
    const pool = {
      connect: async () => ({
        query: async (sql: string) => {
          statements.push(sql);
          if (sql === 'SELECT core.queue_require_recovery_active()') {
            throw Object.assign(new Error('permission_denied'), {
              code: 'P0001',
              detail: 'recovery freeze',
            });
          }
          return { rows: [] };
        },
        release,
      }),
    } as unknown as pg.Pool;
    await expect(withQueueTransaction(pool, identity, work)).rejects.toMatchObject({
      code: 'permission_denied',
      detail: 'recovery freeze',
    });
    expect(work).not.toHaveBeenCalled();
    expect(statements.at(-1)).toBe('ROLLBACK');
    expect(release).toHaveBeenCalledOnce();
  });

  it.each(['request', 'queue'] as const)(
    'keeps %s COMMIT response deadlines nonretryable',
    async (boundary) => {
      const statements: string[] = [];
      const release = vi.fn();
      const pool = {
        connect: async () => ({
          query: async (sql: string) => {
            statements.push(sql);
            if (sql === 'COMMIT') throw new Error('Query read timeout');
            if (sql === 'ROLLBACK') throw new Error('Connection lost');
            return { rows: [] };
          },
          release,
        }),
      } as unknown as pg.Pool;
      const work =
        boundary === 'request'
          ? createApiRequestUnitOfWork(pool).run(identity, async () => 'unconfirmed')
          : withQueueTransaction(pool, identity, async () => 'unconfirmed');
      await expect(work).rejects.toMatchObject({
        code: 'database_response_timeout',
        retryable: false,
      });
      expect(statements.slice(-2)).toEqual(['COMMIT', 'ROLLBACK']);
      expect(release).toHaveBeenCalledOnce();
    },
  );

  it('normalizes confirmed raw queue statement cancellation after rollback', async () => {
    const statements: string[] = [];
    const pool = {
      connect: async () => ({
        query: async (sql: string) => {
          statements.push(sql);
          if (sql === 'SELECT queue_mutation()')
            throw Object.assign(new Error('canceling statement due to statement timeout'), {
              code: '57014',
            });
          return { rows: [] };
        },
        release: vi.fn(),
      }),
    } as unknown as pg.Pool;
    await expect(
      withQueueTransaction(pool, identity, async ({ db }) =>
        db.executeSql('SELECT queue_mutation()'),
      ),
    ).rejects.toMatchObject({ code: 'database_timeout', retryable: true });
    expect(statements.at(-1)).toBe('ROLLBACK');
    expect(statements).not.toContain('COMMIT');
  });
});

describe('empty queue transaction completion', () => {
  it.each([
    { label: 'default undefined result', result: undefined, options: {}, completion: 'COMMIT' },
    {
      label: 'opt-in undefined result',
      result: undefined,
      options: { rollbackWhenEmpty: true },
      completion: 'ROLLBACK',
    },
    {
      label: 'opt-in null result',
      result: null,
      options: { rollbackWhenEmpty: true },
      completion: 'COMMIT',
    },
    {
      label: 'opt-in successful result',
      result: { attemptId: 'attempt' },
      options: { rollbackWhenEmpty: true },
      completion: 'COMMIT',
    },
  ])('uses $completion for $label', async ({ result, options, completion }) => {
    const statements: string[] = [];
    const release = vi.fn();
    const pool = {
      connect: async () => ({
        query: async (sql: string) => {
          statements.push(sql);
          return { rows: [] };
        },
        release,
      }),
    } as unknown as pg.Pool;
    expect(await withQueueTransaction(pool, identity, async () => result, options)).toEqual(result);
    expect(statements.at(-1)).toBe(completion);
    expect(release).toHaveBeenCalledOnce();
  });

  it('does not return an empty result when rollback fails', async () => {
    const release = vi.fn();
    const pool = {
      connect: async () => ({
        query: async (sql: string) => {
          if (sql === 'ROLLBACK') throw new Error('Query read timeout');
          return { rows: [] };
        },
        release,
      }),
    } as unknown as pg.Pool;
    await expect(
      withQueueTransaction(pool, identity, async () => undefined, { rollbackWhenEmpty: true }),
    ).rejects.toMatchObject({ code: 'database_response_timeout', retryable: false });
    expect(release).toHaveBeenCalledOnce();
  });

  it.each(['empty', 'replay', 'new'] as const)(
    'preserves the completion boundary for an actual %s claim',
    async (kind) => {
      const statements: string[] = [];
      const claimed = { attemptId: 'attempt' };
      const query = vi.fn(async (sql: string) => {
        statements.push(sql);
        if (sql.includes('core.worker_queue_names')) return { rows: [{ names: ['worker-queue'] }] };
        if (sql.includes('core.queue_replay_claim'))
          return { rows: [{ claim: kind === 'replay' ? claimed : null }] };
        if (sql.includes('core.queue_claim_delivery')) return { rows: [{ claim: claimed }] };
        if (sql.includes('AS "expirationDeadline"'))
          return {
            rows: [
              {
                expirationDeadline: new Date(Date.now() + 60_000),
                heartbeatDeadline: null,
                live: true,
              },
            ],
          };
        if (sql.includes('SELECT clock_timestamp()')) return { rows: [{ live: true }] };
        return { rows: [] };
      });
      const pool = { connect: async () => ({ query, release: vi.fn() }) } as unknown as pg.Pool;
      const queue = {
        ensureQueue: vi.fn(async () => undefined),
        fetch: vi.fn(async () =>
          kind === 'new'
            ? {
                id: 'job',
                retryCount: 0,
                data: { dispatchId: '88888888-8888-4888-8888-888888888888' },
              }
            : undefined,
        ),
      } as unknown as ApiTransactionalQueuePort;
      const result = await claimQueueWork(
        pool,
        queue,
        {
          scope: 'worker',
          principalId: identity.principalId,
          requestId: identity.requestId,
          correlationId: identity.correlationId,
        },
        '77777777-7777-4777-8777-777777777777',
        'claim-key',
      );
      expect(result).toEqual(kind === 'empty' ? undefined : claimed);
      expect(statements.at(-1)).toBe(kind === 'empty' ? 'ROLLBACK' : 'COMMIT');
      expect(statements.some((sql) => sql.includes('core.begin_request'))).toBe(true);
      expect(statements).toContain('SELECT core.queue_require_recovery_active()');
      expect(queue.fetch).toHaveBeenCalledTimes(kind === 'replay' ? 0 : 1);
    },
  );
});
