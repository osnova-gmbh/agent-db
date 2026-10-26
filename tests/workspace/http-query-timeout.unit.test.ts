import { describe, expect, it } from 'vitest';
import type { RequestIdentity } from '@agentdb/contracts';
import { CommandError } from '../../packages/database/src/sql.ts';
import { createAdminHttpServer } from '../../services/api/src/http.ts';
import { HttpCommandError } from '../../services/api/src/errors.ts';

const identity: RequestIdentity = {
  scope: 'tenant',
  tenantId: '22222222-2222-4222-8222-222222222222',
  principalId: '33333333-3333-4333-8333-333333333333',
  requestId: '44444444-4444-4444-8444-444444444444',
  correlationId: '55555555-5555-4555-8555-555555555555',
};

const cases: [string, Error, number, string, boolean][] = [
  ['raw pg timeout', new Error('Query read timeout'), 503, 'invalid_transition', true],
  [
    'wrapped pg timeout',
    new CommandError('Query read timeout', 'private SQL'),
    503,
    'invalid_transition',
    true,
  ],
  [
    'authorization code',
    Object.assign(new Error('Query read timeout'), { code: 'permission_denied' }),
    403,
    'permission_denied',
    false,
  ],
  [
    'validation code',
    new HttpCommandError('validation_failed', 'Query read timeout'),
    400,
    'validation_failed',
    false,
  ],
  [
    'authentication code',
    new HttpCommandError('authentication_required', 'Query read timeout'),
    401,
    'authentication_required',
    false,
  ],
  [
    'explicit status',
    Object.assign(new Error('Query read timeout'), { status: 400 }),
    400,
    'validation_failed',
    false,
  ],
  ['different message', new Error('Query read timeout expired'), 400, 'validation_failed', false],
  ['different case', new Error('query read timeout'), 400, 'validation_failed', false],
  [
    'SQLSTATE with same message',
    Object.assign(new Error('Query read timeout'), { code: '57014' }),
    400,
    'validation_failed',
    false,
  ],
];

describe('database read timeout HTTP classification', () => {
  it.each(cases)('%s retains a safe finite response', async (_, error, status, code, retryable) => {
    const logs: Record<string, unknown>[] = [];
    const unavailable = async (): Promise<never> => {
      throw new Error('unused port');
    };
    const server = createAdminHttpServer({
      port: 0,
      unitOfWork: {
        capability: 'api-request-unit-of-work',
        run: async () => {
          throw error;
        },
      },
      logging: (entry) => {
        logs.push(entry);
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
          'content-type': 'application/json',
          'idempotency-key': 'timeout-fixture',
          'x-agentdb-correlation-id': identity.correlationId,
        },
        body: JSON.stringify({ title: 'timeout-fixture' }),
      });
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({
        code,
        message: 'request failed',
        correlationId: identity.correlationId,
        retryable,
        details: {},
      });
      if (retryable) {
        expect(logs.at(-1)).toMatchObject({
          status: 503,
          errorCode: 'database_read_timeout',
          outcome: 'failure',
        });
        expect(JSON.stringify(logs)).not.toContain('Query read timeout');
        expect(JSON.stringify(logs)).not.toContain('private SQL');
      }
    } finally {
      await server.close();
    }
  });
});
