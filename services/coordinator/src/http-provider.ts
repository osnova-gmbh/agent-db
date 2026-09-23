import type {
  ActionProviderAdapter,
  ProviderDispatchRequest,
  ProviderStatusRequest,
} from './provider.js';
export interface HttpActionProviderOptions {
  endpoint: string;
  agentDbBaseUrl: string;
  timeoutMs?: number;
  allowLoopbackHttp?: boolean;
}
function checkedUrl(raw: string, allowHttp: boolean): URL {
  const url = new URL(raw);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' &&
      !(
        allowHttp &&
        url.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      ))
  )
    throw new Error('invalid provider endpoint configuration');
  return url;
}
export function createHttpActionProviderAdapter(
  options: HttpActionProviderOptions,
): ActionProviderAdapter {
  const endpoint = checkedUrl(options.endpoint, options.allowLoopbackHttp === true);
  const agentDb = checkedUrl(options.agentDbBaseUrl, options.allowLoopbackHttp === true);
  const timeoutMs = options.timeoutMs ?? 120000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 240000)
    throw new Error('invalid provider timeout');
  async function send(
    kind: 'dispatch' | 'status',
    request: ProviderDispatchRequest | ProviderStatusRequest,
  ): Promise<Record<string, unknown>> {
    if (
      !request.attemptId ||
      !request.dispatchToken ||
      !/^[0-9a-f]{64}$/.test(request.dispatchToken)
    )
      throw new Error('provider authority required');
    const url = new URL(endpoint);
    url.pathname = url.pathname.replace(/\/$/, '') + '/' + kind;
    const context = new URL(agentDb);
    context.pathname = '/v1/provider-dispatches/' + request.attemptId;
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        dispatchContextUrl: context.href,
        dispatchToken: request.dispatchToken,
      }),
    });
    if (!response.ok) throw new Error('provider response unavailable');
    const reader = response.body?.getReader();
    if (!reader) throw new Error('provider response missing');
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 65536) throw new Error('provider response too large');
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    const result: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!result || typeof result !== 'object' || Array.isArray(result))
      throw new Error('invalid provider response');
    return result as Record<string, unknown>;
  }
  return {
    async dispatch(request) {
      const result = await send('dispatch', request);
      const status = result['status'];
      if (status !== 'succeeded' && status !== 'failed' && status !== 'timeout')
        throw new Error('invalid provider status');
      return { status };
    },
    async lookupStatus(request) {
      const result = await send('status', request);
      const status = result['status'];
      if (status !== 'applied' && status !== 'not_applied' && status !== 'unknown')
        throw new Error('invalid provider status');
      return status;
    },
  };
}
