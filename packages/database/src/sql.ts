import { isErrorCode } from '@agentdb/application';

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
  if (record.message === 'Query read timeout') {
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
