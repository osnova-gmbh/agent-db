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
 * Acts as another principal of the same tenant for the rest of the transaction, or until
 * switched back. Scope and tenant of the request context stay fixed; the database requires
 * a tenant context and an active membership of `principalId` in that tenant.
 */
export async function switchRequestPrincipal(
  client: SqlClient,
  principalId: string,
): Promise<void> {
  await queryOne(client, 'SELECT core.switch_request_principal($1::uuid)', [principalId]);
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
  // Fail closed: a schema without core.bind_worker_attempt (before migration 320) has no
  // tenant binding, so a worker request that carries an attempt is refused, never run
  // unbound. The check names the function; any error from the call itself is refused too.
  const present = await queryOne<{ present: boolean }>(
    client,
    `SELECT to_regprocedure('core.bind_worker_attempt(uuid,text)') IS NOT NULL AS present`,
  );
  if (present?.present !== true) {
    throw new CommandError('internal_error', 'worker tenant binding unavailable');
  }
  await queryOne(client, 'SELECT core.bind_worker_attempt($1::uuid,$2)', [
    identity.attemptId,
    identity.attemptToken,
  ]);
}
