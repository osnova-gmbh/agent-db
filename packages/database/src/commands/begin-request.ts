import type { RequestIdentity } from '@agentdb/application';
import { queryOne, type SqlClient } from '../sql.js';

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
