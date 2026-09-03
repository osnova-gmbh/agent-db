import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import type {
  ApiArtifactTransferPort,
  ApiRequestUnitOfWorkPort,
  TelemetryPort,
} from '@agentdb/application';
import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';
import { authenticateHttpRequest, type HttpAuthPorts } from './auth-edge.js';
import { resolveHttpAuthClass } from './auth-catalog.js';
import { errorBody, HttpCommandError, statusFor } from './errors.js';
import { dispatchHttp } from './routes.js';
import { isFrozenDispatchPath } from './freeze.js';
import { handleArtifactUploadPut } from './artifact-upload.js';

export { HttpCommandError } from './errors.js';

export interface AdminHttpServer {
  listen(): Promise<void>;
  close(): Promise<void>;
  readonly address: () => string | undefined;
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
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

async function readRawBody(request: IncomingMessage): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function header(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

export function parseListQuery(url: URL): { limit?: number; after?: string } {
  const listQuery: { limit?: number; after?: string } = {};
  const limitRaw = url.searchParams.get('limit');
  if (limitRaw !== null) {
    const limit = Number(limitRaw);
    if (!Number.isInteger(limit) || limit < 1 || limit > 4096) {
      throw new HttpCommandError('validation_failed', 'limit');
    }
    listQuery.limit = limit;
  }
  const after = url.searchParams.get('after');
  if (after !== null) {
    if (after.length === 0 || after.length > 512) {
      throw new HttpCommandError('validation_failed', 'after');
    }
    listQuery.after = after;
  }
  return listQuery;
}

export function createAdminHttpServer(options: {
  unitOfWork: ApiRequestUnitOfWorkPort;
  auth: HttpAuthPorts;
  port: number;
  host?: string;
  artifacts?: ApiArtifactTransferPort;
  telemetry?: TelemetryPort;
  logging?: (record: Record<string, unknown>) => void;
  readiness?: () => Promise<{ dispatchFrozen: boolean }>;
}): AdminHttpServer {
  const host = options.host ?? '127.0.0.1';
  const serverImpl = createServer((request, response) => {
    void handle(request, response);
  });

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const started = Date.now();
    const correlationId = header(request, 'x-agentdb-correlation-id') ?? randomUUID();
    let requestPath = 'request';
    try {
      const url = new URL(request.url ?? '/', 'http://api.local');
      const method = request.method ?? 'GET';
      const path = url.pathname;
      requestPath = path;
      if (method === 'GET' && (path === '/health' || path === '/version')) {
        sendJson(
          response,
          200,
          path === '/health' ? { status: 'alive', service: 'api' } : RELEASE_MANIFEST.components,
        );
        return;
      }
      if (method === 'GET' && path === '/ready') {
        const frozen = options.readiness ? await options.readiness() : { dispatchFrozen: false };
        sendJson(response, 200, { status: 'ready', dispatchFrozen: frozen.dispatchFrozen });
        return;
      }
      const isProviderCallback = path.startsWith('/v1/provider-callbacks/');
      const rawBody =
        method === 'POST' && isProviderCallback ? await readRawBody(request) : undefined;
      const identity = await authenticateHttpRequest(request, path, method, rawBody, options.auth);
      const uploadContent =
        method === 'PUT' &&
        resolveHttpAuthClass(method, path) === 'client' &&
        /^\/v1\/artifact-uploads\/[0-9a-f-]{36}\/content$/.test(path);
      if (uploadContent && identity && options.artifacts) {
        const uploadId = path.split('/')[3] ?? '';
        const result = await handleArtifactUploadPut({
          uploadId,
          request,
          identity,
          unitOfWork: options.unitOfWork,
          artifacts: options.artifacts,
        });
        sendJson(response, 200, result);
        return;
      }
      if (method !== 'POST' && method !== 'GET') {
        sendJson(response, 404, errorBody('route_not_found', correlationId));
        return;
      }
      if (!identity) {
        sendJson(response, 401, errorBody('authentication_required', correlationId));
        return;
      }
      const idempotencyKey = header(request, 'idempotency-key');
      const body =
        method === 'POST'
          ? isProviderCallback
            ? JSON.parse(Buffer.from(rawBody!).toString('utf8'))
            : await readJsonBody(request)
          : {};
      const result = await options.unitOfWork.run(identity, async (scope) => {
        if (isFrozenDispatchPath(path)) {
          const status = (await scope.queries.execute({
            name: 'recovery.status',
            input: {},
          })) as { dispatchFrozen?: boolean };
          if (status.dispatchFrozen) {
            throw new HttpCommandError('permission_denied', 'recovery freeze', 503);
          }
        }
        const listQuery =
          method === 'GET' && (path.endsWith('/events') || path.endsWith('/timeline'))
            ? parseListQuery(url)
            : undefined;
        return dispatchHttp(method, path, identity, idempotencyKey, body, scope, listQuery);
      });
      if (method === 'GET' && /\/v1\/artifacts\/[^/]+\/content$/.test(path)) {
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
            path,
            status: 200,
            value: Date.now() - started,
          });
          return;
        }
      }
      sendJson(response, result.status, result.body);
      options.telemetry?.record('api.latency_ms', {
        path,
        status: result.status,
        value: Date.now() - started,
      });
      options.logging?.({
        service: 'api',
        path,
        status: result.status,
        durationMs: Date.now() - started,
        correlationId,
      });
    } catch (error) {
      const detail = (error as { detail?: string }).detail;
      const httpError = error instanceof HttpCommandError ? error : undefined;
      const errorCode =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string'
          ? error.code
          : undefined;
      const code =
        httpError?.code ??
        errorCode ??
        (error instanceof Error ? error.message : 'validation_failed');
      const frozen = httpError?.status === 503 || detail === 'recovery freeze';
      const status = statusFor(code, frozen ? 503 : httpError?.status);
      sendJson(response, status, errorBody(code, correlationId, status === 503));
      options.logging?.({
        service: 'api',
        path: requestPath,
        status,
        durationMs: Date.now() - started,
        correlationId,
        outcome: 'failure',
        errorCode: code,
      });
      options.telemetry?.record(
        status === 401 || status === 403 ? 'api.authorization_denied' : 'api.errors',
        { path: 'request', status, code },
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
