import type { CutoverContext } from './context.js';
import { bindNewQueueDispatches } from '../../queue-delivery/bind-new.js';
import { queryOne } from '../../sql.js';

interface LegacyTimer extends Record<string, unknown> {
  tenantId: string;
  timerId: string;
  waitLifecycle: string;
  waitKind: string;
}

export async function migrateOneTimer(ctx: CutoverContext): Promise<string | undefined> {
  const timer = await queryOne<LegacyTimer>(
    ctx.client,
    `SELECT t.tenant_id AS "tenantId",t.timer_id AS "timerId",
       w.lifecycle AS "waitLifecycle",w.kind AS "waitKind"
       FROM core.timers t JOIN core.waits w USING(tenant_id,wait_id)
       WHERE t.lifecycle='scheduled' AND t.pgboss_job_id IS NULL
       ORDER BY t.due_at,t.timer_id LIMIT 1 FOR UPDATE OF t SKIP LOCKED`,
  );
  if (!timer) return undefined;
  if (timer.waitLifecycle !== 'pending' || timer.waitKind !== 'time') {
    await ctx.client.query(
      `UPDATE core.timers SET lifecycle='cancelled'
         WHERE tenant_id=$1::uuid AND timer_id=$2::uuid`,
      [timer.tenantId, timer.timerId],
    );
    return 'retired-timer';
  }
  await ctx.client.query(
    `UPDATE core.timers SET queue_transaction_nonce=$3::uuid
       WHERE tenant_id=$1::uuid AND timer_id=$2::uuid`,
    [timer.tenantId, timer.timerId, ctx.nonce],
  );
  await bindNewQueueDispatches(ctx.client, ctx.queue, 'agentdb_queue_coordinator');
  return 'bound-timer';
}
