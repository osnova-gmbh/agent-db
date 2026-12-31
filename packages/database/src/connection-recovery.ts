import type { PoolClient } from 'pg';
import { CommandError, postgresConnectionLost } from './sql.js';

/**
 * A response deadline does not cancel the query still executing on PostgreSQL, and a
 * severed connection may have lost the acknowledgement of a COMMIT the server applied.
 */
export function hasUnknownQueryOutcome(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === 'Query read timeout' ||
      (error instanceof CommandError && error.code === 'database_response_timeout') ||
      postgresConnectionLost(error))
  );
}

/** Reuse only a connection whose rollback was acknowledged on a synchronized stream. */
export async function rollbackForReuse(client: PoolClient, error: unknown): Promise<boolean> {
  if (hasUnknownQueryOutcome(error)) return false;
  try {
    await client.query('ROLLBACK');
    return true;
  } catch {
    return false;
  }
}
