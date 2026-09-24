import type { CutoverContext } from './context.js';
import { bindNewQueueDispatches } from '../../queue-delivery/bind-new.js';
import { queryOne } from '../../sql.js';

interface LegacyAction extends Record<string, unknown> {
  tenantId: string;
  actionId: string;
  lifecycle: string;
  version: string;
  consumed: boolean;
}

function queueKind(lifecycle: string): 'dispatch' | 'reconcile' | 'review' {
  if (lifecycle === 'awaiting_approval') return 'review';
  if (lifecycle === 'reconciliation_required' || lifecycle === 'unknown') return 'reconcile';
  return 'dispatch';
}

export async function migrateOneAction(ctx: CutoverContext): Promise<string | undefined> {
  const action = await queryOne<LegacyAction>(
    ctx.client,
    `SELECT a.tenant_id AS "tenantId",a.action_id AS "actionId",
       a.lifecycle,a.version::text AS version,
       EXISTS(SELECT 1 FROM core.provider_dispatch_authorities auth
         JOIN core.action_attempts att USING(tenant_id,attempt_id)
         WHERE att.tenant_id=a.tenant_id AND att.action_id=a.action_id
           AND auth.consumed_at IS NOT NULL) AS consumed
       FROM core.actions a
       WHERE a.lifecycle IN ('prepared','approved','retry_authorized',
         'reconciliation_required','awaiting_approval','unknown','dispatching')
         AND NOT EXISTS(SELECT 1 FROM core.action_queue_jobs q
           WHERE q.tenant_id=a.tenant_id AND q.action_id=a.action_id
             AND q.transition_version=a.version AND q.pgboss_job_id IS NOT NULL
             AND q.kind=CASE
               WHEN a.lifecycle IN ('reconciliation_required','unknown','dispatching')
                 THEN 'reconcile'
               WHEN a.lifecycle='awaiting_approval' THEN 'review'
               ELSE 'dispatch' END)
       ORDER BY a.created_at,a.action_id LIMIT 1 FOR UPDATE OF a SKIP LOCKED`,
  );
  if (!action) return undefined;
  let lifecycle = action.lifecycle;
  let version = action.version;
  if (
    ['unknown', 'dispatching'].includes(lifecycle) ||
    (action.consumed && ['prepared', 'approved', 'retry_authorized'].includes(lifecycle))
  ) {
    const changed = await queryOne<{ lifecycle: string; version: string }>(
      ctx.client,
      `UPDATE core.actions SET lifecycle='reconciliation_required',version=version+1,
         updated_at=clock_timestamp()
         WHERE tenant_id=$1::uuid AND action_id=$2::uuid
         RETURNING lifecycle,version::text AS version`,
      [action.tenantId, action.actionId],
    );
    lifecycle = changed?.lifecycle ?? lifecycle;
    version = changed?.version ?? version;
  }
  const kind = queueKind(lifecycle);
  const queueName =
    kind === 'review' ? `agentdb.action.review.${action.tenantId}` : `agentdb.action.${kind}`;
  await ctx.client.query(
    `INSERT INTO core.action_queue_jobs
       (tenant_id,action_id,kind,transition_version,queue_name,queue_transaction_nonce)
       VALUES($1::uuid,$2::uuid,$3,$4::bigint,$5,$6::uuid)
       ON CONFLICT (tenant_id,action_id,kind,transition_version)
       DO UPDATE SET queue_transaction_nonce=EXCLUDED.queue_transaction_nonce
       WHERE core.action_queue_jobs.pgboss_job_id IS NULL`,
    [action.tenantId, action.actionId, kind, version, queueName, ctx.nonce],
  );
  await bindNewQueueDispatches(ctx.client, ctx.queue, 'agentdb_queue_coordinator');
  await ctx.client.query('SET LOCAL ROLE NONE');
  const destination = `action.${kind}`;
  await ctx.client.query(
    `INSERT INTO core.outbox_delivery_evidence(outbox_id,job_id)
       SELECT o.outbox_id,q.pgboss_job_id::text FROM core.outbox_messages o
       JOIN core.action_queue_jobs q ON q.tenant_id=o.tenant_id
         AND q.action_id=$2::uuid AND q.kind=$3 AND q.transition_version=$4::bigint
       WHERE o.tenant_id=$1::uuid AND o.destination=$5
         AND o.payload->>'actionId'=$2::text AND o.lifecycle='published'
       ON CONFLICT (outbox_id) DO NOTHING`,
    [action.tenantId, action.actionId, kind, version, destination],
  );
  return `bound-action-${kind}`;
}
