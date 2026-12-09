import { createServer, type Server } from 'node:http';
import type { CoordinatorActionQueuePort } from '@agentdb/application';
import {
  dispatchPendingActions,
  reconcilePendingActions,
} from '../../services/coordinator/src/actions.ts';
import { createProviderRegistry } from '../../services/coordinator/src/provider-registry.ts';
import { afterEach, describe, expect, it } from 'vitest';
import { createHttpActionProviderAdapter } from '../../services/coordinator/src/http-provider.ts';

const request = {
  provider: 'test',
  operation: 'succeed',
  credentialAccount: 'fixture',
  idempotencyKey: 'fixture',
  inputSha256: 'a'.repeat(64),
  attemptId: '00000000-0000-4000-8000-000000000001',
  dispatchToken: 'b'.repeat(64),
};
const servers: Server[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
async function local(handler: Parameters<typeof createServer>[0]) {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('test listen failed');
  return 'http://127.0.0.1:' + address.port;
}
describe('fixed provider authority transport', () => {
  it('rejects credentials, queries and non-loopback plaintext configuration', () => {
    for (const endpoint of [
      'https://user:password@example.test',
      'https://example.test?token=x',
      'http://example.test',
    ])
      expect(() =>
        createHttpActionProviderAdapter({
          endpoint,
          agentDbBaseUrl: 'https://agentdb.test',
          allowLoopbackHttp: true,
        }),
      ).toThrow();
  });
  it('sends one opaque authority only to the configured endpoint', async () => {
    const received: Array<{ path: string; body: unknown }> = [];
    const endpoint = await local(async (req, res) => {
      const parts: Buffer[] = [];
      for await (const part of req) parts.push(Buffer.from(part));
      received.push({
        path: req.url!,
        body: JSON.parse(Buffer.concat(parts).toString()),
      });
      res.end(JSON.stringify({ status: 'succeeded' }));
    });
    const adapter = createHttpActionProviderAdapter({
      endpoint,
      agentDbBaseUrl: endpoint,
      allowLoopbackHttp: true,
    });
    expect(await adapter.dispatch(request)).toEqual({ status: 'succeeded' });
    expect(received).toEqual([
      {
        path: '/dispatch',
        body: {
          dispatchContextUrl: endpoint + '/v1/provider-dispatches/' + request.attemptId,
          dispatchToken: request.dispatchToken,
        },
      },
    ]);
  });
  it('does not follow redirects or retry uncertain and oversized responses', async () => {
    let calls = 0;
    let mode = 'redirect';
    const endpoint = await local((req, res) => {
      calls += 1;
      if (mode === 'redirect') {
        res.writeHead(307, { location: '/redirected' });
        res.end();
      } else if (mode === 'lost') res.destroy();
      else res.end(JSON.stringify({ status: 'succeeded', padding: 'x'.repeat(65536) }));
    });
    const adapter = createHttpActionProviderAdapter({
      endpoint,
      agentDbBaseUrl: endpoint,
      allowLoopbackHttp: true,
    });
    for (mode of ['redirect', 'lost', 'large'])
      await expect(adapter.dispatch(request)).rejects.toThrow();
    expect(calls).toBe(3);
  });
});

describe('provider authority claim scheduling', () => {
  for (const reconcile of [false, true]) {
    it(`claims immediately before each ${reconcile ? 'reconciliation' : 'dispatch'} and caps the batch`, async () => {
      const events: string[] = [];
      let claims = 0;
      const queue: CoordinatorActionQueuePort = {
        capability: 'coordinator-action-queue',
        heartbeat: async () => undefined,
        claim: async (kind) => {
          expect(kind).toBe(reconcile ? 'reconcile' : 'dispatch');
          events.push('claim');
          claims += 1;
          return {
            ...request,
            tenantId: '00000000-0000-4000-8000-000000000010',
            actionId: String(claims),
            generation: 1,
            queueName: `agentdb.action.${kind}`,
            jobId: '00000000-0000-4000-8000-000000000011',
            deliveryGeneration: 0,
          };
        },
        settle: async () => {
          events.push('record');
        },
        releaseIfDead: async () => {
          events.push('release');
        },
      };
      const providers = createProviderRegistry({
        test: {
          dispatch: async () => {
            events.push('provider');
            return { status: 'succeeded' };
          },
          lookupStatus: async () => {
            events.push('provider');
            return 'applied';
          },
        },
      });
      expect(
        await (reconcile ? reconcilePendingActions : dispatchPendingActions)(queue, providers),
      ).toBe(10);
      expect(events).toEqual(
        Array.from({ length: 10 }, () => ['claim', 'provider', 'record']).flat(),
      );
    });
  }
});
