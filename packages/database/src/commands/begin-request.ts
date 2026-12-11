import type { RequestIdentity } from '@agentdb/application';
import { CommandError, queryOne, throwIfPostgres, type SqlClient } from '../sql.js';

export async function beginRequest(client: SqlClient, identity: RequestIdentity): Promise<void> {
  await queryOne(
    client,
    `SELECT core.begin_request($1, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid)`,
    [
      identity.scope,
      identity.tenantId ?? null,
      identity.principalId,
      identity.requestId,
      identity.correlationId,
      identity.attemptId ?? null,
    ],
  );
}

/**
 * Binds a worker request that carries an attempt to that attempt's tenant (migration
 * 320). Every read and write of the transaction is then limited to that tenant and
 * attempt. Pool-worker requests without an attempt (claims) stay unbound.
 */
export async function bindWorkerAttempt(
  client: SqlClient,
  identity: RequestIdentity,
): Promise<void> {
  if (identity.scope !== 'worker' || !identity.attemptId) return;
  if (!identity.attemptToken) throw new CommandError('authentication_required', 'attempt token');
  // An API of this release can meet a schema from before migration 320, whose migrations
  // have not run yet. That schema has no function to call and no tenant binding to
  // enforce; the request then runs as it did before. Any other failure is refused.
  await client.query('SAVEPOINT bind_worker_attempt');
  try {
    await client.query('SELECT core.bind_worker_attempt($1::uuid,$2)', [
      identity.attemptId,
      identity.attemptToken,
    ]);
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT bind_worker_attempt');
    if ((error as { code?: unknown }).code === UNDEFINED_FUNCTION) return;
    throwIfPostgres(error);
  } finally {
    await client.query('RELEASE SAVEPOINT bind_worker_attempt').catch(() => undefined);
  }
}

const UNDEFINED_FUNCTION = '42883';
