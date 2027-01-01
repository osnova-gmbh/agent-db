import { describe, expect, it } from 'vitest';
import { ERROR_CODES, type RequestIdentity } from '@agentdb/contracts';
import { CommandError, queryOne, queryRows } from '../../packages/database/src/sql.ts';
import { errorBody, statusFor } from '../../services/api/src/errors.ts';
import { createAdminHttpServer, HttpCommandError } from '../../services/api/src/http.ts';

const correlationId = '55555555-5555-4555-8555-555555555555';
const identity: RequestIdentity = {
  scope: 'tenant',
  tenantId: '22222222-2222-4222-8222-222222222222',
  principalId: '33333333-3333-4333-8333-333333333333',
  requestId: '44444444-4444-4444-8444-444444444444',
  correlationId,
};
const privateMessage = 'internal-error-fixture-secret: ' + 'x'.repeat(2_000);

describe('unexpected internal fault boundary', () => {
  it.each([
    Object.assign(new Error(privateMessage), { code: '42P01', detail: privateMessage }),
    { message: privateMessage, detail: privateMessage },
    { message: 'conflict' },
    { code: 'P0002', message: 'conflict' },
    null,
    'unexpected primitive',
  ])('sanitizes an unknown database fault without promising safe retry (%#)', async (error) => {
    const client = { query: async (): Promise<never> => Promise.reject(error) };
    for (const query of [queryOne, queryRows]) {
      await expect(query(client, 'SELECT fixture()')).rejects.toMatchObject({
        code: 'internal_error',
        message: 'internal_error',
        detail: undefined,
        retryable: false,
      });
    }
  });

  it('reports a severed connection as an unknown outcome, sanitized and not safe to retry', async () => {
    const error = Object.assign(new Error(privateMessage), {
      code: 'ECONNRESET',
      detail: privateMessage,
    });
    const client = { query: async (): Promise<never> => Promise.reject(error) };
    for (const query of [queryOne, queryRows]) {
      await expect(query(client, 'SELECT fixture()')).rejects.toMatchObject({
        code: 'database_response_timeout',
        message: 'database_response_timeout',
        detail: undefined,
        retryable: false,
      });
    }
  });

  it.each(ERROR_CODES)('preserves the declared domain error %s', async (code) => {
    const client = {
      query: async (): Promise<never> => {
        throw Object.assign(new Error(code), { code: 'P0001' });
      },
    };
    await expect(queryOne(client, 'SELECT declared_domain_error()')).rejects.toMatchObject({
      code,
      retryable: false,
    });
    expect(errorBody(code, correlationId).code).toBe(code);
  });

  it.each([
    ['malformed JSON', '{', true, true, 400, 'validation_failed'],
    ['malformed provider JSON', '{', true, true, 400, 'validation_failed'],
    ['invalid schema', JSON.stringify({ title: 2 }), true, true, 400, 'validation_failed'],
    [
      'missing idempotency',
      JSON.stringify({ title: 'valid' }),
      true,
      false,
      400,
      'validation_failed',
    ],
    [
      'missing authentication',
      JSON.stringify({ title: 'valid' }),
      false,
      true,
      401,
      'authentication_required',
    ],
  ] as const)(
    'preserves caller rejection for %s',
    async (label, body, authenticated, idempotent, status, code) => {
      let effects = 0;
      const unavailable = async (): Promise<never> => {
        throw new Error('unused authentication port');
      };
      const server = createAdminHttpServer({
        port: 0,
        unitOfWork: {
          capability: 'api-request-unit-of-work',
          run: (_identity, work) =>
            work({
              commands: {
                capability: 'api-core-command',
                execute: async () => {
                  effects += 1;
                  throw new Error('invalid request reached an effect');
                },
              },
              queries: {
                capability: 'api-core-query',
                execute: async () => ({ dispatchFrozen: false }),
              },
              authorize: async () => undefined,
            }),
        },
        auth: {
          requestAuthentication: {
            capability: 'request-authentication',
            authenticate: async (input) => {
              if (input.authorizationHeader !== 'Bearer fixture')
                throw new HttpCommandError('authentication_required');
              return identity;
            },
          },
          poolWorkerCredential: { capability: 'pool-worker-credential', verify: unavailable },
          attemptCredential: { capability: 'attempt-credential', verify: unavailable },
          providerCallbackVerification: {
            capability: 'provider-callback-verification',
            verify: async () => ({
              providerId: 'fixture',
              callbackId: identity.requestId,
              requestId: identity.requestId,
              correlationId,
            }),
          },
          providerCallbackPrincipalId: identity.principalId,
        },
      });
      await server.listen();
      try {
        const path =
          label === 'malformed provider JSON' ? '/v1/provider-callbacks/fixture' : '/v1/cases';
        const response = await fetch(`${server.address()}${path}`, {
          signal: AbortSignal.timeout(5_000),
          method: 'POST',
          headers: {
            'x-agentdb-correlation-id': correlationId,
            'content-type': 'application/json',
            ...(authenticated ? { authorization: 'Bearer fixture' } : {}),
            ...(idempotent ? { 'idempotency-key': 'caller-rejection-fixture' } : {}),
          },
          body,
        });
        expect(response.status).toBe(status);
        expect(await response.json()).toEqual({
          code,
          message: 'request failed',
          correlationId,
          retryable: false,
          details: {},
        });
        expect(effects).toBe(0);
      } finally {
        await server.close();
      }
    },
  );

  it('maps unknown public codes to a bounded, nonretryable server error', () => {
    expect(errorBody(privateMessage, correlationId, true)).toEqual({
      code: 'internal_error',
      message: 'request failed',
      correlationId,
      retryable: false,
      details: {},
    });
    expect(statusFor(privateMessage)).toBe(500);
    expect(statusFor(privateMessage, 503)).toBe(500);
    expect(statusFor('internal_error', 400)).toBe(500);
  });

  it.each([
    [new Error(privateMessage), 500, 'internal_error'],
    [
      Object.assign(new Error(privateMessage), { code: 'ECONNRESET', retryable: true }),
      500,
      'internal_error',
    ],
    [new CommandError(privateMessage, privateMessage, true), 500, 'internal_error'],
    [null, 500, 'internal_error'],
    ['unexpected primitive', 500, 'internal_error'],
    [Object.assign(new Error(privateMessage), { code: 'hash_mismatch' }), 500, 'internal_error'],
    [Object.assign(new Error(privateMessage), { code: 'size_mismatch' }), 500, 'internal_error'],
    [Object.assign(new Error(privateMessage), { code: 'unavailable' }), 500, 'internal_error'],
    [new Error('validation_failed'), 400, 'validation_failed'],
    [new HttpCommandError('validation_failed', privateMessage, 413), 413, 'validation_failed'],
    [new CommandError('permission_denied', privateMessage), 403, 'permission_denied'],
    [new CommandError('idempotency_conflict', privateMessage), 409, 'idempotency_conflict'],
  ] as const)('keeps HTTP responses and diagnostics safe (%#)', async (error, status, code) => {
    const diagnostics: unknown[] = [];
    const unavailable = async (): Promise<never> => {
      throw new Error('unused authentication port');
    };
    const server = createAdminHttpServer({
      port: 0,
      unitOfWork: {
        capability: 'api-request-unit-of-work',
        run: async () => Promise.reject(error),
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
      logging: (event) => diagnostics.push(event),
      telemetry: { record: (name, attributes) => diagnostics.push({ name, attributes }) },
    });
    await server.listen();
    try {
      const response = await fetch(`${server.address()}/v1/cases`, {
        signal: AbortSignal.timeout(5_000),
        method: 'POST',
        headers: {
          authorization: 'Bearer fixture',
          'x-agentdb-correlation-id': correlationId,
          'content-type': 'application/json',
          'idempotency-key': 'internal-error-fixture',
        },
        body: JSON.stringify({ title: 'internal-error-fixture' }),
      });
      expect(response.status).toBe(status);
      const payload: unknown = await response.json();
      expect(payload).toEqual({
        code,
        message: 'request failed',
        correlationId,
        retryable: false,
        details: {},
      });
      expect(JSON.stringify({ payload, diagnostics })).not.toContain(
        'internal-error-fixture-secret',
      );
      expect(diagnostics).toContainEqual(
        expect.objectContaining({ errorCode: code, correlationId, status }),
      );
    } finally {
      await server.close();
    }
  });
});
