import type { CutoverContext } from './context.js';
import { retireOutbox } from './context.js';
import { bindNewQueueDispatches } from '../../queue-delivery/bind-new.js';
import { CommandError, queryOne } from '../../sql.js';

interface LegacyDispatch extends Record<string, unknown> {
  dispatchId: string;
  tenantId: string;
  workItemId: string;
  businessKey: string;
  generation: number;
  workLifecycle: string;
  rootWorkItemId: string;
  runId: string | null;
}

interface ProcessingPolicy extends Record<string, unknown> {
  state: string;
  dispatchId: string;
  attempts: number;
  maxAttempts: number;
  retryAt: Date | null;
}

async function cancelOldDelivery(ctx: CutoverContext, dispatchId: string): Promise<void> {
  const jobs = await ctx.client.query<{ id: string }>(
    `SELECT id FROM pgboss.job WHERE name='agentdb.work'
       AND data->>'dispatchId'=$1 AND state IN ('created','retry','active')
       ORDER BY id FOR UPDATE`,
    [dispatchId],
  );
  for (const job of jobs.rows) {
    if ((await ctx.queue.cancel('agentdb.work', job.id, ctx.db)) !== 1) {
      throw new CommandError('stale_attempt', 'legacy queue cancellation');
    }
  }
}

async function retireDispatch(ctx: CutoverContext, row: LegacyDispatch): Promise<void> {
  await cancelOldDelivery(ctx, row.dispatchId);
  await ctx.client.query(
    `UPDATE core.queue_dispatches SET lifecycle='obsolete'
       WHERE tenant_id=$1::uuid AND dispatch_id=$2::uuid`,
    [row.tenantId, row.dispatchId],
  );
  await retireOutbox(ctx.client, row.tenantId, 'queue.publication', 'dispatchId', row.dispatchId);
}

async function markExhausted(
  ctx: CutoverContext,
  row: LegacyDispatch,
  processing: ProcessingPolicy | undefined,
): Promise<void> {
  await retireDispatch(ctx, row);
  await ctx.client.query(
    `UPDATE core.work_items SET lifecycle='dead',current_attempt_id=NULL,
       version=version+1,updated_at=clock_timestamp()
       WHERE tenant_id=$1::uuid AND work_item_id=$2::uuid`,
    [row.tenantId, row.workItemId],
  );
  if (processing) {
    await ctx.client.query(
      `UPDATE core.processing_items SET state='review_required',
         reason_code='cutover_retry_exhausted',retry_at=NULL,version=version+1
         WHERE tenant_id=$1::uuid AND work_item_id=$2::uuid`,
      [row.tenantId, row.workItemId],
    );
  }
}

async function bindHistoricalDispatch(
  ctx: CutoverContext,
  row: LegacyDispatch,
  consumed: number,
  maximum: number,
  due: Date | null,
  generic: boolean,
): Promise<void> {
  await cancelOldDelivery(ctx, row.dispatchId);
  await ctx.client.query(
    `INSERT INTO core.queue_transition_keys
       (tenant_id,business_key,transition,transition_version,dispatch_id)
       VALUES($1::uuid,$2,CASE WHEN $3::integer=1 THEN 'genesis' ELSE 'successor' END,
         $3::integer,$4::uuid) ON CONFLICT DO NOTHING`,
    [row.tenantId, row.businessKey, row.generation, row.dispatchId],
  );
  const key = await queryOne<{ dispatch_id: string }>(
    ctx.client,
    `SELECT dispatch_id FROM core.queue_transition_keys
       WHERE tenant_id=$1::uuid AND business_key=$2 AND transition_version=$3::integer
         AND transition=CASE WHEN $3::integer=1 THEN 'genesis' ELSE 'successor' END`,
    [row.tenantId, row.businessKey, row.generation],
  );
  if (key?.dispatch_id !== row.dispatchId) {
    throw new CommandError('invalid_transition', 'ambiguous historical transition');
  }
  await ctx.client.query(
    `UPDATE core.queue_dispatches SET queue_transaction_nonce=$3::uuid,
       eligible_at=GREATEST(eligible_at,COALESCE($4::timestamptz,eligible_at)),
       cutover_attempts_consumed=CASE WHEN $5::boolean THEN $6::integer ELSE NULL END,
       cutover_max_attempts=CASE WHEN $5::boolean THEN $7::integer ELSE NULL END
       WHERE tenant_id=$1::uuid AND dispatch_id=$2::uuid`,
    [row.tenantId, row.dispatchId, ctx.nonce, due, generic, consumed, maximum],
  );
  await bindNewQueueDispatches(ctx.client, ctx.queue, 'agentdb_queue_coordinator');
  await ctx.client.query('SET LOCAL ROLE NONE');
  await ctx.client.query(
    `INSERT INTO core.outbox_delivery_evidence(outbox_id,job_id)
       SELECT o.outbox_id,d.pgboss_job_id::text FROM core.outbox_messages o
       JOIN core.queue_dispatches d ON d.tenant_id=o.tenant_id
         AND d.dispatch_id=$2::uuid
       WHERE o.tenant_id=$1::uuid AND o.destination='queue.publication'
         AND o.payload->>'dispatchId'=$2::text AND o.lifecycle='published'
       ON CONFLICT (outbox_id) DO NOTHING`,
    [row.tenantId, row.dispatchId],
  );
}

