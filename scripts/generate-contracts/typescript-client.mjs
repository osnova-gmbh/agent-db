import {
  isCaseGraph,
  isCapabilityGrantPage,
  isModuleReadiness,
  isMessageRead,
  isPaginated,
} from './operation-rules.mjs';
import { buildTypeAliases } from './schema-to-typescript.mjs';

function pathTemplate(template) {
  return template.replace(/\{([a-zA-Z]+)\}/g, '${encodeURIComponent(path.$1)}');
}

function buildMethod(operation) {
  if (isMessageRead(operation)) {
    const list = operation.operationId === 'listMessages';
    const args = list ? '' : 'path: { taskId: string }, ';
    const pagination = list ? '; limit?: number; after?: string' : '';
    return `  async ${operation.operationId}(${args}query: { recipientId: string${pagination} }, options?: AgentDbRequestOptions): Promise<${operation.response}> {
    const queryParams = new URLSearchParams({ recipientId: query.recipientId });
${list ? "    if (query.limit !== undefined) queryParams.set('limit', String(query.limit));\n    if (query.after !== undefined) queryParams.set('after', query.after);" : ''}
    return this.request('GET', \`${pathTemplate(operation.path)}?\${queryParams}\`, undefined, '${operation.auth}', options);
  }`;
  }
  if (operation.responseContentType === 'application/octet-stream') {
    const params = [...operation.path.matchAll(/\{([a-zA-Z]+)\}/g)].map((match) => match[1]);
    return `  async ${operation.operationId}(path: { ${params.map((p) => p + ': string').join('; ')} }, options?: AgentDbRequestOptions): Promise<Uint8Array> {
      return this.readBinary(\`${pathTemplate(operation.path)}\`, '${operation.auth}', options);
    }`;
  }
  if (operation.requestContentType === 'application/octet-stream') {
    const pathParams = [...operation.path.matchAll(/\{([a-zA-Z]+)\}/g)].map((match) => match[1]);
    const args = ['body: Uint8Array | ArrayBuffer | string'];
    if (pathParams.length > 0) {
      args.push(`path: { ${pathParams.map((param) => `${param}: string`).join('; ')} }`);
    }
    if (operation.auth !== 'public') args.push('options?: AgentDbRequestOptions');
    const pathExpr =
      pathParams.length > 0 ? `\`${pathTemplate(operation.path)}\`` : `'${operation.path}'`;
    return `  async ${operation.operationId}(${args.join(', ')}): Promise<${operation.response}> {
    return this.requestBinary('${operation.method}', ${pathExpr}, body, '${operation.auth}'${operation.auth !== 'public' ? ', options' : ''});
  }`;
  }
  const pathParams = [...operation.path.matchAll(/\{([a-zA-Z]+)\}/g)].map((match) => match[1]);
  const args = [];
  if (operation.request) args.push(`input: ${operation.request}`);
  if (pathParams.length > 0) {
    args.push(`path: { ${pathParams.map((param) => `${param}: string`).join('; ')} }`);
  }
  if (isPaginated(operation)) {
    args.push(
      isCaseGraph(operation)
        ? 'query?: { limit?: number; after?: string; edgeLimit?: number; edgeAfter?: string; purpose?: string }'
        : isCapabilityGrantPage(operation)
          ? 'query?: { limit?: number; after?: string }'
          : 'query?: { limit?: number; after?: string; purpose?: string }',
    );
  }
  if (isModuleReadiness(operation)) {
    args.push('query: { installationId: string }');
  }
  if (operation.auth !== 'public') args.push('options?: AgentDbRequestOptions');
  const bodyArg =
    operation.operationId === 'acceptMessage'
      ? 'parseMessageIntent(input)'
      : operation.request
        ? 'input'
        : 'undefined';
  if (isPaginated(operation)) {
    return `  async ${operation.operationId}(${args.join(', ')}): Promise<${operation.response}> {
    const resolvedPath = \`${pathTemplate(operation.path)}\`;
    const queryParams = new URLSearchParams();
    if (query?.limit !== undefined) queryParams.set('limit', String(query.limit));
    if (query?.after) queryParams.set('after', query.after);
${isCaseGraph(operation) ? "    if (query?.edgeLimit !== undefined) queryParams.set('edgeLimit', String(query.edgeLimit));\n    if (query?.edgeAfter) queryParams.set('edgeAfter', query.edgeAfter);" : ''}
${isCapabilityGrantPage(operation) ? '' : "    if (query?.purpose) queryParams.set('purpose', query.purpose);"}
    const suffix = queryParams.toString();
    return this.request('${operation.method}', suffix ? \`\${resolvedPath}?\${suffix}\` : resolvedPath, ${bodyArg}, '${operation.auth}'${operation.auth !== 'public' ? ', options' : ''});
  }`;
  }
  if (isModuleReadiness(operation)) {
    return `  async ${operation.operationId}(${args.join(', ')}): Promise<${operation.response}> {
    const queryParams = new URLSearchParams({ installationId: query.installationId });
    return this.request('${operation.method}', \`${operation.path}?\${queryParams}\`, ${bodyArg}, '${operation.auth}', options);
  }`;
  }
  const pathExpr =
    pathParams.length > 0 ? `\`${pathTemplate(operation.path)}\`` : `'${operation.path}'`;
  const response = operation.emptyStatus ? `${operation.response} | undefined` : operation.response;
  return `  async ${operation.operationId}(${args.join(', ')}): Promise<${response}> {
    return this.request('${operation.method}', ${pathExpr}, ${bodyArg}, '${operation.auth}'${operation.auth !== 'public' ? ', options' : ''});
  }`;
}

