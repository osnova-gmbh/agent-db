import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import { describe, expect, it } from 'vitest';
import { AgentDbClient } from '../../packages/sdk/src/index.ts';

async function listen(server: Server): Promise<string> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('missing fixture address');
  return `http://127.0.0.1:${address.port}`;
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

describe('SDK redirects', () => {
  it('rejects JSON, download and upload redirects without forwarding attempt credentials', async () => {
    let destinationRequests = 0;
    const destination = createServer((_request, response) => {
      destinationRequests += 1;
      response.end('{}');
    });
    const target = await listen(destination);
    const origin = createServer((request, response) => {
      if (request.url === '/redirect') {
        response.writeHead(307, { location: target });
      } else if (request.url === '/download') {
        response.writeHead(200, { 'content-type': 'application/octet-stream' });
        response.end('fixture');
        return;
      } else {
        response.writeHead(200, { 'content-type': 'application/json' });
      }
      response.end('{}');
    });
    try {
      const client = new AgentDbClient({ baseUrl: await listen(origin) });
      const credentials = { serviceToken: 'synthetic-service', attemptToken: 'synthetic-attempt' };
      await expect(
        client.request('POST', '/redirect', {}, 'attempt', credentials),
      ).rejects.toThrow();
      await expect(client.readBinary('/redirect', 'attempt', credentials)).rejects.toThrow();
      await expect(
        client.requestBinary('PUT', '/redirect', 'fixture', 'attempt', credentials),
      ).rejects.toThrow();
      expect(destinationRequests).toBe(0);
      await expect(client.request('POST', '/json', {}, 'attempt', credentials)).resolves.toEqual(
        {},
      );
      await expect(client.readBinary('/download', 'attempt', credentials)).resolves.toEqual(
        new TextEncoder().encode('fixture'),
      );
      await expect(
        client.requestBinary('PUT', '/upload', 'fixture', 'attempt', credentials),
      ).resolves.toEqual({});
    } finally {
      await close(origin);
      await close(destination);
    }
  });
});
