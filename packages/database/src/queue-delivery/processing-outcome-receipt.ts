import type { Pool } from 'pg';
import { hashAttemptToken } from '../attempt-credential.js';
import { asProcessingItemResource } from '../commands/processing.js';
import { guardCheckedOutClient, rollbackForReuse } from '../connection-recovery.js';
import {
  pipelineTransactionContext,
  postgresRequestFailure,
  queryOne,
  type TransactionContextIdentity,
} from '../sql.js';

// A settled lease is never a live credential. This read-only lookup returns only the
// processing outcome committed with that settlement, for the same bound worker, attempt
// credential, generation, key and request hash, as the completion receipt does.
export async function readProcessingOutcomeReceipt(
  pool: Pool,
  identity: TransactionContextIdentity,
  attemptId: string,
  generation: number,
  idempotencyKey: string,
  requestSha256: Buffer,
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
  const client = guardCheckedOutClient(await pool.connect());
  let discard = false;
  try {
    await pipelineTransactionContext(client, identity, { readOnly: true });
    const receipt = await queryOne<{ response: unknown }>(
      client,
      `
      SELECT r.response
        FROM core.idempotency_records r
        JOIN core.work_attempts a ON a.tenant_id=r.tenant_id AND a.attempt_id=r.resource_id
        JOIN core.pool_workers w ON w.tenant_id=a.tenant_id AND w.worker_id=a.worker_id
          AND w.principal_id=r.principal_id
        JOIN core.deployment_pools p ON p.tenant_id=w.tenant_id AND p.pool_id=w.pool_id
        JOIN core.tenants t ON t.tenant_id=w.tenant_id
        JOIN core.principals actor ON actor.principal_id=w.principal_id
       WHERE r.tenant_id=$1 AND r.principal_id=$2 AND r.operation='processing.outcome'
         AND r.idempotency_key=$3 AND r.request_sha256=$4 AND r.status='completed'
         AND r.resource_kind='attempt' AND r.http_status=200 AND r.expires_at>clock_timestamp()
         AND a.attempt_id=$5 AND a.attempt_token_sha256=$6 AND a.generation=$7
         AND a.lifecycle IN ('completed','parked','failed') AND a.finished_at<=a.lease_expires_at
         AND w.worker_id=$8 AND w.pool_id=$9 AND w.status='active' AND w.revoked_at IS NULL
         AND p.lifecycle='active' AND t.lifecycle='active' AND actor.status='active'
         AND r.response->>'processingId'=a.work_item_id::text`,
      [
        tenantId,
        principalId,
        idempotencyKey,
        requestSha256,
        attemptId,
        hashAttemptToken(attemptToken),
        generation,
        workerId,
        workerPoolId,
      ],
    );
    await client.query('COMMIT');
    return receipt === undefined ? undefined : asProcessingItemResource(receipt.response);
  } catch (error) {
    discard = !(await rollbackForReuse(client, error));
    throw postgresRequestFailure(error) ?? error;
  } finally {
    client.release(discard);
  }
}
