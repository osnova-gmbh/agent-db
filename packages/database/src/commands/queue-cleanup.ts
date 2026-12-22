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

export const QUEUE_CLEANUP_COMMANDS: ReadonlySet<string> = new Set([
  'queue.dead.redrive',
  'queue.dead.discard',
  'outbox.dead.redrive',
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
    default:
      return single(
        client,
        'SELECT core.cmd_redrive_outbound_message($1::uuid, $2, $3, $4) AS result',
        [uuid(input, 'messageId'), reason(input), idempotencyKey, hash],
      );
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
      return single(client, 'SELECT core.get_queue_stats($1::uuid) AS result', [
        optionalUuid(input, 'definitionId'),
      ]);
    case 'outbox.dead.list':
      return single(
        client,
        'SELECT core.cmd_list_dead_outbound_messages($1::integer, $2) AS result',
        [optionalLimit(input), optionalAfter(input)],
      );
    default:
      return single(client, 'SELECT core.get_governance_coverage($1) AS result', [
        optionalEnforcementPoint(input),
      ]);
  }
}
