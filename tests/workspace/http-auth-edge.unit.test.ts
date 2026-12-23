import { describe, expect, it } from 'vitest';
import type { IncomingMessage } from 'node:http';
import type {
  AttemptCredentialPort,
  PoolWorkerCredentialPort,
  ProviderCallbackVerificationPort,
  RequestAuthenticationPort,
} from '@agentdb/application';
import { AuthError } from '@agentdb/deployment/auth';
import { authenticateHttpRequest } from '../../services/api/src/auth-edge.ts';

function mockRequest(headers: Record<string, string>): IncomingMessage {
  return { headers } as IncomingMessage;
}

function mockPorts(
  overrides: Partial<{
    requestAuthentication: RequestAuthenticationPort;
    poolWorkerCredential: PoolWorkerCredentialPort;
    attemptCredential: AttemptCredentialPort;
    providerCallbackVerification: ProviderCallbackVerificationPort;
  }> = {},
) {
  return {
    requestAuthentication: {
      capability: 'request-authentication',
      authenticate: async () => ({
        principalId: '33333333-3333-3333-3333-333333333333',
        scope: 'tenant' as const,
        tenantId: '22222222-2222-2222-2222-222222222222',
        requestId: 'req',
        correlationId: 'corr',
      }),
      ...overrides.requestAuthentication,
    },
    poolWorkerCredential: {
      capability: 'pool-worker-credential',
      verify: async () => ({
        workerPrincipalId: '44444444-4444-4444-4444-444444444444',
        requestId: 'req',
        correlationId: 'corr',
      }),
      ...overrides.poolWorkerCredential,
    },
    attemptCredential: {
      capability: 'attempt-credential',
      verify: async (input) => ({
        attemptId: input.attemptId ?? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        generation: 1,
        workerPrincipalId: input.workerPrincipalId,
        requestId: input.requestId,
        correlationId: input.correlationId,
      }),
      ...overrides.attemptCredential,
    },
    providerCallbackVerification: {
      capability: 'provider-callback-verification',
      verify: async () => ({
        providerId: 'test',
        callbackId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        requestId: 'req',
        correlationId: 'corr',
      }),
      ...overrides.providerCallbackVerification,
    },
    providerCallbackPrincipalId: '11111111-1111-1111-1111-111111111111',
  };
}

