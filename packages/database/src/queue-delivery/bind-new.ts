import type { PoolClient } from 'pg';
import type { ApiTransactionalQueuePort, QueueSqlExecutor } from '@agentdb/application';
import { CommandError, queryOne } from '../sql.js';
import { field, integer } from './transaction.js';

export type QueueRuntimeRole = 'agentdb_queue_api' | 'agentdb_queue_coordinator';

/** Core-pool transactions retain their core-first search path after SET ROLE. */
export async function assumeQueueRole(client: PoolClient, role: QueueRuntimeRole): Promise<void> {
  // pg-boss emits unqualified now(). A queue role cannot execute core.now().
  await client.query(`SET LOCAL ROLE ${role}; SET LOCAL search_path = pg_catalog, pgboss`);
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

interface TransactionTargets extends Record<string, unknown> {
  dispatches: NewDispatch[];
  actions: NewAction[];
  timers: NewTimer[];
  reviewCancellations: CancelReview[] | null;
}

/** Invoke only after a core command tagged its new dispatches in this transaction. */
export async function bindNewQueueDispatches(
  client: PoolClient,
  queue: ApiTransactionalQueuePort,
  role: QueueRuntimeRole,
): Promise<number> {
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
  // Materialized dependencies preserve guarded discovery order in one round trip.
  const row = await queryOne<{ targets: TransactionTargets }>(
    client,
    `WITH dispatch_targets AS MATERIALIZED (
      SELECT core.queue_transaction_targets() AS targets
    ), action_targets AS MATERIALIZED (
      SELECT core.queue_action_transaction_targets() AS targets FROM dispatch_targets
    ), timer_targets AS MATERIALIZED (
      SELECT core.queue_timer_transaction_targets() AS targets FROM action_targets
    )
    SELECT jsonb_build_object(
      'dispatches', dispatch_targets.targets,
      'actions', action_targets.targets,
      'timers', timer_targets.targets,
      'reviewCancellations', CASE
        WHEN $1::boolean
          AND jsonb_array_length(dispatch_targets.targets) = 0
          AND jsonb_array_length(action_targets.targets) = 0
          AND jsonb_array_length(timer_targets.targets) = 0
        THEN core.queue_action_review_cancellations()
        ELSE NULL::jsonb
      END
    ) AS targets
    FROM dispatch_targets CROSS JOIN action_targets CROSS JOIN timer_targets`,
    [role === 'agentdb_queue_api'],
  );
  if (!row) throw new CommandError('validation_failed', 'queue transaction targets');
  const targets = row.targets;
  let bound = 0;
  for (const target of targets.dispatches) {
    await requireActive();
    const queueName = field(target, 'queueName');
    const dispatchId = field(target, 'dispatchId');
    await queue.ensureQueue(queueName);
    const startAfter = target.startAfter;
    if (startAfter !== null && typeof startAfter !== 'string') {
      throw new CommandError('validation_failed', 'queue startAfter');
    }
    const jobId = await queue.send(
      queueName,
      { dispatchId, businessKey: field(target, 'businessKey') },
      {
        retryLimit: integer(target, 'retryLimit'),
        retryDelay: integer(target, 'retryDelay'),
        ...(startAfter ? { startAfter } : {}),
      },
      db,
    );
    await client.query('SELECT core.queue_bind_transaction_job($1::uuid,$2::uuid)', [
      dispatchId,
      jobId,
    ]);
    bound += 1;
  }
  for (const target of targets.actions) {
    await requireActive();
    const queueName = field(target, 'queueName');
    const tenantId = field(target, 'tenantId');
    const actionId = field(target, 'actionId');
    const kind = field(target, 'kind');
    const transitionVersion = field(target, 'transitionVersion');
    await queue.ensureQueue(queueName);
    const jobId = await queue.send(
      queueName,
      { tenantId, actionId, kind, transitionVersion, businessKey: field(target, 'businessKey') },
      { retryLimit: integer(target, 'retryLimit'), retryDelay: integer(target, 'retryDelay') },
      db,
    );
    await client.query(
      'SELECT core.queue_bind_action_job($1::uuid,$2::uuid,$3,$4::bigint,$5::uuid)',
      [tenantId, actionId, kind, transitionVersion, jobId],
    );
    bound += 1;
  }
  for (const target of targets.timers) {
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
    let cancellations = targets.reviewCancellations;
    if (cancellations === null) {
      // Preserve cancellation discovery after all bindings.
      const row = await queryOne<{ targets: CancelReview[] }>(
        client,
        'SELECT core.queue_action_review_cancellations() AS targets',
      );
      cancellations = row?.targets ?? [];
    }
    for (const target of cancellations) {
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
