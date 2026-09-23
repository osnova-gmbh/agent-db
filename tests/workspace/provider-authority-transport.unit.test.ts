import { createServer, type Server } from 'node:http';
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
  if (!address || typeof address === 'string')
    throw new Error('test listen failed');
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
          dispatchContextUrl:
            endpoint + '/v1/provider-dispatches/' + request.attemptId,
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
      else
        res.end(
          JSON.stringify({ status: 'succeeded', padding: 'x'.repeat(65536) }),
        );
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
