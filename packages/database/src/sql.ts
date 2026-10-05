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

export function throwIfPostgres(error: unknown): never {
  if (error instanceof CommandError) throw error;
  const conflict = postgresTransactionConflict(error);
  if (conflict) throw conflict;
  const record = error as { message?: string; detail?: string };
  const code = typeof record.message === 'string' ? record.message : 'validation_failed';
  throw new CommandError(code, record.detail);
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
