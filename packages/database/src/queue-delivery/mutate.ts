import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type {
  ApiQueueDeliveryPort,
  ApiTransactionalQueuePort,
  QueueSqlExecutor,
} from '@agentdb/application';
import { fairQueuePriority } from './fair-priority.js';
import { createCommandPort } from '../commands/dispatch.js';
import { CommandError, queryOne, type TransactionContextIdentity } from '../sql.js';
import type { VerifiedAttemptRow } from '../attempt-credential.js';
import { bindNewQueueDispatches, type QueueRuntimeRole } from './bind-new.js';
import { parkRequestHash } from './park-receipt.js';
import {
  assertOriginalDeadline,
  field,
  integer,
  type QueueDeadline,
  withQueueTransaction,
} from './transaction.js';

type Action = Parameters<ApiQueueDeliveryPort['mutate']>[1];

interface DeliveryTarget extends QueueDeadline, Record<string, unknown> {
  queueName: string;
  jobId: string;
  attemptGeneration: number;
}

function createdDispatchCount(result: unknown): number {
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

export interface WorkerStepContext {
  readonly client: PoolClient;
  readonly db: QueueSqlExecutor;
  readonly verifiedAttempt: VerifiedAttemptRow;
}

export interface WorkerStepOutput<T = unknown> {
  readonly result: T;
  readonly dispatchesCreated?: number;
}

export interface WorkerStepOptions {
  readonly queue?: ApiTransactionalQueuePort;
  readonly role?: QueueRuntimeRole;
  readonly expectedGeneration?: number;
  readonly timeoutMs?: number;
}

export interface WorkerStepExecutionResult<T = unknown> {
  readonly result: T;
  readonly dispatchesCreated: number;
  readonly verifiedAttempt: VerifiedAttemptRow;
}

/**
 * Executes a worker step in <= 3 network round trips:
 *   RT 1: Pipelined BEGIN + transaction-local GUC context + single in-tx
 *         SHA-256 attempt-token verification (zero separate pool checkout,
 *         zero to_regprocedure probe, zero duplicate verification queries).
 *   RT 2: Step mutation callback.
 *   RT 3: COMMIT (calling bindNewQueueDispatches ONLY when dispatchesCreated > 0).
 */
export async function executeWorkerStep<T>(
  pool: Pool,
  identity: TransactionContextIdentity,
  step: (context: WorkerStepContext) => Promise<WorkerStepOutput<T>>,
  options: WorkerStepOptions = {},
): Promise<WorkerStepExecutionResult<T>> {
  if (identity.scope !== 'worker' || !identity.attemptId || !identity.attemptToken?.trim()) {
    throw new CommandError('authentication_required', 'queue attempt');
  }
  const extraGucs: Array<readonly [string, string]> = [];
  if (options.queue) {
    extraGucs.push(['agentdb.queue_transaction_nonce', randomUUID()]);
  }
  return withQueueTransaction(
    pool,
    identity,
    async ({ client, db, verifiedAttempt }) => {
      if (!verifiedAttempt) {
        throw new CommandError('stale_attempt', 'invalid or expired attempt credential');
      }
      const output = await step({ client, db, verifiedAttempt });
      const dispatchesCreated = output.dispatchesCreated ?? createdDispatchCount(output.result);
      if (options.queue && dispatchesCreated > 0) {
        await bindNewQueueDispatches(
          client,
          options.queue,
          options.role ?? 'agentdb_queue_api',
          dispatchesCreated,
        );
      }
      return {
        result: output.result,
        dispatchesCreated,
        verifiedAttempt,
      };
    },
    {
      ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
      ...(options.expectedGeneration !== undefined
        ? { expectedGeneration: options.expectedGeneration }
        : {}),
      ...(extraGucs.length > 0 ? { extraGucs } : {}),
    },
  );
}

async function businessMutation(
  client: PoolClient,
  identity: TransactionContextIdentity,
  action: Action,
  attemptId: string,
  input: Readonly<Record<string, unknown>>,
  idempotencyKey: string,
): Promise<unknown> {
  const generation = integer(input, 'generation');
  if (action === 'fail' || (action === 'processing.outcome' && input['outcome'] === 'retry')) {
    const reason = action === 'fail' ? 'worker_failed' : field(input, 'reasonCode');
    const artifact = action === 'fail' ? null : field(input, 'resultArtifactId');
    const row = await queryOne<{ result: unknown }>(
      client,
      'SELECT core.queue_fail_attempt($1::uuid,$2,$3,$4,$5::uuid,$6::boolean) AS result',
      [attemptId, generation, identity.attemptToken, reason, artifact, input['retryable'] ?? true],
    );
    return row?.result;
  }
  if (action === 'park') {
    const row = await queryOne<{ result: unknown }>(
      client,
      'SELECT core.queue_park_attempt($1::uuid,$2,$3,$4::uuid) AS result',
      [attemptId, generation, identity.attemptToken, field(input, 'checkpointId')],
    );
    return row?.result;
  }
  const command = action === 'processing.outcome' ? action : `worker.${action}`;
  return createCommandPort(client).execute({
    name: command,
    input: { ...input, attemptId, idempotencyKey },
  });
}

export async function mutateQueueDelivery(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
  identity: TransactionContextIdentity,
  action: Action,
  attemptId: string,
  input: Readonly<Record<string, unknown>>,
  idempotencyKey: string,
): Promise<unknown> {
  if (
    identity.scope !== 'worker' ||
    identity.attemptId !== attemptId ||
    !identity.attemptToken?.trim() ||
    !idempotencyKey
  ) {
    throw new CommandError('authentication_required', 'queue attempt');
  }
  const generation = integer(input, 'generation');
  return withQueueTransaction(
    pool,
    identity,
    async ({ client, db }) => {
      // Authentication alone does not settle the associated broker job.
      const row = await queryOne<{ target: DeliveryTarget }>(
        client,
        'SELECT core.queue_delivery_target($1::uuid,$2::uuid,$3) AS target',
        [attemptId, identity.principalId, identity.attemptToken],
      );
      if (!row?.target || integer(row.target, 'attemptGeneration') !== generation)
        throw new CommandError('stale_attempt', 'generation');
      const target = row.target;
      const result = await businessMutation(
        client,
        identity,
        action,
        attemptId,
        input,
        idempotencyKey,
      );
      // Park returns a single explicit child. Publish through the same SQL
      // executor as predecessor settlement so either both jobs commit or neither does.
      if (
        action === 'park' &&
        result &&
        typeof result === 'object' &&
        'successorDispatchId' in result
      ) {
        const dispatchId = field(result, 'successorDispatchId');
        const priority = await fairQueuePriority(
          client,
          'core.queue_transaction_fair_priority($1::uuid)',
          [dispatchId],
        );
        const jobId = await queue.send(
          field(target, 'queueName'),
          { dispatchId, businessKey: `work:${dispatchId}` },
          { retryLimit: integer(target, 'retryLimit'), retryDelay: 1, priority },
          db,
        );
        await client.query('SELECT core.queue_bind_transaction_job($1::uuid,$2::uuid)', [
          dispatchId,
          jobId,
        ]);
      }
      const dispatchesCreated = createdDispatchCount(result);
      if (dispatchesCreated > 0) {
        await bindNewQueueDispatches(client, queue, 'agentdb_queue_api', dispatchesCreated);
      }
      if (action === 'park') {
        // Commit the receipt with the park so a repeated request can replay it.
        await client.query('SELECT core.queue_record_park_receipt($1::uuid,$2,$3,$4::jsonb)', [
          attemptId,
          idempotencyKey,
          parkRequestHash(attemptId, input, idempotencyKey),
          JSON.stringify(result),
        ]);
      }
      if (target) {
        await assertOriginalDeadline(client, target);
        const queueName = field(target, 'queueName');
        const jobId = field(target, 'jobId');
        const affected =
          action === 'heartbeat'
            ? await queue.touch(queueName, jobId, db)
            : action === 'fail' || (action === 'processing.outcome' && input['outcome'] === 'retry')
              ? await queue.fail(queueName, jobId, db)
              : await queue.complete(queueName, jobId, db);
        if (affected !== 1) throw new CommandError('stale_attempt', 'queue settlement');
        await assertOriginalDeadline(client, target);
      }
      return result;
    },
    {
      expectedGeneration: generation,
      missingAttemptCode: 'authentication_required',
      extraGucs: [['agentdb.queue_transaction_nonce', randomUUID()]],
    },
  );
}
