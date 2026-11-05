import type { PoolClient } from 'pg';

/** A pg read timeout does not cancel the query still executing on the server. */
export function hasUnknownQueryOutcome(error: unknown): boolean {
  return error instanceof Error && error.message === 'Query read timeout';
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
