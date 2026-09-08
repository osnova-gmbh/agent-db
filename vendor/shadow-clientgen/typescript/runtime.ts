export const DEFAULT_TIMEOUT_MS = 60_000;
export const DEFAULT_RETRY_COUNT = 2;
export const DEFAULT_RETRY_METHODS = ['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE'] as const;

export type RetryMethod = (typeof DEFAULT_RETRY_METHODS)[number];

export interface RetryPolicy {
  retries: number;
  allowedMethods?: readonly string[];
}

export interface AgentDbClientConfig {
  baseUrl?: string;
  accessToken?: string | (() => string | Promise<string>);
  timeoutMs?: number;
  retries?: number | RetryPolicy;
  headers?: Record<string, string>;
  fetchApi?: typeof fetch;
}

const REDACTED = '[redacted]';
const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-agentdb-attempt-token',
  'x-attempt-token',
  'idempotency-key',
  'x-agentdb-signature',
  'x-agentdb-timestamp',
]);

export function redactHeaders(headers?: HeadersInit): Record<string, string> | undefined {
  if (headers == null) {
    return undefined;
  }
  const entries: Array<[string, string]> = [];
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    headers.forEach((value, name) => {
      entries.push([name, value]);
    });
  } else if (Array.isArray(headers)) {
    for (const [name, value] of headers) {
      entries.push([name, String(value)]);
    }
  } else {
    for (const [name, value] of Object.entries(headers)) {
      entries.push([name, String(value)]);
    }
  }
  const redacted: Record<string, string> = {};
  for (const [name, value] of entries) {
    redacted[name] = SENSITIVE_HEADER_NAMES.has(name.toLowerCase()) ? REDACTED : value;
  }
  return redacted;
}

export function redactedExceptionMessage(
  kind: string,
  status?: number,
  headers?: HeadersInit,
): string {
  return `${kind}: status=${status == null ? 'unknown' : String(status)} headers=${JSON.stringify(redactHeaders(headers))} body=${REDACTED}`;
}

export class AgentDbResponseError extends Error {
  override name = 'AgentDbResponseError';
  constructor(
    public response: Response,
    requestHeaders?: HeadersInit,
  ) {
    super(
      redactedExceptionMessage(
        'AgentDbResponseError',
        response.status,
        requestHeaders ?? response.headers,
      ),
    );
  }
}

export class AgentDbFetchError extends Error {
  override name = 'AgentDbFetchError';
  constructor(
    public cause: unknown,
    requestHeaders?: HeadersInit,
  ) {
    super(redactedExceptionMessage('AgentDbFetchError', undefined, requestHeaders));
  }
}

function resolveRetries(retries: AgentDbClientConfig['retries']): RetryPolicy {
  if (retries == null) {
    return { retries: DEFAULT_RETRY_COUNT, allowedMethods: DEFAULT_RETRY_METHODS };
  }
  if (typeof retries === 'number') {
    return { retries, allowedMethods: DEFAULT_RETRY_METHODS };
  }
  return {
    retries: retries.retries,
    allowedMethods: retries.allowedMethods ?? DEFAULT_RETRY_METHODS,
  };
}

function mergeAbortSignals(
  existing: AbortSignal | null | undefined,
  timeoutMs: number,
): AbortSignal | undefined {
  const timeoutSignal =
    timeoutMs > 0 && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(timeoutMs)
      : undefined;
  if (existing && timeoutSignal && typeof AbortSignal.any === 'function') {
    return AbortSignal.any([existing, timeoutSignal]);
  }
  return existing ?? timeoutSignal;
}

function isRetryableError(error: unknown, callerSignal?: AbortSignal | null): boolean {
  if (callerSignal?.aborted) {
    return false;
  }
  if (error instanceof AgentDbFetchError) {
    return true;
  }
  return error instanceof Error && error.name === 'AbortError';
}

export function createAgentDbFetch(config: AgentDbClientConfig = {}): typeof fetch {
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const policy = resolveRetries(config.retries);
  const allowed = new Set(policy.allowedMethods ?? DEFAULT_RETRY_METHODS);
  const fetchImpl = config.fetchApi ?? fetch;

  return async (input, init) => {
    const method = (init?.method ?? 'GET').toUpperCase();
    const maxAttempts = allowed.has(method) ? Math.max(0, policy.retries) + 1 : 1;
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const requestInit: RequestInit = {
        ...init,
        signal: mergeAbortSignals(init?.signal, timeoutMs),
      };
      try {
        const response = await fetchImpl(input, requestInit);
        if (!response.ok) {
          throw new AgentDbResponseError(response, requestInit.headers);
        }
        return response;
      } catch (error) {
        if (error instanceof AgentDbResponseError) {
          throw error;
        }
        lastError = new AgentDbFetchError(error, requestInit.headers);
        if (attempt >= maxAttempts || !isRetryableError(lastError, init?.signal)) {
          throw lastError;
        }
      }
    }
    throw lastError;
  };
}

export function resolveRetryPolicy(retries: AgentDbClientConfig['retries']): RetryPolicy {
  return resolveRetries(retries);
}
