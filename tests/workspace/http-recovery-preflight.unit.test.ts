import type {
  ApiQueueDeliveryPort,
  ApiRequestScope,
  ApiRequestUnitOfWorkPort,
} from '@agentdb/application';
import type { Pool } from 'pg';
import type { RequestIdentity } from '@agentdb/contracts';
import { describe, expect, it, vi } from 'vitest';
import { CommandError } from '../../packages/database/src/sql.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/unit-of-work.ts';
import { createAdminHttpServer, HttpCommandError } from '../../services/api/src/http.ts';

const identity: RequestIdentity = {
  scope: 'tenant',
  tenantId: '22222222-2222-4222-8222-222222222222',
  principalId: '33333333-3333-4333-8333-333333333333',
  requestId: '44444444-4444-4444-8444-444444444444',
  correlationId: '55555555-5555-4555-8555-555555555555',
};
const artifact = {
  artifactId: '66666666-6666-4666-8666-666666666666',
  sha256: 'a'.repeat(64),
  byteLength: 1,
  mediaType: 'text/plain',
};
const routes = [
  { path: '/v1/queries', body: { input: { text: 'queue test' } }, status: 202 },
  {
    path: '/v1/worker/claims',
    body: { poolId: '77777777-7777-4777-8777-777777777777' },
    status: 204,
  },
  {
    path: '/v1/processing-items/admit',
    body: {
      namespace: 'queue:test',
      sourceArtifactId: artifact.artifactId,
      contentSha256: artifact.sha256,
      configurationSha256: 'b'.repeat(64),
      inputAttachments: [artifact],
      intake: {
        source: 'test',
        externalEventId: 'queue-test',
        artifactId: artifact.artifactId,
        sourceType: 'test.document',
        artifact: {
          sha256: artifact.sha256,
          byteLength: 1,
          mediaType: 'text/plain',
          classification: 'internal',
        },
      },
    },
    status: 202,
  },
];

async function withServer(
  frozen: boolean,
  shortcut: boolean,
  run: (fixture: {
    post(path: string, body: unknown, headers?: Record<string, string>): Promise<Response>;
    requestRuns: ReturnType<typeof vi.fn>;
    readStatus: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
    queueCalls: string[];
  }) => Promise<void>,
  queueFrozen = frozen,
) {
  const queueCalls: string[] = [];
  const query = vi.fn(async () => ({ dispatchFrozen: frozen }));
  const requestRuns = vi.fn();
  const readStatus = vi.fn(async () => ({
    mode: frozen ? 'freeze' : 'active',
    dispatchFrozen: frozen,
  }));
  const unitOfWork: ApiRequestUnitOfWorkPort = {
    capability: 'api-request-unit-of-work',
    ...(shortcut ? { readRecoveryStatus: readStatus } : {}),
    async run<T>(
      _identity: RequestIdentity,
      work: (scope: ApiRequestScope) => Promise<T>,
    ): Promise<T> {
      requestRuns();
      return work({
        commands: { capability: 'api-core-command', execute: async () => undefined },
        queries: { capability: 'api-core-query', execute: query },
        authorize: async () => undefined,
      });
    },
  };
  const dispatch = (operation: string) => {
    queueCalls.push(operation);
    if (queueFrozen) throw new CommandError('permission_denied', 'recovery freeze');
  };
  const queueDelivery = {
    capability: 'api-queue-delivery',
    admit: async (_identity, command) => {
      dispatch(command);
      return { accepted: true };
    },
    claim: async () => {
      dispatch('claim');
      return undefined;
    },
    cancelRun: async () => {
      throw new Error('unused cancellation');
    },
    mutate: async () => {
      throw new Error('unused mutation');
    },
  } satisfies ApiQueueDeliveryPort;
  const unused = async (): Promise<never> => {
    throw new Error('unused authentication');
  };
  const authenticate = (header: string | undefined) => {
    if (header !== 'Bearer fixture') throw new HttpCommandError('authentication_required');
  };
  const server = createAdminHttpServer({
    port: 0,
    unitOfWork,
    queueDelivery,
    auth: {
      requestAuthentication: {
        capability: 'request-authentication',
        authenticate: async (input) => {
          authenticate(input.authorizationHeader);
          return identity;
        },
      },
      poolWorkerCredential: {
        capability: 'pool-worker-credential',
        verify: async (input) => {
          authenticate(input.authorizationHeader);
          return {
            workerPrincipalId: identity.principalId,
            requestId: identity.requestId,
            correlationId: identity.correlationId,
          };
        },
      },
      attemptCredential: { capability: 'attempt-credential', verify: unused },
      providerCallbackVerification: {
        capability: 'provider-callback-verification',
        verify: unused,
      },
      providerCallbackPrincipalId: identity.principalId,
    },
  });
  await server.listen();
  try {
    await run({
      requestRuns,
      readStatus,
      query,
      queueCalls,
      post: (path, body, headers = {}) =>
        fetch(`${server.address()}${path}`, {
          method: 'POST',
          signal: AbortSignal.timeout(5_000),
          headers: {
            authorization: 'Bearer fixture',
            'content-type': 'application/json',
            'idempotency-key': 'preflight-test',
            'x-agentdb-correlation-id': identity.correlationId,
            ...headers,
          },
          body: JSON.stringify(body),
        }),
    });
  } finally {
    await server.close();
  }
}

