import pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { RequestIdentity } from '@agentdb/contracts';
import { CommandError, queryOne, queryRows } from '../../packages/database/src/sql.ts';
import { withQueueTransaction } from '../../packages/database/src/queue-delivery/transaction.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/unit-of-work.ts';
import { createAdminHttpServer } from '../../services/api/src/http.ts';

const identity: RequestIdentity = {
  scope: 'tenant',
  tenantId: '22222222-2222-4222-8222-222222222222',
  principalId: '33333333-3333-4333-8333-333333333333',
  requestId: '44444444-4444-4444-8444-444444444444',
  correlationId: '55555555-5555-4555-8555-555555555555',
};

function postgresError(code: string, message = 'internal database message') {
  return Object.assign(new Error(message), { code, detail: 'internal SQL and row details' });
}

describe('rolled-back PostgreSQL transaction conflicts', () => {
  it.each(['40P01', '40001'])(
    'normalizes SQLSTATE %s without exposing SQL details',
    async (code) => {
      await expect(
        queryOne(
          {
            query: async () => {
              throw postgresError(code);
            },
          },
          'SELECT command()',
        ),
      ).rejects.toMatchObject({ code: 'version_conflict', retryable: true, detail: undefined });
      await expect(
        queryRows(
          {
            query: async () => {
              throw postgresError(code);
            },
          },
          'SELECT command()',
        ),
      ).rejects.toMatchObject({ code: 'version_conflict', retryable: true, detail: undefined });
    },
  );

  it.each([
    ['42501', 'permission_denied'],
    ['P0001', 'permission_denied'],
    ['23505', 'idempotency_conflict'],
    ['P0001', 'stale_attempt'],
    ['P0001', 'version_conflict'],
    ['P0001', 'deadlock detected'],
  ])(
    'preserves declared errors without inferring transient SQLSTATE %s (%s)',
    async (sqlstate, message) => {
      await expect(
        queryOne(
          {
            query: async () => {
              throw postgresError(sqlstate, message);
            },
          },
          'SELECT command()',
        ),
      ).rejects.toMatchObject({
        code: message === 'deadlock detected' ? 'internal_error' : message,
        retryable: false,
      });
    },
  );

  it.each(['40P01', '40001'])(
    'rolls back raw queue executor SQLSTATE %s before returning conflict',
    async (code) => {
      const statements: string[] = [];
      const release = vi.fn();
      const pool = {
        connect: async () => ({
          query: async (sql: string) => {
            statements.push(sql);
            if (sql === 'SELECT queue_mutation()') throw postgresError(code);
            return { rows: [] };
          },
          release,
        }),
      } as unknown as pg.Pool;
      await expect(
        withQueueTransaction(pool, identity, async ({ db }) =>
          db.executeSql('SELECT queue_mutation()'),
        ),
      ).rejects.toMatchObject({ code: 'version_conflict', retryable: true, detail: undefined });
      expect(statements.at(-1)).toBe('ROLLBACK');
      expect(statements).not.toContain('COMMIT');
      expect(release).toHaveBeenCalledOnce();
    },
  );

  it('retains an already normalized conflict and its retryability', async () => {
    const error = new CommandError('version_conflict', undefined, true);
    await expect(
      queryOne(
        {
          query: async () => {
            throw error;
          },
        },
        'SELECT command()',
      ),
    ).rejects.toBe(error);
  });

  it('rolls back a native serialization failure at request COMMIT', async () => {
    const statements: string[] = [];
    const release = vi.fn();
    const pool = {
      connect: async () => ({
        query: async (sql: string) => {
          statements.push(sql);
          if (sql === 'COMMIT') throw postgresError('40001');
          return { rows: [] };
        },
        release,
      }),
    } as unknown as pg.Pool;
    await expect(
      createApiRequestUnitOfWork(pool).run(identity, async () => 'uncommitted'),
    ).rejects.toMatchObject({ code: 'version_conflict', retryable: true, detail: undefined });
    expect(statements.at(-1)).toBe('ROLLBACK');
    expect(release).toHaveBeenCalledOnce();
  });

  it.each([
    [new CommandError('database_timeout', undefined, true), 503, true],
    [new CommandError('database_response_timeout'), 504, false],
    [new CommandError('version_conflict', undefined, true), 409, true],
    [new CommandError('version_conflict'), 409, false],
    [new CommandError('stale_attempt'), 409, false],
    [new CommandError('permission_denied'), 403, false],
    [new CommandError('idempotency_conflict'), 409, false],
    [Object.assign(new Error('unclassified'), { code: '40P01', retryable: true }), 500, false],
  ])(
    'HTTP preserves code/status/retryability without SQL details (%#)',
    async (error, status, retryable) => {
      const unavailable = async (): Promise<never> => {
        throw new Error('unused authentication port');
      };
      const server = createAdminHttpServer({
        port: 0,
        unitOfWork: {
          capability: 'api-request-unit-of-work',
          run: async () => {
            throw error;
          },
        },
        auth: {
          requestAuthentication: {
            capability: 'request-authentication',
            authenticate: async () => identity,
          },
          poolWorkerCredential: { capability: 'pool-worker-credential', verify: unavailable },
          attemptCredential: { capability: 'attempt-credential', verify: unavailable },
          providerCallbackVerification: {
            capability: 'provider-callback-verification',
            verify: unavailable,
          },
          providerCallbackPrincipalId: identity.principalId,
        },
      });
      await server.listen();
      try {
        const response = await fetch(`${server.address()}/v1/cases`, {
          method: 'POST',
          headers: {
            authorization: 'Bearer fixture',
            'x-agentdb-correlation-id': identity.correlationId,
            'content-type': 'application/json',
            'idempotency-key': 'conflict-fixture',
          },
          body: JSON.stringify({ title: 'conflict-fixture' }),
        });
        expect(response.status).toBe(status);
        expect(await response.json()).toEqual({
          code: error.code === '40P01' ? 'internal_error' : error.code,
          message: 'request failed',
          correlationId: identity.correlationId,
          retryable,
          details: {},
        });
      } finally {
        await server.close();
      }
    },
  );
});
