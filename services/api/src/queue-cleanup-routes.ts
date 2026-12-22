import {
  parseDeadOutboundListQuery,
  parseDeadQueueListQuery,
  parseQueueCleanupRequest,
  parseQueueStatsQuery,
  type RequestIdentity,
} from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number) => Result;
type Query = (name: string, input: Record<string, unknown>) => Result;

const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const QUEUE_ITEM = new RegExp(`^/v1/queue/dead/(${ID})/(redrive|discard)$`);
const OUTBOX_DELIVERY = new RegExp(`^/v1/outbox/dead/(${ID})/redrive$`);

/** Reads are scoped to the caller's own tenant. */
function requireTenant(identity: RequestIdentity): void {
  if (identity.scope !== 'tenant' || !identity.tenantId) {
    throw new HttpCommandError('permission_denied', 'tenant scope required');
  }
}

/**
 * Queue redrive and discard: a tenant admin or a platform operator (CONTEXT §3.2). The route
 * admits both scopes; SQL checks the tenant_admin membership and resolves the row's
 * tenant for a platform operator. Workers are refused here.
 */
function requireOperator(identity: RequestIdentity): void {
  if (identity.scope === 'platform') return;
  requireTenant(identity);
}

function parsed<T>(parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    const field = error instanceof Error ? error.message.replace(/^validation_failed:?/, '') : '';
    throw new HttpCommandError('validation_failed', field || 'queue cleanup request');
  }
}

/**
 * The v2 cleanup surface of the single queue and of the shared outbox (CONTEXT §3.2):
 * dead-letter list, redrive and discard, and the read-only queue stats.
 */
export function dispatchQueueCleanupHttp(
  method: string,
  path: string,
  body: unknown,
  identity: RequestIdentity,
  command: Command,
  query: Query,
  rawQuery?: Readonly<Record<string, string>>,
): Result | undefined {
  const raw = rawQuery ?? {};
  if (method === 'GET') {
    if (path === '/v1/queue/dead') {
      requireTenant(identity);
      return query('queue.dead.list', { ...parsed(() => parseDeadQueueListQuery(raw)) });
    }
    if (path === '/v1/queue/stats') {
      requireTenant(identity);
      return query('queue.stats', { ...parsed(() => parseQueueStatsQuery(raw)) });
    }
    if (path === '/v1/outbox/dead') {
      requireTenant(identity);
      return query('outbox.dead.list', { ...parsed(() => parseDeadOutboundListQuery(raw)) });
    }
    return undefined;
  }
  if (method !== 'POST') return undefined;
  const item = QUEUE_ITEM.exec(path);
  if (item) {
    requireOperator(identity);
    const { reason } = parsed(() => parseQueueCleanupRequest(body));
    const name = item[2] === 'redrive' ? 'queue.dead.redrive' : 'queue.dead.discard';
    return command(name, { itemId: item[1], reason }, 200);
  }
  const delivery = OUTBOX_DELIVERY.exec(path);
  if (delivery) {
    // core.outbox_redrive takes the tenant explicitly; it comes from the caller's tenant
    // context, so the outbox redrive is a tenant-admin route.
    requireTenant(identity);
    const { reason } = parsed(() => parseQueueCleanupRequest(body));
    return command('outbox.dead.redrive', { deliveryId: delivery[1], reason }, 200);
  }
  return undefined;
}
