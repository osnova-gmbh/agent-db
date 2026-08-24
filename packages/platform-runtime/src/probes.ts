import { createServer, type Server } from 'node:http';
import { RELEASE_MANIFEST } from './release-manifest.js';
import type { RuntimePools } from './pools.js';
import type { RuntimeServiceKind } from './roles.js';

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
  method: string | undefined,
  response: import('node:http').ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    ...headers,
  });
  response.end(method === 'HEAD' ? undefined : JSON.stringify(body));
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('probe operation timed out')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createProbeServer(options: {
  service: RuntimeServiceKind;
  pools: Pick<RuntimePools, 'core' | 'queue'>;
  port: number;
  host?: string;
  readinessTimeoutMs?: number;
  closeTimeoutMs?: number;
}): ProbeServer {
  let listenPromise: Promise<void> | undefined;
  let closePromise: Promise<void> | undefined;
  let listening = false;
  let closed = false;
  let listenSettled = false;
  let rejectListen: ((error: Error) => void) | undefined;
  const readinessTimeoutMs = options.readinessTimeoutMs ?? 2_000;
  const closeTimeoutMs = options.closeTimeoutMs ?? 5_000;

  const server: Server = createServer(async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://probe.local').pathname;
    const knownPath = path === '/health' || path === '/ready' || path === '/version';
    if (!knownPath) {
      sendJson(request.method, response, 404, { status: 'not_found' });
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      sendJson(
        request.method,
        response,
        405,
        { status: 'method_not_allowed' },
        {
          allow: 'GET, HEAD',
        },
      );
      return;
    }
    if (path === '/health') {
      sendJson(request.method, response, 200, { status: 'alive', service: options.service });
      return;
    }
    if (path === '/version') {
      sendJson(request.method, response, 200, RELEASE_MANIFEST);
      return;
    }
    if (path === '/ready') {
      const checks = await Promise.allSettled([
        withTimeout(options.pools.core.query('SELECT 1'), readinessTimeoutMs),
        withTimeout(options.pools.queue.query('SELECT 1'), readinessTimeoutMs),
      ]);
      const ready = checks.every((check) => check.status === 'fulfilled');
      sendJson(request.method, response, ready ? 200 : 503, {
        status: ready ? 'ready' : 'unavailable',
      });
      return;
    }
  });

  return {
    listen() {
      if (closed) {
        return Promise.reject(new Error('probe server is closed'));
      }
      listenPromise ??= new Promise<void>((resolve, reject) => {
        rejectListen = reject;
        const onError = (error: Error): void => {
          closed = true;
          listenSettled = true;
          reject(error);
        };
        server.once('error', onError);
        server.listen(options.port, options.host ?? '127.0.0.1', () => {
          server.off('error', onError);
          if (closed) {
            if (server.listening) server.close();
            if (!listenSettled) {
              listenSettled = true;
              reject(new Error('probe server closed during startup'));
            }
            return;
          }
          listening = true;
          listenSettled = true;
          resolve();
        });
      });
      return listenPromise;
    },
    close() {
      closePromise ??= (async () => {
        closed = true;
        if (listenPromise && !listenSettled) {
          listenSettled = true;
          rejectListen?.(new Error('probe server closed during startup'));
          if (server.listening) server.close();
        }
        if (!listening) {
          return;
        }
        const closeOperation = new Promise<void>((resolve, reject) => {
          server.close((error) => {
            listening = false;
            if (error) reject(error);
            else resolve();
          });
        });
        let timer: NodeJS.Timeout | undefined;
        try {
          await Promise.race([
            closeOperation,
            new Promise<void>((resolve) => {
              timer = setTimeout(() => {
                server.closeAllConnections();
                listening = false;
                resolve();
              }, closeTimeoutMs);
            }),
          ]);
        } finally {
          if (timer) clearTimeout(timer);
        }
      })();
      return closePromise;
    },
  };
}
