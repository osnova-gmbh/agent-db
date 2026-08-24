import { createRequire } from 'node:module';
import { createServer, type Server } from 'node:http';
import type { RuntimePools } from './pools.js';
import type { RuntimeServiceKind } from './roles.js';

const require = createRequire(import.meta.url);
const releaseManifest: unknown = require('../../../docs/release-manifest.json');

export type ProbeServer = {
  listen(): Promise<void>;
  close(): Promise<void>;
};

export function parseProbePort(value: string | undefined, variable: string): number {
  if (value === undefined || !/^\d+$/.test(value)) {
    throw new Error(`${variable} must be an integer from 1 to 65535`);
  }
  const port = Number(value);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${variable} must be an integer from 1 to 65535`);
  }
  return port;
}

function sendJson(
  response: import('node:http').ServerResponse,
  status: number,
  body: unknown,
): void {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

export function createProbeServer(options: {
  service: RuntimeServiceKind;
  pools: Pick<RuntimePools, 'core' | 'queue'>;
  port: number;
  host?: string;
}): ProbeServer {
  let listenPromise: Promise<void> | undefined;
  let closePromise: Promise<void> | undefined;
  let listening = false;

  const server: Server = createServer(async (request, response) => {
    if (request.method !== 'GET') {
      sendJson(response, 404, { status: 'not_found' });
      return;
    }
    const path = new URL(request.url ?? '/', 'http://probe.local').pathname;
    if (path === '/health') {
      sendJson(response, 200, { status: 'alive', service: options.service });
      return;
    }
    if (path === '/version') {
      sendJson(response, 200, releaseManifest);
      return;
    }
    if (path === '/ready') {
      const checks = await Promise.allSettled([
        options.pools.core.query('SELECT 1'),
        options.pools.queue.query('SELECT 1'),
      ]);
      const ready = checks.every((check) => check.status === 'fulfilled');
      sendJson(response, ready ? 200 : 503, { status: ready ? 'ready' : 'unavailable' });
      return;
    }
    sendJson(response, 404, { status: 'not_found' });
  });

  return {
    listen() {
      listenPromise ??= new Promise<void>((resolve, reject) => {
        const onError = (error: Error): void => reject(error);
        server.once('error', onError);
        server.listen(options.port, options.host ?? '127.0.0.1', () => {
          server.off('error', onError);
          listening = true;
          resolve();
        });
      });
      return listenPromise;
    },
    close() {
      closePromise ??= (async () => {
        await listenPromise?.catch(() => undefined);
        if (!listening) {
          return;
        }
        await new Promise<void>((resolve, reject) => {
          server.close((error) => {
            listening = false;
            if (error) reject(error);
            else resolve();
          });
        });
      })();
      return closePromise;
    },
  };
}
