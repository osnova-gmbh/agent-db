import type { PoolClient } from 'pg';
import { isErrorCode, type RequestIdentity } from '@agentdb/application';
import { runFrame } from './internal/frame.js';

export interface SqlClient {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: T[] }>;
}

export class CommandError extends Error {
  readonly code: string;
  readonly detail: string | undefined;
  readonly retryable: boolean;

  constructor(code: string, detail?: string, retryable = false) {
    super(code);
    this.name = 'CommandError';
    this.code = code;
    this.detail = detail;
    this.retryable = retryable;
  }
}

/** PostgreSQL aborts these transactions; no mutation may be treated as committed. */
export function postgresTransactionConflict(error: unknown): CommandError | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  if (error.code !== '40P01' && error.code !== '40001') return undefined;
  return new CommandError('version_conflict', undefined, true);
}

/**
 * node-postgres reports a severed stream without a SQLSTATE; these fixed driver messages
 * are matched, never logged or returned.
 */
const DRIVER_CONNECTION_LOST =
  /^(Connection terminated|Client has encountered a connection error|Client was closed and is not queryable)/;
/** SQLSTATE class 08 and the server-side terminations (57P01 admin, 57P02 crash, 57P03 starting). */
const SERVER_CONNECTION_LOST = /^(08[0-9A-Z]{3}|57P0[123])$/;
const SOCKET_CONNECTION_LOST = new Set(['ECONNRESET', 'EPIPE', 'ECONNABORTED', 'ETIMEDOUT']);

/**
 * The connection to PostgreSQL was lost while a request was in flight. A statement before
 * COMMIT was rolled back by the server, but a lost COMMIT acknowledgement leaves the outcome
 * unknown: like a response deadline, the caller reconciles by replaying the same idempotency
 * key, and the connection is never reused.
 */
export function postgresConnectionLost(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const record = error as { code?: unknown; message?: unknown };
  if (typeof record.code === 'string') {
    if (SERVER_CONNECTION_LOST.test(record.code) || SOCKET_CONNECTION_LOST.has(record.code)) {
      return true;
    }
  }
  return typeof record.message === 'string' && DRIVER_CONNECTION_LOST.test(record.message);
}

/** Narrow classification shared by command, queue and COMMIT boundaries. */
export function postgresRequestFailure(error: unknown): CommandError | undefined {
  if (error instanceof CommandError) return error;
  const conflict = postgresTransactionConflict(error);
  if (conflict) return conflict;
  const record = (typeof error === 'object' && error !== null ? error : {}) as {
    message?: string;
    detail?: string;
    code?: string;
    constraint?: string;
  };
  // Server-confirmed cancellation is safe to retry. A transport deadline is
  // different: the server may still commit, so the caller must reconcile it.
  if (
    record.code === '57014' &&
    record.message === 'canceling statement due to statement timeout'
  ) {
    return new CommandError('database_timeout', undefined, true);
  }
  if (record.message === 'Query read timeout' || postgresConnectionLost(error)) {
    return new CommandError('database_response_timeout');
  }
  // Malformed input text (for example a non-UUID identifier) is a caller error.
  if (record.code === '22P02') return new CommandError('validation_failed');
  if (record.code === 'P0001' && record.message === 'conflict') {
    return new CommandError('version_conflict');
  }
  if (
    record.code === '23505' &&
    (record.constraint === 'agent_installations_definition_uidx' ||
      record.constraint === 'agent_deployments_active_uidx')
  ) {
    return new CommandError('invalid_transition', 'active route must be retained first');
  }
  // Read-only transaction violation (e.g., attempted DML inside readOnlyUnitOfWork).
  if (record.code === '25006') {
    return new CommandError('permission_denied', 'read-only transaction');
  }
  // A new tenant request (new idempotency key) reusing a live slug is a caller
  // conflict, not a server failure. Retries with the original key replay first.
  if (record.code === '23505' && record.constraint === 'tenants_slug_live_uidx') {
    return new CommandError('version_conflict', 'tenant slug already exists');
  }
  return undefined;
}

export function throwIfPostgres(error: unknown): never {
  const classified = postgresRequestFailure(error);
  if (classified) throw classified;
  const record = (typeof error === 'object' && error !== null ? error : {}) as {
    message?: string;
    detail?: string;
  };
  if (typeof record.message === 'string' && isErrorCode(record.message)) {
    throw new CommandError(record.message, record.detail);
  }
  // An unknown failure is not caller validation or evidence of a safe replay.
  throw new CommandError('internal_error');
}

export async function queryOne<T extends Record<string, unknown>>(
  client: SqlClient,
  text: string,
  values: unknown[] = [],
): Promise<T | undefined> {
  try {
    const result = await client.query<T>(text, values);
    return result.rows[0];
  } catch (error) {
    throwIfPostgres(error);
  }
}

