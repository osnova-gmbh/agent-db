import type { CutoverContext } from './context.js';
import { CommandError, queryOne } from '../../sql.js';

interface OutboxRow extends Record<string, unknown> {
  outboxId: string;
  destination: string;
  tenantId: string | null;
  payload: Record<string, unknown>;
  lifecycle: string;
}

async function settlePublication(ctx: CutoverContext, row: OutboxRow): Promise<void> {
  const dispatchId = row.payload['dispatchId'];
  if (typeof dispatchId !== 'string')
    throw new CommandError('invalid_transition', 'outbox identity');
  const dispatch = await queryOne<{ jobId: string | null; lifecycle: string }>(
    ctx.client,
    `SELECT pgboss_job_id::text AS "jobId",lifecycle FROM core.queue_dispatches
       WHERE tenant_id=$1::uuid AND dispatch_id::text=$2`,
    [row.tenantId, dispatchId],
  );
  if (dispatch?.jobId) {
    await ctx.client.query(
      `UPDATE core.outbox_messages SET lifecycle='published',
         lease_expires_at=NULL,claimed_by=NULL,claim_token_hash=NULL,
         updated_at=clock_timestamp() WHERE outbox_id=$1::uuid`,
      [row.outboxId],
    );
    await ctx.client.query(
      `INSERT INTO core.outbox_delivery_evidence(outbox_id,job_id)
         VALUES($1::uuid,$2) ON CONFLICT (outbox_id) DO NOTHING`,
      [row.outboxId, dispatch.jobId],
    );
    return;
  }
  if (dispatch && ['pending', 'published'].includes(dispatch.lifecycle)) {
    throw new CommandError('invalid_transition', 'unbound publication');
  }
  await ctx.client.query(
    `UPDATE core.outbox_messages SET lifecycle='dead',lease_expires_at=NULL,
       claimed_by=NULL,claim_token_hash=NULL,updated_at=clock_timestamp()
       WHERE outbox_id=$1::uuid`,
    [row.outboxId],
  );
}

async function settleActionOutbox(ctx: CutoverContext, row: OutboxRow): Promise<void> {
  const actionId = row.payload['actionId'];
  if (typeof actionId !== 'string') throw new CommandError('invalid_transition', 'action outbox');
  const kind = row.destination.slice('action.'.length);
  const job = await queryOne<{ jobId: string }>(
    ctx.client,
    `SELECT q.pgboss_job_id::text AS "jobId" FROM core.action_queue_jobs q
       JOIN core.actions a USING(tenant_id,action_id)
       WHERE q.tenant_id=$1::uuid AND q.action_id::text=$2 AND q.kind=$3
         AND q.transition_version=a.version AND q.pgboss_job_id IS NOT NULL`,
    [row.tenantId, actionId, kind],
  );
  if (job?.jobId) {
    await ctx.client.query(
      `UPDATE core.outbox_messages SET lifecycle='published',lease_expires_at=NULL,
         claimed_by=NULL,claim_token_hash=NULL,updated_at=clock_timestamp()
         WHERE outbox_id=$1::uuid`,
      [row.outboxId],
    );
    await ctx.client.query(
      `INSERT INTO core.outbox_delivery_evidence(outbox_id,job_id)
         VALUES($1::uuid,$2) ON CONFLICT (outbox_id) DO NOTHING`,
      [row.outboxId, job.jobId],
    );
    return;
  }
  const action = await queryOne<{ lifecycle: string }>(
    ctx.client,
    'SELECT lifecycle FROM core.actions WHERE tenant_id=$1::uuid AND action_id::text=$2',
    [row.tenantId, actionId],
  );
  const requiredKind =
    action &&
    (['reconciliation_required', 'unknown', 'dispatching'].includes(action.lifecycle)
      ? 'reconcile'
      : action.lifecycle === 'awaiting_approval'
        ? 'review'
        : ['prepared', 'approved', 'retry_authorized'].includes(action.lifecycle)
          ? 'dispatch'
          : undefined);
  if (kind === requiredKind) {
    throw new CommandError('invalid_transition', 'unbound action publication');
  }
  await ctx.client.query(
    `UPDATE core.outbox_messages SET lifecycle='dead',lease_expires_at=NULL,
       claimed_by=NULL,claim_token_hash=NULL,updated_at=clock_timestamp()
       WHERE outbox_id=$1::uuid`,
    [row.outboxId],
  );
}

export async function cleanupOne(ctx: CutoverContext): Promise<string | undefined> {
  const job = await queryOne<{ id: string }>(
    ctx.client,
    `SELECT id FROM pgboss.job WHERE name='agentdb.work'
       AND state IN ('created','retry','active')
       ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED`,
  );
  if (job) {
    if ((await ctx.queue.cancel('agentdb.work', job.id, ctx.db)) !== 1) {
      throw new CommandError('stale_attempt', 'legacy job');
    }
    return 'cancelled-old-job';
  }
  const row = await queryOne<OutboxRow>(
    ctx.client,
    `SELECT o.outbox_id AS "outboxId",o.destination,
       o.tenant_id AS "tenantId",o.payload,o.lifecycle
       FROM core.outbox_messages o
       WHERE o.destination IN ('queue.publication','action.dispatch',
         'action.reconcile','action.review')
         AND (o.lifecycle IN ('pending','publishing')
           OR (o.lifecycle='published' AND NOT EXISTS(
             SELECT 1 FROM core.outbox_delivery_evidence e WHERE e.outbox_id=o.outbox_id)))
       ORDER BY o.created_at,o.outbox_id LIMIT 1 FOR UPDATE OF o SKIP LOCKED`,
  );
  if (!row) return undefined;
  if (row.destination === 'queue.publication') await settlePublication(ctx, row);
  else await settleActionOutbox(ctx, row);
  return 'reconciled-outbox';
}
