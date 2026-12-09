import type { ApiMessagingPort, MessageRequestContext, MessageTracer } from '@agentdb/application';
import { propagatingTracer } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { parseMessageIntent } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type MessagingResult = { status: number; body: unknown; headers?: Record<string, string> };

/** Inbound trace context and the tracer for the message route's server span. */
export interface MessagingTrace {
  tracer?: MessageTracer;
  traceparent?: string;
}

function operation(method: string, match: RegExpExecArray | null): string {
  if (method === 'POST') return match ? 'cancel' : 'accept';
  return match ? 'get' : 'list';
}

export async function dispatchMessagingHttp(
  method: string,
  url: URL,
  identity: RequestIdentity,
  body: unknown,
  port: ApiMessagingPort | undefined,
  trace: MessagingTrace = {},
): Promise<MessagingResult | undefined> {
  const match = /^\/v1\/messages\/([^/]+)(\/cancel)?$/.exec(url.pathname);
  if (url.pathname !== '/v1/messages' && !match) return undefined;
  const span = (trace.tracer ?? propagatingTracer).start(
    `message.${operation(method, match)}`,
    trace.traceparent,
    {
      ...(identity.tenantId ? { 'cogit.tenant_id': identity.tenantId } : {}),
      'cogit.principal_id': identity.principalId,
    },
  );
  const context: MessageRequestContext = { traceparent: span.traceparent };
  try {
    const result = await route(method, url, match, identity, body, port, context);
    const headers: Record<string, string> = {};
    if (context.replay !== undefined)
      headers['x-agentdb-message-replay'] = context.replay ? 'true' : 'false';
    if (context.messageTraceparent)
      headers['x-agentdb-message-traceparent'] = context.messageTraceparent;
    span.end({ 'cogit.status': result.status });
    return Object.keys(headers).length ? { ...result, headers } : result;
  } catch (error) {
    span.end({}, true);
    throw error;
  }
}

async function route(
  method: string,
  url: URL,
  match: RegExpExecArray | null,
  identity: RequestIdentity,
  body: unknown,
  port: ApiMessagingPort | undefined,
  context: MessageRequestContext,
): Promise<MessagingResult> {
  if (match && !UUID.test(match[1]!)) throw new HttpCommandError('validation_failed', 'taskId');
  if (!port) throw new HttpCommandError('capability_not_installed', 'messaging unavailable', 503);
  if (method === 'POST' && !match)
    return { status: 202, body: await port.accept(identity, parseMessageIntent(body), context) };
  const raw = (
    body !== null && typeof body === 'object' && !Array.isArray(body) ? body : {}
  ) as Record<string, unknown>;
  const recipient = method === 'POST' ? raw['recipientId'] : url.searchParams.get('recipientId');
  if (typeof recipient !== 'string' || !recipient.length || recipient.length > 256)
    throw new HttpCommandError('validation_failed', 'recipientId');
  if (method === 'GET' && match && !match[2])
    return { status: 200, body: await port.get(identity, recipient, match[1]!, context) };
  if (method === 'GET' && !match) {
    const limit = url.searchParams.get('limit') ?? '20';
    const after = url.searchParams.get('after');
    if (after !== null && !UUID.test(after))
      throw new HttpCommandError('validation_failed', 'after');
    if (!/^[1-9][0-9]{0,2}$/.test(limit))
      throw new HttpCommandError('validation_failed', 'page size');
    return {
      status: 200,
      body: await port.list(identity, recipient, Number(limit), after ?? undefined),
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
      body: await port.cancel(identity, recipient, match[1]!, raw['messageId'], context),
    };
  }
  throw new HttpCommandError('route_not_found');
}