describe('auth edge', () => {
  it('requires attempt token and resolves execution-keyed routes', async () => {
    const attemptId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const executionId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const token = 'c'.repeat(64);
    let seenExecutionId: string | undefined;
    const ports = mockPorts({
      attemptCredential: {
        capability: 'attempt-credential',
        verify: async (input) => {
          seenExecutionId = input.executionId;
          return {
            attemptId,
            generation: 2,
            workerPrincipalId: input.workerPrincipalId,
            requestId: input.requestId,
            correlationId: input.correlationId,
          };
        },
      },
    });
    const identity = await authenticateHttpRequest(
      mockRequest({
        authorization: 'Bearer worker-secret',
        'x-agentdb-attempt-token': token,
      }),
      `/v1/worker/executions/${executionId}/finish`,
      'POST',
      undefined,
      ports,
    );
    expect(seenExecutionId).toBe(executionId);
    expect(identity).toMatchObject({
      scope: 'worker',
      attemptId,
      attemptToken: token,
    });
  });

  it('rejects missing attempt token before route handling', async () => {
    const ports = mockPorts({
      attemptCredential: {
        capability: 'attempt-credential',
        verify: async () => {
          throw new AuthError('authentication_required', 'missing attempt token');
        },
      },
    });
    await expect(
      authenticateHttpRequest(
        mockRequest({ authorization: 'Bearer worker-secret' }),
        '/v1/worker/attempts/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/heartbeat',
        'POST',
        undefined,
        ports,
      ),
    ).rejects.toMatchObject({ code: 'authentication_required' });
  });

  it('verifies provider callbacks with X-AgentDb-Signature and X-AgentDb-Timestamp', async () => {
    let seenSignature: string | undefined;
    let seenTimestamp: string | undefined;
    const ports = mockPorts({
      providerCallbackVerification: {
        capability: 'provider-callback-verification',
        verify: async (input) => {
          seenSignature = input.signatureHeader;
          seenTimestamp = input.timestampHeader;
          return {
            providerId: 'payments',
            callbackId: 'delivery-1',
            requestId: input.requestId,
            correlationId: input.correlationId,
          };
        },
      },
    });
    const body = new TextEncoder().encode('{"deliveryId":"delivery-1"}');
    await authenticateHttpRequest(
      mockRequest({
        'x-agentdb-signature': 'abc',
        'x-agentdb-timestamp': '1700000000',
      }),
      '/v1/provider-callbacks/payments',
      'POST',
      body,
      ports,
    );
    expect(seenSignature).toBe('abc');
    expect(seenTimestamp).toBe('1700000000');
  });

  describe('governance routes accept a client bearer or the attempt credential', () => {
    const tenantId = '66666666-6666-4666-8666-666666666666';
    const attemptId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const token = 'd'.repeat(64);
    const governancePaths = [
      ...['pre-agent', 'post-agent', 'pre-llm', 'post-llm', 'pre-tool', 'post-tool'].map(
        (hook) => `/v1/governance/hooks/${hook}`,
      ),
      '/v1/governance/decisions',
    ];
    const tokenPorts = (
      verified: { tenantId?: string },
      binding?: { tenantId: string; workerId: string; poolId: string },
      seen: Array<Record<string, unknown>> = [],
    ) =>
      mockPorts({
        poolWorkerCredential: {
          capability: 'pool-worker-credential',
          verify: async () => ({
            workerPrincipalId: '44444444-4444-4444-4444-444444444444',
            ...(binding ? { binding } : {}),
            requestId: 'req',
            correlationId: 'corr',
          }),
        },
        attemptCredential: {
          capability: 'attempt-credential',
          verify: async (input) => {
            seen.push({ ...input });
            return {
              attemptId,
              generation: 3,
              workerPrincipalId: input.workerPrincipalId,
              ...verified,
              requestId: input.requestId,
              correlationId: input.correlationId,
            };
          },
        },
      });

    it('resolves the attempt by its token and takes the tenant from the attempt only', async () => {
      for (const path of governancePaths) {
        const seen: Array<Record<string, unknown>> = [];
        const identity = await authenticateHttpRequest(
          mockRequest({
            authorization: 'Bearer worker-secret',
            'x-agentdb-attempt-token': token,
            'x-agentdb-tenant-id': '77777777-7777-4777-8777-777777777777',
          }),
          path,
          'POST',
          undefined,
          tokenPorts({ tenantId }, undefined, seen),
        );
        expect(seen).toHaveLength(1);
        expect(seen[0]).toMatchObject({ resolveByToken: true, attemptTokenHeader: token });
        expect(seen[0]).not.toHaveProperty('attemptId');
        expect(identity).toMatchObject({
          scope: 'worker',
          principalId: '44444444-4444-4444-4444-444444444444',
          tenantId,
          attemptId,
          attemptToken: token,
        });
      }
    });

    it('refuses an attempt without a tenant or outside the scoped worker tenant', async () => {
      const request = () =>
        mockRequest({ authorization: 'Bearer worker-secret', 'x-agentdb-attempt-token': token });
      await expect(
        authenticateHttpRequest(request(), governancePaths[2]!, 'POST', undefined, tokenPorts({})),
      ).rejects.toMatchObject({ code: 'authentication_required' });
      const otherTenant = {
        tenantId: '77777777-7777-4777-8777-777777777777',
        workerId: '88888888-8888-4888-8888-888888888888',
        poolId: '99999999-9999-4999-8999-999999999999',
      };
      await expect(
        authenticateHttpRequest(
          request(),
          governancePaths[6]!,
          'POST',
          undefined,
          tokenPorts({ tenantId }, otherTenant),
        ),
      ).rejects.toMatchObject({ code: 'authentication_required' });
      const sameTenant = await authenticateHttpRequest(
        request(),
        governancePaths[6]!,
        'POST',
        undefined,
        tokenPorts({ tenantId }, { ...otherTenant, tenantId }),
      );
      expect(sameTenant).toMatchObject({
        tenantId,
        workerId: otherTenant.workerId,
        workerPoolId: otherTenant.poolId,
      });
    });

    it('keeps the client bearer path without an attempt token', async () => {
      let attemptVerified = false;
      const ports = mockPorts({
        attemptCredential: {
          capability: 'attempt-credential',
          verify: async () => {
            attemptVerified = true;
            throw new AuthError('authentication_required', 'unexpected');
          },
        },
      });
      const identity = await authenticateHttpRequest(
        mockRequest({ authorization: 'Bearer client-token' }),
        '/v1/governance/hooks/pre-llm',
        'POST',
        undefined,
        ports,
      );
      expect(attemptVerified).toBe(false);
      expect(identity).toMatchObject({
        scope: 'tenant',
        tenantId: '22222222-2222-2222-2222-222222222222',
      });
      expect(identity).not.toHaveProperty('attemptId');
    });

    it('does not open other client routes to the attempt credential', async () => {
      let attemptVerified = false;
      const ports = mockPorts({
        attemptCredential: {
          capability: 'attempt-credential',
          verify: async () => {
            attemptVerified = true;
            throw new AuthError('authentication_required', 'unexpected');
          },
        },
      });
      const identity = await authenticateHttpRequest(
        mockRequest({ authorization: 'Bearer client-token', 'x-agentdb-attempt-token': token }),
        '/v1/queries',
        'POST',
        undefined,
        ports,
      );
      expect(attemptVerified).toBe(false);
      expect(identity).toMatchObject({ scope: 'tenant' });
    });
  });
});
