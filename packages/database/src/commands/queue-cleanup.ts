import { CommandError, queryOne, type SqlClient } from '../sql.js';

/**
 * v2 queue and outbox cleanup (CONTEXT §3.2) and the governance coverage read (§3.3).
 *
 * Each command maps onto one kept SQL function. The functions own authorization
 * (tenant admin or operator for redrive and discard), auditing as an event and the
 * generation bump on redrive; this module only validates the transport shape.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function optionalUuid(input: Record<string, unknown>, key: string): string | null {
  const value = input[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new CommandError('validation_failed', key);
  }
  return value;
}

function uuid(input: Record<string, unknown>, key: string): string {
  const value = optionalUuid(input, key);
  if (value === null) throw new CommandError('validation_failed', key);
  return value;
}

function reason(input: Record<string, unknown>): string {
  const value = input['reason'];
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 1024) {
    throw new CommandError('validation_failed', 'reason');
  }
  return value;
}

function optionalLimit(input: Record<string, unknown>): number | null {
  const value = input['limit'];
  if (value === undefined || value === null) return null;
  const parsed = typeof value === 'string' ? Number(value) : value;
  if (typeof parsed !== 'number' || !Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
    throw new CommandError('validation_failed', 'limit');
  }
  return parsed;
}

function optionalAfter(input: Record<string, unknown>): string | null {
  const value = input['after'];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) {
    throw new CommandError('validation_failed', 'after');
  }
  return value;
}

function optionalEnforcementPoint(input: Record<string, unknown>): string | null {
  const value = input['enforcementPoint'];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !/^[a-z][a-z0-9_.:-]{0,255}$/.test(value)) {
    throw new CommandError('validation_failed', 'enforcement_point');
  }
  return value;
}

async function single(client: SqlClient, sql: string, params: unknown[]): Promise<unknown> {
  const row = await queryOne<{ result: unknown }>(client, sql, params);
  return row?.result ?? {};
}

/** Per (tenant, definition, state): row count and age of the oldest ready row (S3 view). */
async function queueStats(client: SqlClient, definitionId: string | null): Promise<unknown> {
  const result = await client.query(
    `SELECT tenant_id AS "tenantId", definition_id AS "definitionId", state,
            item_count::text AS "itemCount", oldest_ready_age_seconds AS "oldestReadyAgeSeconds"
       FROM core.queue_stats
      WHERE tenant_id = core.current_tenant_id()
        AND ($1::uuid IS NULL OR definition_id = $1::uuid)
      ORDER BY definition_id, state`,
    [definitionId],
  );
  return { items: result.rows };
}

async function outboxDead(client: SqlClient, limit: number | null): Promise<unknown> {
  const result = await client.query(
    `SELECT delivery_id AS "deliveryId", principal_id AS "principalId",
            recipient_id AS "recipientId", message_id AS "messageId",
            attempt_count AS "attemptCount", dead_reason AS "deadReason", dead_at AS "deadAt"
       FROM core.outbox_list_dead(core.current_tenant_id(), $1::integer)`,
    [limit ?? 100],
  );
  return { items: result.rows };
}

async function outboxTransition(
  client: SqlClient,
  fn: 'outbox_redrive' | 'outbox_discard',
  input: Record<string, unknown>,
  outcome: 'redriven' | 'discarded',
): Promise<unknown> {
  const deliveryId = uuid(input, 'deliveryId');
  await client.query(`SELECT core.${fn}(core.current_tenant_id(), $1::uuid, $2)`, [
    deliveryId,
    reason(input),
  ]);
  return { deliveryId, outcome };
}

export const QUEUE_CLEANUP_COMMANDS: ReadonlySet<string> = new Set([
  'queue.dead.redrive',
  'queue.dead.discard',
  'outbox.dead.redrive',
  'outbox.dead.discard',
]);

export function dispatchQueueCleanupCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  idempotencyKey: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  if (!QUEUE_CLEANUP_COMMANDS.has(name)) return undefined;
  return Promise.resolve().then(() => runCommand(client, name, input, idempotencyKey, hash));
}

function runCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  idempotencyKey: string,
  hash: Buffer,
): Promise<unknown> {
  switch (name) {
    case 'queue.dead.redrive':
      return single(client, 'SELECT core.cmd_redrive_queue_item($1::uuid, $2, $3, $4) AS result', [
        uuid(input, 'itemId'),
        reason(input),
        idempotencyKey,
        hash,
      ]);
    case 'queue.dead.discard':
      return single(client, 'SELECT core.cmd_discard_queue_item($1::uuid, $2, $3, $4) AS result', [
        uuid(input, 'itemId'),
        reason(input),
        idempotencyKey,
        hash,
      ]);
    case 'outbox.dead.redrive':
      return outboxTransition(client, 'outbox_redrive', input, 'redriven');
    default:
      return outboxTransition(client, 'outbox_discard', input, 'discarded');
  }
}

export function dispatchQueueCleanupQuery(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  if (!QUEUE_CLEANUP_QUERIES.has(name)) return undefined;
  return Promise.resolve().then(() => runQuery(client, name, input));
}

const QUEUE_CLEANUP_QUERIES: ReadonlySet<string> = new Set([
  'queue.dead.list',
  'queue.stats',
  'outbox.dead.list',
  'governance.coverage',
]);

function runQuery(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  switch (name) {
    case 'queue.dead.list':
      return single(
        client,
        'SELECT core.cmd_list_dead_queue_items($1::uuid, $2::integer, $3) AS result',
        [optionalUuid(input, 'definitionId'), optionalLimit(input), optionalAfter(input)],
      );
    case 'queue.stats':
      return queueStats(client, optionalUuid(input, 'definitionId'));
    case 'outbox.dead.list':
      return outboxDead(client, optionalLimit(input));
    default: {
      const point = optionalEnforcementPoint(input);
      return single(client, 'SELECT core.get_governance_coverage($1::jsonb) AS result', [
        JSON.stringify(point === null ? {} : { enforcementPoint: point }),
      ]);
    }
  }
}
