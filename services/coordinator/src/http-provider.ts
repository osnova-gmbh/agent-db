import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest, type RequestOptions } from 'node:https';
import { PQ_TLS_POLICY } from '@agentdb/platform-runtime';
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
  /** PEM trust roots to pin for the provider endpoint; the system store when absent. */
  ca?: string | Buffer;
}

const MAX_PROVIDER_RESPONSE_BYTES = 65536;

/**
 * TLS options of a provider call: the repository's PQ policy (TLS 1.3 only,
 * X25519MLKEM768), peer verification and optional pinned trust roots. The dispatch token
 * travels in this request, so classical-only or TLS 1.2 handshakes are refused.
 */
export function providerTlsOptions(ca?: string | Buffer): RequestOptions {
  return { ...PQ_TLS_POLICY, rejectUnauthorized: true, ...(ca ? { ca } : {}) };
}

/**
 * One POST to the fixed endpoint. Redirects are never followed (node:http has no redirect
 * handling, and any non-2xx status, a 3xx included, fails the call) and the response body is
 * capped. Plain http:// is reachable only for the loopback test endpoints checkedUrl admits.
 */
function postJson(
  url: URL,
  body: string,
  timeoutMs: number,
  ca: string | Buffer | undefined,
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const onResponse = (response: IncomingMessage): void => {
      const status = response.statusCode ?? 0;
      if (status < 200 || status >= 300) {
        response.resume();
        reject(new Error('provider response unavailable'));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_PROVIDER_RESPONSE_BYTES) {
          response.destroy(new Error('provider response too large'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('aborted', () => reject(new Error('provider response missing')));
      response.on('end', () => resolve(Buffer.concat(chunks)));
    };
    const common = {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(body)),
      },
    };
    const req =
      url.protocol === 'https:'
        ? httpsRequest(url, { ...common, ...providerTlsOptions(ca) }, onResponse)
        : httpRequest(url, common, onResponse);
    req.on('error', reject);
    req.end(body);
  });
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
    const raw = await postJson(
      url,
      JSON.stringify({
        dispatchContextUrl: context.href,
        dispatchToken: request.dispatchToken,
      }),
      timeoutMs,
      options.ca,
    );
    const result: unknown = JSON.parse(raw.toString('utf8'));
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