export async function migrateOneDispatch(ctx: CutoverContext): Promise<string | undefined> {
  const row = await queryOne<LegacyDispatch>(
    ctx.client,
    `SELECT d.dispatch_id AS "dispatchId",d.tenant_id AS "tenantId",
       d.work_item_id AS "workItemId",d.business_key AS "businessKey",
       d.generation,w.lifecycle AS "workLifecycle",
       w.root_work_item_id AS "rootWorkItemId",w.run_id AS "runId"
       FROM core.queue_dispatches d JOIN core.work_items w USING(tenant_id,work_item_id)
       WHERE d.lifecycle IN ('pending','published') AND d.pgboss_job_id IS NULL
       ORDER BY d.created_at,d.dispatch_id LIMIT 1 FOR UPDATE OF d SKIP LOCKED`,
  );
  if (!row) return undefined;
  const processing = await queryOne<ProcessingPolicy>(
    ctx.client,
    `SELECT state,dispatch_id AS "dispatchId",attempts,max_attempts AS "maxAttempts",
       retry_at AS "retryAt" FROM core.processing_items
       WHERE tenant_id=$1::uuid AND work_item_id=$2::uuid FOR UPDATE`,
    [row.tenantId, row.workItemId],
  );
  const newer = await queryOne<{ count: number }>(
    ctx.client,
    `SELECT count(*)::integer AS count FROM core.queue_dispatches
       WHERE tenant_id=$1::uuid AND work_item_id=$2::uuid
         AND dispatch_id<>$3::uuid AND lifecycle IN ('pending','published')
         AND generation>=$4::integer`,
    [row.tenantId, row.workItemId, row.dispatchId, row.generation],
  );
  if ((newer?.count ?? 0) > 0) {
    await retireDispatch(ctx, row);
    return 'retired-predecessor';
  }
  if (
    processing &&
    (processing.dispatchId !== row.dispatchId || !['queued', 'retry'].includes(processing.state))
  ) {
    await retireDispatch(ctx, row);
    return 'retired-processing';
  }
  if (['settled', 'dead', 'parked'].includes(row.workLifecycle)) {
    await retireDispatch(ctx, row);
    return 'retired-terminal';
  }
  if (!['ready', 'queued'].includes(row.workLifecycle)) {
    throw new CommandError('invalid_transition', 'legacy work requires drain');
  }
  const attempts = processing
    ? processing.attempts
    : ((
        await queryOne<{ count: number }>(
          ctx.client,
          `SELECT count(*)::integer AS count FROM core.work_attempts a
           JOIN core.work_items w USING(tenant_id,work_item_id)
           WHERE w.tenant_id=$1::uuid AND w.root_work_item_id=$2::uuid`,
          [row.tenantId, row.rootWorkItemId],
        )
      )?.count ?? 0);
  const maximum = processing?.maxAttempts ?? 5;
  if (attempts >= maximum) {
    await markExhausted(ctx, row, processing);
    return 'exhausted';
  }
  await bindHistoricalDispatch(
    ctx,
    row,
    attempts,
    maximum,
    processing?.retryAt ?? null,
    !processing,
  );
  return 'bound-dispatch';
}
