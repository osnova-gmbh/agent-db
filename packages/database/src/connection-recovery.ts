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

const guardedClients = new WeakSet<object>();

/**
 * node-postgres emits 'error' on a client whose connection is severed (backend terminated,
 * socket reset, network cut). pg-pool listens only while the client is idle; a checked-out
 * client has no listener, so the emit throws and crashes the process along with every other
 * in-flight request. The failed query still rejects, and the next query on the dead client
 * fails as not queryable, so the request path sees the loss; this listener only keeps the
 * process alive. The caller releases the client with discard.
 */
export function guardCheckedOutClient<T extends object>(client: T): T {
  const on = (client as { on?: (event: 'error', listener: () => void) => unknown }).on;
  if (typeof on === 'function' && !guardedClients.has(client)) {
    guardedClients.add(client);
    on.call(client, 'error', () => undefined);
  }
  return client;
}
