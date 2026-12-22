import type { RequestIdentity } from '@agentdb/application';
import { hashAttemptToken } from '../attempt-credential.js';
import { requestHash } from '../commands/dispatch.js';
import { queryOne, type SqlClient } from '../sql.js';

// A completed lease is never a live credential. This read-only lookup is for
// the one receipt committed atomically with settlement, not for worker dispatch.
export async function readCompletionReceipt(
  client: SqlClient,
  identity: RequestIdentity,
  attemptId: string,
  // Structural (database may not import contracts): hashed whole, only generation is read.
  input: { readonly generation: number },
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
  const hash = requestHash({
    name: 'worker.complete',
    input: { ...input, attemptId, idempotencyKey },
  });
  const receipt = await queryOne<{ response: unknown }>(
    client,
    `
    SELECT r.response
      FROM core.idempotency_records r
      JOIN core.work_attempts a ON a.tenant_id=r.tenant_id AND a.attempt_id=r.resource_id
      JOIN core.work_items i ON i.tenant_id=a.tenant_id AND i.work_item_id=a.work_item_id
        AND i.run_id=a.run_id AND i.generation=a.generation
      JOIN core.pool_workers w ON w.tenant_id=a.tenant_id AND w.worker_id=a.worker_id
        AND w.principal_id=r.principal_id
      JOIN core.deployment_pools p ON p.tenant_id=w.tenant_id AND p.pool_id=w.pool_id
      JOIN core.tenants t ON t.tenant_id=w.tenant_id
      JOIN core.principals actor ON actor.principal_id=w.principal_id
     WHERE r.tenant_id=$1 AND r.principal_id=$2 AND r.operation='attempt.completed'
       AND r.idempotency_key=$3 AND r.request_sha256=$4 AND r.status='completed'
       AND r.resource_kind='attempt' AND r.http_status=200 AND r.expires_at>clock_timestamp()
       AND a.attempt_id=$5 AND a.attempt_token_sha256=$6 AND a.generation=$7
       AND a.lifecycle='completed' AND a.finished_at<=a.lease_expires_at
       AND a.delivery_generation IS NOT NULL AND i.job_id IS NOT NULL
       AND i.lifecycle='settled' AND i.settlement_kind='completed'
       AND w.worker_id=$8 AND w.pool_id=$9 AND w.status='active' AND w.revoked_at IS NULL
       AND p.lifecycle='active' AND t.lifecycle='active' AND actor.status='active'
       AND r.response=jsonb_build_object('attemptId',a.attempt_id,'generation',a.generation,
         'lifecycle','completed','runId',a.run_id)`,
    [
      tenantId,
      principalId,
      idempotencyKey,
      hash,
      attemptId,
      hashAttemptToken(attemptToken),
      input.generation,
      workerId,
      workerPoolId,
    ],
  );
  return receipt?.response;
}
