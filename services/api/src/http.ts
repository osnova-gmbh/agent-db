import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import type { ApiRequestUnitOfWorkPort } from '@agentdb/application';
import {
  isErrorCode,
  parseActivateTenantRequest,
  parseCreateMembershipRequest,
  parseCreateTenantRequest,
  parseResolvePrincipalRequest,
  type RequestIdentity,
} from '@agentdb/contracts';

export interface CallerIdentity {
  principalId: string;
  kind: string;
  status: string;
}

export interface CallerDirectory {
  lookup(issuer: string, subject: string): Promise<CallerIdentity | undefined>;
}

export class HttpCommandError extends Error {
  readonly code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.code = code;
  }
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

function errorBody(code: string, correlationId: string): Record<string, unknown> {
  return {
    code: isErrorCode(code) ? code : 'validation_failed',
    message: 'request failed',
    correlationId,
    retryable: false,
    details: {},
  };
}

function statusFor(code: string): number {
  if (code === 'authentication_required') return 401;
  if (code === 'permission_denied' || code === 'tenant_scope_violation') return 403;
  if (code === 'not_found' || code === 'route_not_found') return 404;
  if (
    code === 'version_conflict' ||
    code === 'idempotency_conflict' ||
    code === 'invalid_transition'
  ) {
    return 409;
  }
  return 400;
}

export function createAdminHttpServer(options: {
  unitOfWork: ApiRequestUnitOfWorkPort;
  directory: CallerDirectory;
  port: number;
  host?: string;
}): AdminHttpServer {
  const host = options.host ?? '127.0.0.1';
  const serverImpl = createServer((request, response) => {
    void handle(request, response);
  });

  async function authenticate(request: IncomingMessage): Promise<RequestIdentity> {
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
    const scope = identity.kind === 'platform_admin' && !tenantHeader ? 'platform' : 'tenant';
    const resolved: RequestIdentity = {
      scope,
      principalId: identity.principalId,
      requestId: header(request, 'x-agentdb-request-id') ?? randomUUID(),
      correlationId,
    };
    if (tenantHeader) resolved.tenantId = tenantHeader;
    return resolved;
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const correlationId = header(request, 'x-agentdb-correlation-id') ?? randomUUID();
    try {
      const url = new URL(request.url ?? '/', 'http://api.local');
      if (request.method !== 'POST') {
        sendJson(response, 404, errorBody('route_not_found', correlationId));
        return;
      }
      const identity = await authenticate(request);
      const idempotencyKey = header(request, 'idempotency-key');
      if (!idempotencyKey) {
        sendJson(response, 400, errorBody('validation_failed', identity.correlationId));
        return;
      }
      const body = await readBody(request);
      const result = await dispatch(url.pathname, identity, idempotencyKey, body);
      sendJson(response, result.status, result.body);
    } catch (error) {
      const code =
        error instanceof HttpCommandError
          ? error.code
          : error instanceof Error
            ? error.message
            : 'validation_failed';
      sendJson(response, statusFor(code), errorBody(code, correlationId));
    }
  }

  async function dispatch(
    path: string,
    identity: RequestIdentity,
    idempotencyKey: string,
    body: unknown,
  ): Promise<{ status: number; body: unknown }> {
    const activate = /^\/v1\/admin\/tenants\/([0-9a-f-]{36})\/activate$/.exec(path);
    return options.unitOfWork.run(identity, async (scope) => {
      if (path === '/v1/admin/tenants') {
        const input = parseCreateTenantRequest(body);
        return {
          status: 201,
          body: await scope.commands.execute({
            name: 'admin.tenants.create',
            input: { ...input, idempotencyKey },
          }),
        };
      }
      if (activate) {
        const input = parseActivateTenantRequest(body);
        return {
          status: 200,
          body: await scope.commands.execute({
            name: 'admin.tenants.activate',
            input: {
              tenantId: activate[1],
              expectedVersion: input.expectedVersion,
              idempotencyKey,
            },
          }),
        };
      }
      if (path === '/v1/admin/principals/resolve') {
        const input = parseResolvePrincipalRequest(body);
        const resolved = (await scope.commands.execute({
          name: 'admin.principals.resolve',
          input: { ...input, idempotencyKey },
        })) as { created?: boolean };
        return { status: resolved.created ? 201 : 200, body: resolved };
      }
      if (path === '/v1/admin/memberships') {
        const input = parseCreateMembershipRequest(body);
        return {
          status: 201,
          body: await scope.commands.execute({
            name: 'admin.memberships.create',
            input: { ...input, idempotencyKey },
          }),
        };
      }
      throw new HttpCommandError('route_not_found', path);
    });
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
