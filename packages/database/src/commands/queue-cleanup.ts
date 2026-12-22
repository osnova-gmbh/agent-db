import { queryOne, queryRows, type SqlClient } from '../sql.js';

/**
 * Thin bindings over SQL owned by the domain migrations. Authorization, tenant
 * resolution for platform operators, idempotency and the audit event live in SQL.
 * - 000400 (`core.queue`): `cmd_list_dead_queue_items`, `cmd_redrive_queue_item`,
 *   `cmd_discard_queue_item` and the invoker-rights view `core.queue_stats`.
 * - 000800 (`core.message_outbound`): `outbox_list_dead(tenant, limit)` and
 *   `outbox_redrive(tenant, delivery, reason)`, with the tenant from the request context.
 * - 020000: `get_governance_coverage(jsonb)`.
 */
export const QUEUE_CLEANUP_SQL = {
  listDead: 'SELECT core.cmd_list_dead_queue_items($1::uuid, $2::integer, $3::text) AS result',
  redrive: 'SELECT core.cmd_redrive_queue_item($1::uuid, $2::text, $3::text, $4::bytea) AS result',
  discard: 'SELECT core.cmd_discard_queue_item($1::uuid, $2::text, $3::text, $4::bytea) AS result',
  stats: `SELECT tenant_id, definition_id, state, item_count, oldest_ready_age_seconds
    FROM core.queue_stats WHERE ($1::uuid IS NULL OR definition_id = $1::uuid)
    ORDER BY tenant_id, definition_id, state`,
  listDeadOutbound: `SELECT delivery_id, recipient_id, message_id, attempt_count, dead_reason,
      to_char(dead_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS dead_at
    FROM core.outbox_list_dead(core.current_tenant_id(), coalesce($1::integer, 100))`,
  redriveOutbound: 'SELECT core.outbox_redrive(core.current_tenant_id(), $1::uuid, $2::text)',
  coverage: 'SELECT core.get_governance_coverage($1::jsonb) AS result',
} as const;

type Input = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function nullable(input: Input, key: string): unknown {
  return input[key] ?? null;
}

function id(input: Input, key: string): string {
  const value = input[key];
  if (typeof value !== 'string' || !UUID.test(value)) throw new Error('validation_failed');
  return value;
}

function reason(input: Input): string {
  const value = input['reason'];
  if (typeof value !== 'string' || value.trim().length === 0) throw new Error('validation_failed');
  return value;
}

async function single(client: SqlClient, sql: string, params: unknown[]): Promise<unknown> {
  const row = await queryOne<{ result: unknown }>(client, sql, params);
  return row?.result ?? {};
}

async function stats(client: SqlClient, definitionId: unknown): Promise<unknown> {
  const rows = await queryRows<{
    tenant_id: string;
    definition_id: string;
    state: string;
    item_count: string | number;
    oldest_ready_age_seconds: number | null;
  }>(client, QUEUE_CLEANUP_SQL.stats, [definitionId]);
  return {
    items: rows.map((r) => ({
      tenantId: r.tenant_id,
      definitionId: r.definition_id,
      state: r.state,
      count: Number(r.item_count),
      ...(r.oldest_ready_age_seconds === null
        ? {}
        : { oldestReadyAgeSeconds: Number(r.oldest_ready_age_seconds) }),
    })),
  };
}

async function listDeadOutbound(client: SqlClient, limit: unknown): Promise<unknown> {
  const rows = await queryRows<{
    delivery_id: string;
    recipient_id: string;
    message_id: string;
    attempt_count: number;
    dead_reason: string | null;
    dead_at: string | null;
  }>(client, QUEUE_CLEANUP_SQL.listDeadOutbound, [limit]);
  return {
    items: rows.map((r) => ({
      deliveryId: r.delivery_id,
      recipientId: r.recipient_id,
      messageId: r.message_id,
      attemptCount: r.attempt_count,
      ...(r.dead_reason === null ? {} : { deadReason: r.dead_reason }),
      ...(r.dead_at === null ? {} : { deadAt: r.dead_at }),
    })),
  };
}

/** `core.outbox_redrive` returns void and audits `message.outbox_redriven` itself. */
async function redriveOutbound(client: SqlClient, input: Input): Promise<unknown> {
  const deliveryId = id(input, 'deliveryId');
  await queryRows(client, QUEUE_CLEANUP_SQL.redriveOutbound, [deliveryId, reason(input)]);
  return { deliveryId, outcome: 'pending' };
}

export function dispatchQueueCleanupCommand(
  client: SqlClient,
  name: string,
  input: Input,
  idempotencyKey: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  if (name === 'outbox.dead.redrive') return redriveOutbound(client, input);
  const sql =
    name === 'queue.dead.redrive'
      ? QUEUE_CLEANUP_SQL.redrive
      : name === 'queue.dead.discard'
        ? QUEUE_CLEANUP_SQL.discard
        : undefined;
  if (sql === undefined) return undefined;
  return single(client, sql, [id(input, 'itemId'), reason(input), idempotencyKey, hash]);
}

export function dispatchQueueCleanupQuery(
  client: SqlClient,
  name: string,
  input: Input,
): Promise<unknown> | undefined {
  if (name === 'queue.dead.list')
    return single(client, QUEUE_CLEANUP_SQL.listDead, [
      nullable(input, 'definitionId'),
      nullable(input, 'limit'),
      nullable(input, 'after'),
    ]);
  if (name === 'queue.stats') return stats(client, nullable(input, 'definitionId'));
  if (name === 'outbox.dead.list') return listDeadOutbound(client, nullable(input, 'limit'));
  if (name === 'governance.coverage.report') {
    const point = input['enforcementPoint'];
    return single(client, QUEUE_CLEANUP_SQL.coverage, [
      typeof point === 'string' ? { enforcementPoint: point } : {},
    ]);
  }
  return undefined;
}
