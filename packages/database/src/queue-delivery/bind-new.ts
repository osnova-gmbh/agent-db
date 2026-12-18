import type { PoolClient } from 'pg';
import type { ApiTransactionalQueuePort, QueueSqlExecutor } from '@agentdb/application';
import { CommandError, queryOne } from '../sql.js';
import { fairQueuePriority } from './fair-priority.js';
import { field, integer } from './transaction.js';

export type QueueRuntimeRole = 'agentdb_queue_api' | 'agentdb_queue_coordinator';

/** Core-pool transactions retain their core-first search path after SET ROLE. */
export async function assumeQueueRole(client: PoolClient, role: QueueRuntimeRole): Promise<void> {
  await client.query(`SET LOCAL ROLE ${role}`);
  // pg-boss emits unqualified now(). A queue role cannot execute core.now().
  await client.query('SET LOCAL search_path = pg_catalog, pgboss');
}

interface NewDispatch extends Record<string, unknown> {
  dispatchId: string;
  queueName: string;
  businessKey: string;
  retryLimit: number;
  retryDelay: number;
  startAfter: string | null;
}

interface NewAction extends Record<string, unknown> {
  tenantId: string;
  actionId: string;
  kind: string;
  transitionVersion: string;
  queueName: string;
  businessKey: string;
  retryLimit: number;
  retryDelay: number;
}
interface CancelReview extends Record<string, unknown> {
  jobId: string;
  queueName: string;
}
interface NewTimer extends Record<string, unknown> {
  tenantId: string;
  timerId: string;
  waitId: string;
  queueName: string;
  startAfter: string;
}

/** Extracts a non-negative created-dispatch count from a command or step result. */
export function countCreatedDispatches(result: unknown): number {
  if (typeof result !== 'object' || result === null) return 0;
  const record = result as Record<string, unknown>;
  const count = record['dispatchesCreated'];
  if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
    return Math.trunc(count);
  }
  const dispatches = record['dispatches'];
  if (Array.isArray(dispatches) && dispatches.length > 0) {
    return dispatches.length;
  }
  const createdDispatches = record['createdDispatches'];
  if (Array.isArray(createdDispatches) && createdDispatches.length > 0) {
    return createdDispatches.length;
  }
  return 0;
}

/** Invoke only when the transaction actually created one or more new dispatches. */
export async function bindNewQueueDispatchesIfNeeded(
  client: PoolClient,
  queue: ApiTransactionalQueuePort,
  role: QueueRuntimeRole,
  dispatchesCreated: number,
): Promise<number> {
  if (!Number.isFinite(dispatchesCreated) || dispatchesCreated <= 0) {
    return 0;
  }
  return bindNewQueueDispatches(client, queue, role);
}

