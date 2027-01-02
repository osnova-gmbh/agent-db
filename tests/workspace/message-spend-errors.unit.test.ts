import { sealed } from './message-encryption.fixture.ts';
import { describe, expect, it } from 'vitest';
import type { ApiMessagingPort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { isErrorCode } from '@agentdb/contracts';
import { CommandError } from '../../packages/database/src/sql.ts';
import { createAdminHttpServer } from '../../services/api/src/http.ts';
import { statusFor } from '../../services/api/src/errors.ts';

const identity: RequestIdentity = {
  scope: 'tenant',
  tenantId: '22222222-2222-4222-8222-222222222222',
  principalId: '33333333-3333-4333-8333-333333333333',
  requestId: '44444444-4444-4444-8444-444444444444',
  correlationId: '55555555-5555-4555-8555-555555555555',
};

/** A budget refusal as the budget plane raises it: a command error, optionally with retry-after. */
function refusal(code: 'budget_exhausted' | 'caller_suspended', retryAfterSeconds?: number) {
  return Object.assign(new CommandError(code, 'budget', code === 'budget_exhausted'), {
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  });
}

async function admit(refusal: CommandError) {
  const unavailable = async (): Promise<never> => {
    throw new Error('unused port');
  };
  const messaging = {
    capability: 'api-messaging',
    accept: async () => {
      throw refusal;
    },
    get: unavailable,
    list: unavailable,
    cancel: unavailable,
  } as unknown as ApiMessagingPort;
  const server = createAdminHttpServer({
    port: 0,
    messaging,
    unitOfWork: { capability: 'api-request-unit-of-work', run: unavailable },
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
  } as unknown as Parameters<typeof createAdminHttpServer>[0]);
  await server.listen();
  try {
    const response = await fetch(`${server.address()}/v1/messages`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer fixture',
        'x-agentdb-correlation-id': identity.correlationId,
        'content-type': 'application/json',
      },
      body: JSON.stringify(
        sealed(identity, {
          recipientId: 'fixture',
          messageId: 'm-1',
          operation: 'inspect.v1',
          input: {},
          expiresAt: '2030-01-01T00:00:00.000Z',
        }),
      ),
    });
    return {
      status: response.status,
      retryAfter: response.headers.get('retry-after'),
      body: await response.json(),
    };
  } finally {
    await server.close();
  }
}

describe('message spend refusals', () => {
  it('publishes both codes with their statuses', () => {
    expect(isErrorCode('budget_exhausted')).toBe(true);
    expect(isErrorCode('caller_suspended')).toBe(true);
    expect(statusFor('budget_exhausted')).toBe(429);
    expect(statusFor('caller_suspended')).toBe(403);
  });

  it('answers budget_exhausted with 429, a retryable body and retry-after seconds', async () => {
    const result = await admit(refusal('budget_exhausted', 3600));
    expect(result).toMatchObject({
      status: 429,
      retryAfter: '3600',
      body: { code: 'budget_exhausted', retryable: true, correlationId: identity.correlationId },
    });
  });

  it('answers caller_suspended with 403 and no retry-after', async () => {
    const result = await admit(refusal('caller_suspended'));
    expect(result).toMatchObject({
      status: 403,
      retryAfter: null,
      body: { code: 'caller_suspended', retryable: false },
    });
  });
});