export function buildTypeScriptClient({ catalog, schemaRegistry, catalogSchemaNames }) {
  const typeBlock = buildTypeAliases(schemaRegistry, catalogSchemaNames);
  const methods = catalog.operations.map((operation) => buildMethod(operation)).join('\n\n');
  const authClasses =
    "'public' | 'platformAdmin' | 'tenantAdmin' | 'client' | 'clientOrAttempt' | 'poolWorker' | 'attempt' | 'providerCallback' | 'providerDispatch'";

  return `import { parseMessageIntent, type AgentDbError, type ErrorCode } from '@agentdb/contracts';

export const SDK_SURFACE = '${catalog.sdk}' as const;
export const SDK_PACKAGE_VERSION = '${catalog.sdk.split('/')[1] ?? catalog.sdk}' as const;

${typeBlock}

export type AgentDbAuthClass = ${authClasses};

export interface AgentDbRequestOptions {
  bearerToken?: string;
  serviceToken?: string;
  attemptToken?: string;
  workerRequestId?: string;
  providerSignature?: string;
  providerTimestamp?: string;
  idempotencyKey?: string;
}

export class AgentDbClientError extends Error {
  readonly code: ErrorCode | string;
  readonly correlationId: string;
  readonly retryable: boolean;
  readonly details: Readonly<Record<string, string | number | boolean | null>>;
  readonly status: number;

  constructor(status: number, body: AgentDbError) {
    super(body.message);
    this.name = 'AgentDbClientError';
    this.code = body.code;
    this.correlationId = body.correlationId;
    this.retryable = body.retryable;
    this.details = body.details;
    this.status = status;
  }
}

export interface AgentDbClientOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

function authHeaders(auth: AgentDbAuthClass, options?: AgentDbRequestOptions): Record<string, string> {
  const headers: Record<string, string> = {};
  if (!options) return headers;
  if (['platformAdmin', 'tenantAdmin', 'client', 'providerDispatch'].includes(auth) && options.bearerToken) {
    headers.authorization = \`Bearer \${options.bearerToken}\`;
  }
  if (auth === 'poolWorker' && options.serviceToken) {
    headers.authorization = \`Bearer \${options.serviceToken}\`;
  }
  if (auth === 'clientOrAttempt' && !options.attemptToken && options.bearerToken) {
    headers.authorization = \`Bearer \${options.bearerToken}\`;
  }
  if (auth === 'attempt' || (auth === 'clientOrAttempt' && options.attemptToken)) {
    if (options.serviceToken) headers.authorization = \`Bearer \${options.serviceToken}\`;
    if (options.attemptToken) headers['x-agentdb-attempt-token'] = options.attemptToken;
    if (options.workerRequestId) headers['x-agentdb-worker-request-id'] = options.workerRequestId;
  }
  if (auth === 'providerCallback' && options.providerSignature) {
    headers['x-agentdb-signature'] = options.providerSignature;
  }
  if (auth === 'providerCallback' && options.providerTimestamp) {
    headers['x-agentdb-timestamp'] = options.providerTimestamp;
  }
  if (options.idempotencyKey) headers['idempotency-key'] = options.idempotencyKey;
  return headers;
}

function isAgentDbError(value: unknown): value is AgentDbError {
  if (!value || typeof value !== 'object') return false;
  const body = value as Record<string, unknown>;
  return (
    typeof body.code === 'string' &&
    typeof body.message === 'string' &&
    typeof body.correlationId === 'string' &&
    typeof body.retryable === 'boolean' &&
    typeof body.details === 'object' &&
    body.details !== null
  );
}

export class AgentDbClient {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: AgentDbClientOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async request<T>(
    method: string,
    path: string,
    input: unknown,
    auth: AgentDbAuthClass,
    requestOptions?: AgentDbRequestOptions,
  ): Promise<T> {
    const headers: Record<string, string> = {
      accept: 'application/json',
      ...authHeaders(auth, requestOptions),
    };
    const init: RequestInit = { method, headers, redirect: 'error' };
    if (method !== 'GET') {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(input ?? {});
    }
    const response = await this.fetchImpl(\`\${this.options.baseUrl}\${path}\`, init);
    const text = await response.text();
    const body = text.length > 0 ? (JSON.parse(text) as unknown) : undefined;
    if (response.status >= 200 && response.status < 300) {
      return body as T;
    }
    if (isAgentDbError(body)) {
      throw new AgentDbClientError(response.status, body);
    }
    throw new AgentDbClientError(response.status, {
      code: 'validation_failed',
      message: 'unexpected error response',
      correlationId: '00000000-0000-4000-8000-000000000000',
      retryable: false,
      details: {},
    });
  }

  async readBinary(path: string, auth: AgentDbAuthClass, options?: AgentDbRequestOptions): Promise<Uint8Array> {
    const response = await this.fetchImpl(\`\${this.options.baseUrl}\${path}\`, { redirect: 'error', headers: { accept: 'application/octet-stream', ...authHeaders(auth, options) } });
    if (!response.ok) {
      const error: unknown = await response.json();
      if (isAgentDbError(error)) throw new AgentDbClientError(response.status, error);
      throw new Error('Unexpected artifact error response');
    }
    if (!response.body) throw new Error('Missing artifact body');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > (auth === 'client' ? 104857600 : 5000000)) { await reader.cancel(); throw new Error('Artifact exceeds limit'); }
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return bytes;
  }

  async requestBinary<T>(
    method: string,
    path: string,
    body: Uint8Array | ArrayBuffer | string,
    auth: AgentDbAuthClass,
    requestOptions?: AgentDbRequestOptions,
  ): Promise<T> {
    const headers: Record<string, string> = {
      accept: 'application/json',
      'content-type': 'application/octet-stream',
      ...authHeaders(auth, requestOptions),
    };
    const payload =
      typeof body === 'string'
        ? body
        : body instanceof Uint8Array
          ? body
          : new Uint8Array(body);
    const response = await this.fetchImpl(\`\${this.options.baseUrl}\${path}\`, {
      method,
      headers,
      redirect: 'error',
      body: payload,
    });
    const text = await response.text();
    const parsed = text.length > 0 ? (JSON.parse(text) as unknown) : undefined;
    if (response.status >= 200 && response.status < 300) {
      return parsed as T;
    }
    if (isAgentDbError(parsed)) {
      throw new AgentDbClientError(response.status, parsed);
    }
    throw new AgentDbClientError(response.status, {
      code: 'validation_failed',
      message: 'unexpected error response',
      correlationId: '00000000-0000-4000-8000-000000000000',
      retryable: false,
      details: {},
    });
  }

${methods}
}
`;
}
