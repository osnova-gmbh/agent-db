import type { RequestIdentity } from '@agentdb/application';
import { hashAttemptToken } from '../attempt-credential.js';
import { requestHash } from '../commands/dispatch.js';
import { CommandError, queryOne, type SqlClient } from '../sql.js';

interface ParkInput {
  readonly generation: number;
  readonly checkpointId: string;
}

/** Request identity of one park: the attempt, its generation, checkpoint and key. */
export function parkRequestHash(
  attemptId: string,
  input: Readonly<Record<string, unknown>>,
  idempotencyKey: string,
): Buffer {
  return requestHash({
    name: 'worker.park',
    input: {
      attemptId,
      generation: input['generation'],
      checkpointId: input['checkpointId'],
      idempotencyKey,
    },
  });
}

// A parked lease is never a live credential. This read-only lookup returns only the
// receipt committed atomically with that park, for the same bound worker, attempt
// credential and key. The same key with a different request is a conflict.
export async function readParkReceipt(
  client: SqlClient,
  identity: RequestIdentity,
  attemptId: string,
  input: ParkInput,
  idempotencyKey: string,
): Promise<unknown> {
  const { tenantId, workerId, workerPoolId, principalId, attemptToken } = identity;
  if (
    identity.scope !== 'worker' ||
    identity.attemptId !== attemptId ||
    !tenantId ||
    !workerId ||
    !workerPoolId ||
    !attemptToken?.trim() ||
    !idempotencyKey
  )
    return undefined;
  const hash = parkRequestHash(
    attemptId,
    { generation: input.generation, checkpointId: input.checkpointId },
    idempotencyKey,
  );
  const receipt = await queryOne<{ response: unknown; same: boolean }>(
    client,
    `
    SELECT r.response, r.request_sha256=$4 AS same
      FROM core.idempotency_records r
      JOIN core.work_attempts a ON a.tenant_id=r.tenant_id AND a.attempt_id=r.resource_id
      JOIN core.pool_workers w ON w.tenant_id=a.tenant_id AND w.worker_id=a.worker_id
        AND w.principal_id=r.principal_id
      JOIN core.deployment_pools p ON p.tenant_id=w.tenant_id AND p.pool_id=w.pool_id
      JOIN core.tenants t ON t.tenant_id=w.tenant_id
      JOIN core.principals actor ON actor.principal_id=w.principal_id
     WHERE r.tenant_id=$1 AND r.principal_id=$2 AND r.operation='attempt.parked'
       AND r.idempotency_key=$3 AND r.status='completed'
       AND r.resource_kind='attempt' AND r.http_status=200 AND r.expires_at>clock_timestamp()
       AND a.attempt_id=$5 AND a.attempt_token_sha256=$6
       AND a.lifecycle='parked' AND a.finished_at<=a.lease_expires_at
       AND w.worker_id=$7 AND w.pool_id=$8 AND w.status='active' AND w.revoked_at IS NULL
       AND p.lifecycle='active' AND t.lifecycle='active' AND actor.status='active'
       AND r.response->>'attemptId'=a.attempt_id::text AND r.response->>'lifecycle'='parked'`,
    [
      tenantId,
      principalId,
      idempotencyKey,
      hash,
      attemptId,
      hashAttemptToken(attemptToken),
      workerId,
      workerPoolId,
    ],
  );
  if (!receipt) return undefined;
  if (!receipt.same) throw new CommandError('idempotency_conflict', 'park key reused');
  return receipt.response;
}
