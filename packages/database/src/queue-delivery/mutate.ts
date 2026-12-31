import type { Pool, PoolClient } from 'pg';
import type { ApiQueueDeliveryPort, QueueSqlExecutor } from '@agentdb/application';
import { createCommandPort, requestHash } from '../commands/dispatch.js';
import { failAttempt, parkAttempt } from '../commands/worker.js';
import { CommandError, type TransactionContextIdentity } from '../sql.js';
import type { VerifiedAttemptRow } from '../attempt-credential.js';
import { readFailReceipt } from './fail-receipt.js';
import { parkRequestHash } from './park-receipt.js';
import { readProcessingOutcomeReceipt } from './processing-outcome-receipt.js';
import { field, integer, withQueueTransaction } from './transaction.js';

type Action = Parameters<ApiQueueDeliveryPort['mutate']>[1];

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
 *   RT 3: COMMIT. Rows a step adds to core.queue are claimable once it commits.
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
  return withQueueTransaction(
    pool,
    identity,
    async ({ client, db, verifiedAttempt }) => {
      if (!verifiedAttempt) {
        throw new CommandError('stale_attempt', 'invalid or expired attempt credential');
      }
      const output = await step({ client, db, verifiedAttempt });
      return {
        result: output.result,
        dispatchesCreated: output.dispatchesCreated ?? createdDispatchCount(output.result),
        verifiedAttempt,
      };
    },
    {
      ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
      ...(options.expectedGeneration !== undefined
        ? { expectedGeneration: options.expectedGeneration }
        : {}),
    },
  );
}

/**
 * Settles or extends one live attempt on core.queue: heartbeat, park, complete, fail or
 * a processing outcome. The attempt credential and its generation are verified in the
 * same transaction; an unknown or expired credential answers authentication_required.
 * A repeated processing outcome or fail finds its attempt settled: only that settlement's
 * own committed receipt answers it, as the route does for completion and park.
 */
export async function mutateQueueDelivery(
  pool: Pool,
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
  const settle = () =>
    mutateLiveAttempt(pool, identity, action, attemptId, input, generation, idempotencyKey);
  if (action !== 'processing.outcome' && action !== 'fail') return settle();
  try {
    return await settle();
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    if (code === 'authentication_required' || code === 'stale_attempt') {
      const receipt =
        action === 'fail'
          ? await readFailReceipt(
              pool,
              identity,
              attemptId,
              generation,
              idempotencyKey,
              failRequestHash(attemptId, input, idempotencyKey),
            )
          : await readProcessingOutcomeReceipt(
              pool,
              identity,
              attemptId,
              generation,
              idempotencyKey,
              requestHash({ name: action, input: { ...input, attemptId, idempotencyKey } }),
            );
      if (receipt !== undefined) return receipt;
    }
    throw error;
  }
}

/** The request hash a fail settlement commits with its receipt, and its replay presents. */
function failRequestHash(
  attemptId: string,
  input: Readonly<Record<string, unknown>>,
  idempotencyKey: string,
): Buffer {
  return requestHash({ name: 'worker.fail', input: { ...input, attemptId, idempotencyKey } });
}

function mutateLiveAttempt(
  pool: Pool,
  identity: TransactionContextIdentity,
  action: Action,
  attemptId: string,
  input: Readonly<Record<string, unknown>>,
  generation: number,
  idempotencyKey: string,
): Promise<unknown> {
  return withQueueTransaction(
    pool,
    identity,
    async ({ client }) => {
      if (action === 'park') {
        // The receipt commits with the park so a repeated request can replay it.
        return parkAttempt(client, {
          attemptId,
          generation,
          checkpointId: field(input, 'checkpointId'),
          idempotencyKey,
          requestHash: parkRequestHash(attemptId, input, idempotencyKey),
        });
      }
      if (action === 'fail') {
        return failAttempt(client, {
          attemptId,
          generation,
          idempotencyKey,
          requestHash: failRequestHash(attemptId, input, idempotencyKey),
          reason: 'worker_failed',
          retryable: input['retryable'] !== false,
        });
      }
      const command = action === 'processing.outcome' ? action : `worker.${action}`;
      return createCommandPort(client).execute({
        name: command,
        input: { ...input, attemptId, idempotencyKey },
      });
    },
    { expectedGeneration: generation, missingAttemptCode: 'authentication_required' },
  );
}
