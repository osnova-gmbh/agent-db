import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { RequestIdentity } from '@agentdb/contracts';
import { createAdminHttpServer, HttpCommandError } from '../../services/api/src/http.ts';

const correlationId = '55555555-5555-4555-8555-555555555555';
const artifactId = '66666666-6666-4666-8666-666666666666';
const identity: RequestIdentity = {
  scope: 'tenant',
  tenantId: '22222222-2222-4222-8222-222222222222',
  principalId: '33333333-3333-4333-8333-333333333333',
  requestId: '44444444-4444-4444-8444-444444444444',
  correlationId,
};
const committed = Buffer.from('committed artifact content', 'utf8');
const sha256 = createHash('sha256').update(committed).digest('hex');

async function fetchContent(stored: Buffer): Promise<Response> {
  const unavailable = async (): Promise<never> => {
    throw new Error('unused authentication port');
  };
  const record = {
    artifactId,
    sha256,
    byteLength: committed.byteLength,
    mediaType: 'text/plain',
    classification: 'internal',
    handle: 'fixture-handle',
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
              throw new Error('content read reached a command');
            },
          },
          queries: { capability: 'api-core-query', execute: async () => record },
          authorize: async () => undefined,
        }),
    },
    artifacts: {
      capability: 'api-artifact-transfer',
      put: async () => {
        throw new Error('content read reached put');
      },
      get: async () =>
        (async function* () {
          yield new Uint8Array(stored);
        })(),
    } as never,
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
        verify: unavailable,
      },
      providerCallbackPrincipalId: identity.principalId,
    } as never,
  });
  await server.listen();
  try {
    const response = await fetch(`${server.address()}/v1/artifacts/${artifactId}/content`, {
      signal: AbortSignal.timeout(5_000),
      headers: { authorization: 'Bearer fixture', 'x-agentdb-correlation-id': correlationId },
    });
    // Read the body before the server closes.
    const text = await response.text();
    return new Response(text, { status: response.status });
  } finally {
    await server.close();
  }
}

describe('GET /v1/artifacts/{id}/content integrity', () => {
  it('returns content whose size and sha256 match the committed record', async () => {
    const response = await fetchContent(committed);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      artifactId,
      sha256,
      content: committed.toString('utf8'),
    });
  });

  it.each([
    ['same-size corruption', Buffer.from('committed artifact CONTENT', 'utf8')],
    ['truncated storage', committed.subarray(0, 10)],
    ['extended storage', Buffer.concat([committed, Buffer.from('!')])],
  ])('fails closed on %s without returning stored bytes', async (_label, stored) => {
    const response = await fetchContent(stored);
    expect(response.status).toBeGreaterThanOrEqual(400);
    const text = await response.text();
    expect(JSON.parse(text)).toMatchObject({ code: 'validation_failed', correlationId });
    expect(text).not.toContain('committed artifact');
  });
});
