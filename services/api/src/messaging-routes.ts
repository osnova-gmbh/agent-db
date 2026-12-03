import type { ApiMessagingPort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { parseMessageIntent } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';
export async function dispatchMessagingHttp(
  method: string,
  url: URL,
  identity: RequestIdentity,
  body: unknown,
  port: ApiMessagingPort | undefined,
): Promise<{ status: number; body: unknown } | undefined> {
  const match = /^\/v1\/messages\/([0-9a-f-]{36})(\/cancel)?$/.exec(url.pathname);
  if (url.pathname !== '/v1/messages' && !match) return undefined;
  if (!port) throw new HttpCommandError('capability_not_installed', 'messaging unavailable', 503);
  if (method === 'POST' && !match)
    return { status: 202, body: await port.accept(identity, parseMessageIntent(body)) };
  const raw = (
    body !== null && typeof body === 'object' && !Array.isArray(body) ? body : {}
  ) as Record<string, unknown>;
  const recipient = method === 'POST' ? raw['recipientId'] : url.searchParams.get('recipientId');
  if (typeof recipient !== 'string' || !recipient.length || recipient.length > 256)
    throw new HttpCommandError('validation_failed', 'recipientId');
  if (method === 'GET' && match && !match[2])
    return { status: 200, body: await port.get(identity, recipient, match[1]!) };
  if (method === 'GET' && !match) {
    const limit = url.searchParams.get('limit') ?? '20';
    if (!/^[1-9][0-9]{0,2}$/.test(limit))
      throw new HttpCommandError('validation_failed', 'page size');
    return {
      status: 200,
      body: await port.list(
        identity,
        recipient,
        Number(limit),
        url.searchParams.get('after') ?? undefined,
      ),
    };
  }
  if (method === 'POST' && match?.[2]) {
    if (
      !raw ||
      Object.keys(raw).some((k) => !['recipientId', 'messageId'].includes(k)) ||
      typeof raw['messageId'] !== 'string' ||
      !raw['messageId'].length ||
      raw['messageId'].length > 256
    )
      throw new HttpCommandError('validation_failed', 'cancel message');
    return {
      status: 200,
      body: await port.cancel(identity, recipient, match[1]!, raw['messageId']),
    };
  }
  throw new HttpCommandError('route_not_found');
}
