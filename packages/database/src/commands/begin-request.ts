import type { RequestIdentity } from '@agentdb/application';
import { CommandError, queryOne, type SqlClient } from '../sql.js';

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
  await queryOne(client, 'SELECT core.bind_worker_attempt($1::uuid,$2)', [
    identity.attemptId,
    identity.attemptToken,
  ]);
}
