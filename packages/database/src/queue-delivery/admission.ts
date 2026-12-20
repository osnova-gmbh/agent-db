import type { Pool } from 'pg';
import type { ApiTransactionalQueuePort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/application';
import { createCommandPort } from '../commands/dispatch.js';
import { CommandError, queryOne } from '../sql.js';
import { fairQueuePriority } from './fair-priority.js';
import { field, integer, withQueueTransaction, type QueueTransaction } from './transaction.js';

interface AdmissionTarget extends Record<string, unknown> {
  queueName: string;
  dispatchId: string;
  businessKey: string;
  jobId: string | null;
  retryLimit: number;
  retryDelay: number;
}

export async function admitQueueWork(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
  identity: RequestIdentity,
  command: 'queries.accept' | 'processing.admit',
  input: Readonly<Record<string, unknown>>,
  idempotencyKey: string,
): Promise<unknown> {
  if (identity.scope !== 'tenant' || !idempotencyKey) {
    throw new CommandError('permission_denied', 'tenant admission');
  }
  return withQueueTransaction(pool, identity, (tx) =>
    admitQueueWorkInTransaction(queue, tx, command, input, idempotencyKey),
  );
}

export async function admitQueueWorkInTransaction(
  queue: ApiTransactionalQueuePort,
  { client, db }: QueueTransaction,
  command: 'queries.accept' | 'processing.admit',
  input: Readonly<Record<string, unknown>>,
  idempotencyKey: string,
): Promise<unknown> {
  // This entry point is also used from an existing mailbox transaction.
  await client.query('SELECT core.queue_require_recovery_active()');
  const result = await createCommandPort(client).execute({
    name: command,
    input: { ...input, idempotencyKey },
  });
  if (!result || typeof result !== 'object') {
    throw new CommandError('validation_failed', 'admission result');
  }
  const resultRecord = result as Record<string, unknown>;
  // Duplicate receipts may resolve to terminal imported processing whose work
  // has already settled and never had a broker delivery. Preserve the receipt
  // without publishing that settled dispatch as fresh runnable work.
  if (
    command === 'processing.admit' &&
    (resultRecord['state'] === 'completed' ||
      resultRecord['state'] === 'review_required' ||
      resultRecord['state'] === 'paused')
  ) {
    return result;
  }
  const dispatchId = field(resultRecord, 'dispatchId');
  // The database guard rejects a settled dispatch, including an idempotent
  // replay of a query that has since completed. Isolate that rejected read so
  // the original admission receipt can still be returned without requeuing.
  let row: { target: AdmissionTarget } | undefined;
  await client.query('SAVEPOINT admission_target');
  try {
    row = await queryOne<{ target: AdmissionTarget }>(
      client,
      'SELECT core.queue_admission_target($1::uuid) AS target',
      [dispatchId],
    );
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT admission_target');
    if (
      error instanceof CommandError &&
      error.code === 'invalid_transition' &&
      error.detail === 'settled dispatch'
    )
      return result;
    throw error;
  } finally {
    await client.query('RELEASE SAVEPOINT admission_target');
  }
  if (!row) throw new CommandError('not_found', 'admission target');
  const target = row.target;
  const queueName = field(target, 'queueName');
  if (target.jobId !== null) return result;
  await queue.ensureQueue(queueName);
  const priority = await fairQueuePriority(client, 'core.queue_admission_fair_priority($1::uuid)', [
    dispatchId,
  ]);
  // PG17 returns the bare work UUID. The shared broker accepts only work:<uuid>.
  const businessKey = field(target, 'businessKey');
  const jobId = await queue.send(
    queueName,
    { dispatchId, businessKey: businessKey === dispatchId ? `work:${dispatchId}` : businessKey },
    {
      retryLimit: integer(target, 'retryLimit'),
      retryDelay: integer(target, 'retryDelay'),
      priority,
    },
    db,
  );
  await queryOne(client, 'SELECT core.queue_bind_job($1::uuid,$2::uuid)', [dispatchId, jobId]);
  return result;
}
