import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import type {
  ApiArtifactTransferPort,
  ApiRequestUnitOfWorkPort,
  TelemetryPort,
} from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';
import { errorBody, HttpCommandError, statusFor } from './errors.js';
import { dispatchHttp } from './routes.js';
import { isFrozenDispatchPath } from './freeze.js';

export { HttpCommandError } from './errors.js';

export interface CallerIdentity {
  principalId: string;
  kind: string;
  status: string;
}

export interface CallerDirectory {
  lookup(issuer: string, subject: string): Promise<CallerIdentity | undefined>;
}

export interface AdminHttpServer {
  listen(): Promise<void>;
  close(): Promise<void>;
  readonly address: () => string | undefined;
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new HttpCommandError('validation_failed', 'invalid json');
  }
}

function header(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

export function createAdminHttpServer(options: {
  unitOfWork: ApiRequestUnitOfWorkPort;
  directory: CallerDirectory;
  port: number;
  host?: string;
  artifacts?: ApiArtifactTransferPort;
  telemetry?: TelemetryPort;
  readiness?: () => Promise<{ dispatchFrozen: boolean }>;
}): AdminHttpServer {
  const host = options.host ?? '127.0.0.1';
  const serverImpl = createServer((request, response) => {
    void handle(request, response);
  });

  async function authenticate(request: IncomingMessage, path: string): Promise<RequestIdentity> {
    const issuer = header(request, 'x-agentdb-issuer');
    const subject = header(request, 'x-agentdb-subject');
    const correlationId = header(request, 'x-agentdb-correlation-id') ?? randomUUID();
    if (!issuer || !subject) {
      throw new HttpCommandError('authentication_required', 'missing identity');
    }
    const identity = await options.directory.lookup(issuer, subject);
    if (!identity || identity.status !== 'active') {
      throw new HttpCommandError('authentication_required', 'unknown identity');
    }
    const tenantHeader = header(request, 'x-agentdb-tenant-id');
    const workerPath = path.startsWith('/v1/worker/');
    const scope = workerPath
      ? 'worker'
      : identity.kind === 'platform_admin' && !tenantHeader
        ? 'platform'
        : 'tenant';
    if (scope === 'tenant' && !tenantHeader) {
      throw new HttpCommandError('authentication_required', 'tenant required');
    }
    const resolved: RequestIdentity = {
      scope,
      principalId: identity.principalId,
      requestId: header(request, 'x-agentdb-request-id') ?? randomUUID(),
      correlationId,
    };
    if (scope === 'tenant' && tenantHeader) resolved.tenantId = tenantHeader;
    return resolved;
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const started = Date.now();
    const correlationId = header(request, 'x-agentdb-correlation-id') ?? randomUUID();
    try {
      const url = new URL(request.url ?? '/', 'http://api.local');
      const method = request.method ?? 'GET';
      if (method !== 'POST' && method !== 'GET') {
        sendJson(response, 404, errorBody('route_not_found', correlationId));
        return;
      }
      if (method === 'GET' && (url.pathname === '/health' || url.pathname === '/version')) {
        sendJson(
          response,
          200,
          url.pathname === '/health'
            ? { status: 'alive', service: 'api' }
            : RELEASE_MANIFEST.components,
        );
        return;
      }
      if (method === 'GET' && url.pathname === '/ready') {
        const frozen = options.readiness ? await options.readiness() : { dispatchFrozen: false };
        sendJson(response, 200, { status: 'ready', dispatchFrozen: frozen.dispatchFrozen });
        return;
      }
      const identity = await authenticate(request, url.pathname);
      const idempotencyKey = header(request, 'idempotency-key');
      const body = method === 'POST' ? await readBody(request) : {};
      const result = await options.unitOfWork.run(identity, async (scope) => {
        if (isFrozenDispatchPath(url.pathname)) {
          const status = (await scope.queries.execute({
            name: 'recovery.status',
            input: {},
          })) as { dispatchFrozen?: boolean };
          if (status.dispatchFrozen) {
            throw new HttpCommandError('permission_denied', 'recovery freeze', 503);
          }
        }
        return dispatchHttp(method, url.pathname, identity, idempotencyKey, body, scope);
      });
      if (method === 'GET' && /\/v1\/artifacts\/[^/]+\/content$/.test(url.pathname)) {
        const record = result.body as Record<string, unknown>;
        const handle = typeof record['handle'] === 'string' ? record['handle'] : '';
        if (options.artifacts && handle) {
          const chunks: Uint8Array[] = [];
          for await (const chunk of await options.artifacts.get(handle)) chunks.push(chunk);
          const bytes = Buffer.concat(chunks);
          sendJson(response, 200, {
            ...record,
            content: bytes.toString('utf8'),
            sha256: record['sha256'],
          });
          options.telemetry?.record('api.latency_ms', {
            path: url.pathname,
            status: 200,
            value: Date.now() - started,
          });
          return;
        }
      }
      sendJson(response, result.status, result.body);
      options.telemetry?.record('api.latency_ms', {
        path: url.pathname,
        status: result.status,
        value: Date.now() - started,
      });
    } catch (error) {
      const detail = (error as { detail?: string }).detail;
      const httpError = error instanceof HttpCommandError ? error : undefined;
      const code =
        httpError?.code ?? (error instanceof Error ? error.message : 'validation_failed');
      const frozen = httpError?.status === 503 || detail === 'recovery freeze';
      const status = statusFor(code, frozen ? 503 : httpError?.status);
      sendJson(response, status, errorBody(code, correlationId, status === 503));
      options.telemetry?.record(
        status === 401 || status === 403 ? 'api.authorization_denied' : 'api.errors',
        {
          path: 'request',
          status,
          code,
        },
      );
    }
  }

  return {
    address: () => {
      const value = serverImpl.address();
      if (!value || typeof value === 'string') return undefined;
      return `http://${host}:${value.port}`;
    },
    listen() {
      return new Promise<void>((resolve, reject) => {
        serverImpl.listen(options.port, host, () => resolve());
        serverImpl.once('error', reject);
      });
    },
    close() {
      return new Promise<void>((resolve, reject) => {
        serverImpl.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}