export async function queryRows<T extends Record<string, unknown>>(
  client: SqlClient,
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  try {
    const result = await client.query<T>(text, values);
    return result.rows;
  } catch (error) {
    throwIfPostgres(error);
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GUC_NAME_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)?$/;
const VALID_SCOPES = new Set(['platform', 'tenant', 'worker']);

export interface TransactionContextIdentity extends RequestIdentity {
  readonly groupIds?: readonly string[];
}

export interface PipelineTransactionOptions {
  readonly readOnly?: boolean;
  readonly statementTimeoutMs?: number;
  readonly extraGucs?: ReadonlyArray<readonly [string, string]>;
  readonly scopeOverride?: RequestIdentity['scope'];
}

export const SET_TRANSACTION_CONTEXT_SQL =
  `SELECT set_config('agentdb.scope', $1, true), ` +
  `set_config('agentdb.tenant_id', $2, true), ` +
  `set_config('agentdb.principal_id', $3, true), ` +
  `set_config('agentdb.group_ids', $4, true)`;

export function formatGroupIdsGuc(groupIds?: readonly string[]): string {
  if (!groupIds || groupIds.length === 0) return '';
  const normalized: string[] = [];
  for (const id of groupIds) {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id)) {
      throw new CommandError('validation_failed', 'groupIds');
    }
    normalized.push(id.toLowerCase());
  }
  return `{${normalized.join(',')}}`;
}

export function transactionContextParams(
  identity: TransactionContextIdentity,
  scopeOverride?: RequestIdentity['scope'],
): [string, string, string, string] {
  const scope = scopeOverride ?? identity.scope;
  if (!VALID_SCOPES.has(scope)) {
    throw new CommandError('validation_failed', 'request scope');
  }
  if (identity.scope === 'tenant' && !identity.tenantId) {
    throw new CommandError('authentication_required', 'tenant context requires tenant');
  }
  return [
    scope,
    identity.tenantId ?? '',
    identity.principalId,
    formatGroupIdsGuc(identity.groupIds),
  ];
}

export function buildTransactionContextQuery(
  identity: TransactionContextIdentity,
  options: PipelineTransactionOptions = {},
): {
  readonly beginSql: string;
  readonly gucSql: string;
  readonly gucValues: unknown[];
} {
  const baseValues = transactionContextParams(identity, options.scopeOverride);
  const clauses: string[] = [
    "set_config('agentdb.scope', $1, true)",
    "set_config('agentdb.tenant_id', $2, true)",
    "set_config('agentdb.principal_id', $3, true)",
    "set_config('agentdb.group_ids', $4, true)",
  ];
  const gucValues: unknown[] = [...baseValues];
  if (identity.scope === 'worker' && identity.workerId) {
    gucValues.push(identity.workerId);
    clauses.push("set_config('agentdb.worker_id', $5, true)");
  }

  if (options.statementTimeoutMs !== undefined) {
    if (
      !Number.isSafeInteger(options.statementTimeoutMs) ||
      options.statementTimeoutMs < 1 ||
      options.statementTimeoutMs > 600_000
    ) {
      throw new CommandError('validation_failed', 'transaction deadline');
    }
    gucValues.push(String(options.statementTimeoutMs));
    clauses.push(`set_config('statement_timeout', $${gucValues.length}, true)`);
  }

  for (const [name, value] of options.extraGucs ?? []) {
    if (!GUC_NAME_PATTERN.test(name)) {
      throw new CommandError('validation_failed', 'transaction setting');
    }
    gucValues.push(value);
    clauses.push(`set_config('${name}', $${gucValues.length}, true)`);
  }

  return {
    beginSql: options.readOnly ? 'BEGIN TRANSACTION READ ONLY' : 'BEGIN',
    gucSql: `SELECT ${clauses.join(', ')}`,
    gucValues,
  };
}

/**
 * Opens a transaction: BEGIN (or BEGIN TRANSACTION READ ONLY) and the transaction-local GUC
 * context statement, optionally followed by one `first` statement, as a single corked frame
 * with one Sync (internal/frame.ts), so setup takes one round trip and no `client.query` is
 * issued while another runs. Returns the rows of `first`. A failing statement aborts the
 * frame; the caller rolls back before reusing the connection.
 */
export async function openTransactionFrame<T extends Record<string, unknown>>(
  client: SqlClient,
  identity: TransactionContextIdentity,
  options: PipelineTransactionOptions = {},
  first?: { readonly text: string; readonly values?: readonly unknown[] },
): Promise<T[]> {
  const { beginSql, gucSql, gucValues } = buildTransactionContextQuery(identity, options);
  try {
    const results = await runFrame(client as unknown as Pick<PoolClient, 'query'>, [
      { text: beginSql, describe: false },
      { text: gucSql, values: gucValues, prepare: true },
      ...(first
        ? [{ text: first.text, ...(first.values ? { values: first.values } : {}), prepare: true }]
        : []),
    ]);
    return (first ? (results[2]?.rows ?? []) : []) as T[];
  } catch (error) {
    throw postgresRequestFailure(error) ?? error;
  }
}

/** BEGIN plus the GUC context in one frame; see openTransactionFrame. */
export async function pipelineTransactionContext(
  client: SqlClient,
  identity: TransactionContextIdentity,
  options: PipelineTransactionOptions = {},
): Promise<void> {
  await openTransactionFrame(client, identity, options);
}