describe('read-only HTTP recovery preflight', () => {
  it.each(routes)(
    'checks global recovery without a request transaction for $path',
    async (route) => {
      await withServer(false, true, async (fixture) => {
        expect((await fixture.post(route.path, route.body)).status).toBe(route.status);
        expect(fixture.queueCalls).toHaveLength(1);
        expect(fixture.readStatus).toHaveBeenCalledOnce();
        expect(fixture.requestRuns).not.toHaveBeenCalled();
      });
    },
  );

  it.each(routes)('rejects frozen dispatch before reaching the queue for $path', async (route) => {
    await withServer(true, true, async (fixture) => {
      const response = await fixture.post(route.path, route.body);
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ code: 'permission_denied', retryable: true });
      expect(fixture.queueCalls).toEqual([]);
      expect(fixture.readStatus).toHaveBeenCalledOnce();
      expect(fixture.requestRuns).not.toHaveBeenCalled();
    });
  });

  it('authenticates before reading global recovery status', async () => {
    await withServer(false, true, async (fixture) => {
      const response = await fixture.post('/v1/queries', routes[0]!.body, { authorization: '' });
      expect(response.status).toBe(401);
      expect(fixture.queueCalls).toEqual([]);
      expect(fixture.readStatus).not.toHaveBeenCalled();
      expect(fixture.requestRuns).not.toHaveBeenCalled();
    });
  });

  it('retains the existing request-unit-of-work fallback', async () => {
    await withServer(true, false, async (fixture) => {
      const response = await fixture.post('/v1/queries', routes[0]!.body);
      expect(response.status).toBe(503);
      expect(fixture.query).toHaveBeenCalledWith({ name: 'recovery.status', input: {} });
      expect(fixture.requestRuns).toHaveBeenCalledOnce();
      expect(fixture.readStatus).not.toHaveBeenCalled();
      expect(fixture.queueCalls).toEqual([]);
    });
  });

  it('keeps other frozen dispatch routes behind the same preflight', async () => {
    await withServer(true, true, async (fixture) => {
      expect((await fixture.post('/v1/actions', {})).status).toBe(503);
      expect(fixture.readStatus).toHaveBeenCalledOnce();
      expect(fixture.requestRuns).not.toHaveBeenCalled();
      expect(fixture.queueCalls).toEqual([]);
    });
  });

  it.each([
    { body: { input: { text: 2 } }, headers: {} },
    { body: routes[0]!.body, headers: { 'idempotency-key': '' } },
  ])(
    'preserves freeze rejection before queue schema and key validation',
    async ({ body, headers }) => {
      await withServer(true, true, async (fixture) => {
        const response = await fixture.post('/v1/queries', body, headers);
        expect(response.status).toBe(503);
        expect(await response.json()).toMatchObject({ code: 'permission_denied', retryable: true });
        expect(fixture.queueCalls).toEqual([]);
        expect(fixture.readStatus).toHaveBeenCalledOnce();
        expect(fixture.requestRuns).not.toHaveBeenCalled();
      });
    },
  );

  it('preserves a transaction freeze rejection after the preflight observed active', async () => {
    await withServer(
      false,
      true,
      async (fixture) => {
        const response = await fixture.post('/v1/queries', routes[0]!.body);
        expect(response.status).toBe(503);
        expect(await response.json()).toMatchObject({ code: 'permission_denied', retryable: true });
        expect(fixture.queueCalls).toEqual(['queries.accept']);
        expect(fixture.readStatus).toHaveBeenCalledOnce();
        expect(fixture.requestRuns).not.toHaveBeenCalled();
      },
      true,
    );
  });
});

describe('database recovery status shortcut', () => {
  it.each(['active', 'freeze'])(
    'reads %s with one statement and no request context',
    async (mode) => {
      const query = vi.fn(async () => ({ rows: [{ recovery_mode: mode }] }));
      const connect = vi.fn();
      const unitOfWork = createApiRequestUnitOfWork({ query, connect } as unknown as Pool);
      expect(await unitOfWork.readRecoveryStatus!()).toEqual({
        mode,
        dispatchFrozen: mode === 'freeze',
      });
      expect(query).toHaveBeenCalledExactlyOnceWith('SELECT core.recovery_mode()', []);
      expect(connect).not.toHaveBeenCalled();
    },
  );

  it('propagates a failed status query instead of reporting active', async () => {
    const query = vi.fn(async () => {
      throw Object.assign(new Error('private detail'), { code: '08006' });
    });
    const unitOfWork = createApiRequestUnitOfWork({ query } as unknown as Pool);
    await expect(unitOfWork.readRecoveryStatus!()).rejects.toMatchObject({
      code: 'internal_error',
    });
    expect(query).toHaveBeenCalledOnce();
  });
});