/** Invoke only after a core command tagged its new dispatches in this transaction. */
export async function bindNewQueueDispatches(
  client: PoolClient,
  queue: ApiTransactionalQueuePort,
  role: QueueRuntimeRole,
  dispatchesCreated?: number,
): Promise<number> {
  if (
    dispatchesCreated !== undefined &&
    (!Number.isFinite(dispatchesCreated) || dispatchesCreated <= 0)
  ) {
    return 0;
  }
  await assumeQueueRole(client, role);
  const db: QueueSqlExecutor = {
    executeSql: async (sql, values) => ({ rows: (await client.query(sql, values)).rows }),
  };
  let fenced = false;
  const requireActive = async () => {
    if (fenced) return;
    await client.query('SELECT core.queue_require_recovery_active()');
    fenced = true;
  };
  const row = await queryOne<{ targets: NewDispatch[] }>(
    client,
    'SELECT core.queue_transaction_targets() AS targets',
  );
  let bound = 0;
  for (const target of row?.targets ?? []) {
    await requireActive();
    const queueName = field(target, 'queueName');
    const dispatchId = field(target, 'dispatchId');
    await queue.ensureQueue(queueName);
    const startAfter = target.startAfter;
    if (startAfter !== null && typeof startAfter !== 'string') {
      throw new CommandError('validation_failed', 'queue startAfter');
    }
    const priority = await fairQueuePriority(
      client,
      'core.queue_transaction_fair_priority($1::uuid)',
      [dispatchId],
    );
    const jobId = await queue.send(
      queueName,
      { dispatchId, businessKey: field(target, 'businessKey') },
      {
        retryLimit: integer(target, 'retryLimit'),
        retryDelay: integer(target, 'retryDelay'),
        ...(startAfter ? { startAfter } : {}),
        priority,
      },
      db,
    );
    await client.query('SELECT core.queue_bind_transaction_job($1::uuid,$2::uuid)', [
      dispatchId,
      jobId,
    ]);
    bound += 1;
  }
  const actionRow = await queryOne<{ targets: NewAction[] }>(
    client,
    'SELECT core.queue_action_transaction_targets() AS targets',
  );
  for (const target of actionRow?.targets ?? []) {
    await requireActive();
    const queueName = field(target, 'queueName');
    const tenantId = field(target, 'tenantId');
    const actionId = field(target, 'actionId');
    const kind = field(target, 'kind');
    const transitionVersion = field(target, 'transitionVersion');
    await queue.ensureQueue(queueName);
    const priority = await fairQueuePriority(
      client,
      'core.queue_action_fair_priority($1::uuid,$2::uuid,$3,$4::bigint)',
      [tenantId, actionId, kind, transitionVersion],
    );
    const jobId = await queue.send(
      queueName,
      { tenantId, actionId, kind, transitionVersion, businessKey: field(target, 'businessKey') },
      {
        retryLimit: integer(target, 'retryLimit'),
        retryDelay: integer(target, 'retryDelay'),
        priority,
      },
      db,
    );
    await client.query(
      'SELECT core.queue_bind_action_job($1::uuid,$2::uuid,$3,$4::bigint,$5::uuid)',
      [tenantId, actionId, kind, transitionVersion, jobId],
    );
    bound += 1;
  }
  const timerRow = await queryOne<{ targets: NewTimer[] }>(
    client,
    'SELECT core.queue_timer_transaction_targets() AS targets',
  );
  for (const target of timerRow?.targets ?? []) {
    await requireActive();
    const queueName = field(target, 'queueName');
    if (queueName !== 'agentdb.timer') throw new CommandError('validation_failed', 'timer queue');
    const tenantId = field(target, 'tenantId');
    const timerId = field(target, 'timerId');
    const waitId = field(target, 'waitId');
    const startAfter = field(target, 'startAfter');
    await queue.ensureQueue(queueName);
    const jobId = await queue.send(
      queueName,
      { tenantId, timerId, waitId },
      { retryLimit: 3, retryDelay: 60, startAfter },
      db,
    );
    await client.query('SELECT core.queue_bind_timer_job($1::uuid,$2::uuid,$3::uuid)', [
      tenantId,
      timerId,
      jobId,
    ]);
    bound += 1;
  }
  if (role === 'agentdb_queue_api') {
    const cancellations = await queryOne<{ targets: CancelReview[] }>(
      client,
      'SELECT core.queue_action_review_cancellations() AS targets',
    );
    for (const target of cancellations?.targets ?? []) {
      await requireActive();
      const jobId = field(target, 'jobId');
      const queueName = field(target, 'queueName');
      const job = await queryOne<{ state: string }>(
        client,
        'SELECT state FROM pgboss.job WHERE id=$1::uuid AND name=$2 FOR UPDATE',
        [jobId, queueName],
      );
      if (!job) throw new CommandError('not_found', 'review cancellation job');
      if (job.state === 'created' || job.state === 'active' || job.state === 'retry') {
        if ((await queue.cancel(queueName, jobId, db)) !== 1) {
          throw new CommandError('stale_attempt', 'review cancellation');
        }
      }
      await client.query('SELECT core.queue_finish_action_review_cancellation($1::uuid)', [jobId]);
    }
  }
  return bound;
}
