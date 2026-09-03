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
