import pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { RequestIdentity } from '@agentdb/contracts';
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
      expect(statements.at(-1)).toBe('COMMIT');
      expect(statements).not.toContain('ROLLBACK');
      expect(release).toHaveBeenCalledOnce();
      expect(release).toHaveBeenCalledWith(true);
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
