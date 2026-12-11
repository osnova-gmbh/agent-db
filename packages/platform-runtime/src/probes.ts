import { createServer, type Server } from 'node:http';
import { evaluateComponentCompatibility, type ComponentVersionRow } from '@agentdb/db-core';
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

async function assertComponentCompatibility(core: RuntimePools['core']): Promise<void> {
  const result = (await core.query(
    'SELECT component, version, metadata FROM core.component_versions ORDER BY component',
  )) as { rows: ComponentVersionRow[] };
  const compatibility = evaluateComponentCompatibility(RELEASE_MANIFEST.components, result.rows);
  if (!compatibility.compatible) {
    throw new Error('release component compatibility check failed');
  }
}

export function createProbeServer(options: {
  service: RuntimeServiceKind;
  pools: Pick<RuntimePools, 'core' | 'queue'>;
  port: number;
  host?: string;
  readinessTimeoutMs?: number;
  closeTimeoutMs?: number;
  /** Further dependencies that must be usable for `/ready`, e.g. the artifact store. */
  readinessChecks?: ReadonlyArray<() => Promise<void>>;
}): ProbeServer {
  let listenPromise: Promise<void> | undefined;
  let closePromise: Promise<void> | undefined;
  let closed = false;
  let listenSettled = false;
  let nativeListenStarted = false;
  let nativeStoppedPromise: Promise<void> | undefined;
  let resolveNativeStopped: (() => void) | undefined;
  let rejectListen: ((error: Error) => void) | undefined;
  const host = options.host ?? '127.0.0.1';
  const listenAbort = new AbortController();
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
      sendJson(request.method, response, 200, RELEASE_MANIFEST.components);
      return;
    }
    if (path === '/ready') {
      const checks = await Promise.allSettled([
        withTimeout(
          Promise.all([
            options.pools.core.query('SELECT 1'),
            assertComponentCompatibility(options.pools.core),
            options.pools.core.query(
              "SELECT mode FROM core.recovery_state WHERE state_key = 'singleton'",
            ),
          ]),
          readinessTimeoutMs,
        ),
        withTimeout(options.pools.queue.query('SELECT 1'), readinessTimeoutMs),
        ...(options.readinessChecks ?? []).map((check) => withTimeout(check(), readinessTimeoutMs)),
      ]);
      const ready = checks.every((check) => check.status === 'fulfilled');
      let dispatchFrozen = false;
      const coreCheck = checks[0];
      if (coreCheck && coreCheck.status === 'fulfilled') {
        const recovery = coreCheck.value[2] as { rows: Array<{ mode: string }> };
        const mode = recovery.rows[0]?.mode;
        if (!mode) {
          sendJson(request.method, response, 503, {
            status: 'unavailable',
            dispatchFrozen: false,
          });
          return;
        }
        dispatchFrozen = mode === 'freeze';
      }
      sendJson(request.method, response, ready ? 200 : 503, {
        status: ready ? 'ready' : 'unavailable',
        dispatchFrozen,
      });
      return;
    }
  });

  const waitForNativeStop = async (): Promise<void> => {
    if (!nativeStoppedPromise) return;
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        nativeStoppedPromise,
        new Promise<void>((resolve) => {
          timer = setTimeout(() => {
            server.closeAllConnections();
            resolve();
          }, closeTimeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  return {
    listen() {
      if (closed) {
        return Promise.reject(new Error('probe server is closed'));
      }
      listenPromise ??= new Promise<void>((resolve, reject) => {
        rejectListen = reject;
        queueMicrotask(() => {
          if (closed) {
            if (!listenSettled) {
              listenSettled = true;
              reject(new Error('probe server closed during startup'));
            }
            return;
          }
          nativeListenStarted = true;
          nativeStoppedPromise = new Promise<void>((stopResolve) => {
            resolveNativeStopped = stopResolve;
            server.once('close', stopResolve);
          });
          const onError = (error: Error): void => {
            resolveNativeStopped?.();
            closed = true;
            if (!listenSettled) {
              listenSettled = true;
              reject(error);
            }
          };
          server.once('error', onError);
          server.listen({ port: options.port, host, signal: listenAbort.signal }, () => {
            server.off('error', onError);
            if (closed) {
              listenAbort.abort();
              if (!listenSettled) {
                listenSettled = true;
                reject(new Error('probe server closed during startup'));
              }
              return;
            }
            listenSettled = true;
            resolve();
          });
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
        }
        if (!nativeListenStarted) {
          return;
        }
        listenAbort.abort();
        await waitForNativeStop();
      })();
      return closePromise;
    },
  };
}
