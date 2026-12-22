import type { RequestIdentity } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number) => Result;
type Query = (name: string, input: Record<string, unknown>) => Result;

const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const QUEUE_PARAMS = new Set(['definition_id', 'limit', 'after']);
const OUTBOX_PARAMS = new Set(['limit']);
const STATS_PARAMS = new Set(['definition_id']);

function requireTenantScope(identity: RequestIdentity): void {
  if (identity.scope !== 'tenant' || !identity.tenantId) {
    throw new HttpCommandError('permission_denied', 'tenant scope required');
  }
}

function listInput(
  raw: Readonly<Record<string, string>> | undefined,
  allowed: ReadonlySet<string>,
): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw ?? {})) {
    if (!allowed.has(key)) throw new HttpCommandError('validation_failed', key);
    if (key === 'definition_id') input['definitionId'] = value;
    else if (key === 'limit') {
      const limit = Number(value);
      if (!/^[0-9]{1,3}$/.test(value) || limit < 1 || limit > 500) {
        throw new HttpCommandError('validation_failed', 'limit');
      }
      input['limit'] = limit;
    } else input[key] = value;
  }
  return input;
}

function reasonBody(body: unknown): { reason: string } {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpCommandError('validation_failed', 'body');
  }
  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== 'reason') throw new HttpCommandError('validation_failed', key);
  }
  const reason = record['reason'];
  if (typeof reason !== 'string' || reason.trim().length === 0 || reason.length > 1024) {
    throw new HttpCommandError('validation_failed', 'reason');
  }
  return { reason };
}

/**
 * The v2 cleanup surface of the single queue and of the shared outbox (CONTEXT §3.2):
 * dead-letter list, redrive and discard, and the read-only queue stats. Authorization
 * (tenant admin or operator for redrive and discard) and auditing live in SQL.
 */
export async function dispatchQueueCleanupHttp(
  method: string,
  path: string,
  body: unknown,
  identity: RequestIdentity,
  command: Command,
  query: Query,
  rawQuery?: Readonly<Record<string, string>>,
): Promise<{ status: number; body: unknown } | undefined> {
  if (method === 'GET') {
    if (path === '/v1/queue/dead') {
      requireTenantScope(identity);
      return query('queue.dead.list', listInput(rawQuery, QUEUE_PARAMS));
    }
    if (path === '/v1/queue/stats') {
      requireTenantScope(identity);
      return query('queue.stats', listInput(rawQuery, STATS_PARAMS));
    }
    if (path === '/v1/outbox/dead') {
      requireTenantScope(identity);
      return query('outbox.dead.list', listInput(rawQuery, OUTBOX_PARAMS));
    }
    return undefined;
  }
  if (method !== 'POST') return undefined;
  const item = new RegExp(`^/v1/queue/dead/(${ID})/(redrive|discard)$`).exec(path);
  if (item) {
    requireTenantScope(identity);
    return command(
      item[2] === 'redrive' ? 'queue.dead.redrive' : 'queue.dead.discard',
      { itemId: item[1], ...reasonBody(body) },
      200,
    );
  }
  const delivery = new RegExp(`^/v1/outbox/dead/(${ID})/(redrive|discard)$`).exec(path);
  if (delivery) {
    requireTenantScope(identity);
    return command(
      delivery[2] === 'redrive' ? 'outbox.dead.redrive' : 'outbox.dead.discard',
      { deliveryId: delivery[1], ...reasonBody(body) },
      200,
    );
  }
  return undefined;
}
