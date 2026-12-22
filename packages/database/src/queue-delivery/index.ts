import type { Pool } from 'pg';
import type { ApiQueueDeliveryPort } from '@agentdb/application';
import { admitQueueWork } from './admission.js';
import { claimQueueWork } from './claim.js';
import { cancelQueueRun } from './cancel.js';
import { mutateQueueDelivery } from './mutate.js';

/**
 * Delivery of the single core.queue over the core API pool: admission, claims, run
 * cancellation and attempt settlement are core commands; no broker is involved.
 */
export function createApiQueueDelivery(
  pool: Pool,
  legacyDefaultPoolId?: () => string | undefined,
): ApiQueueDeliveryPort {
  return {
    capability: 'api-queue-delivery',
    admit: (identity, command, input, key) => admitQueueWork(pool, identity, command, input, key),
    claim: (identity, poolId, key) =>
      claimQueueWork(
        pool,
        identity,
        poolId ?? identity.workerPoolId ?? legacyDefaultPoolId?.(),
        key,
      ),
    cancelRun: (identity, runId, version, key) =>
      cancelQueueRun(pool, identity, runId, version, key),
    mutate: (identity, action, attemptId, input, key) =>
      mutateQueueDelivery(pool, identity, action, attemptId, input, key),
  };
}

export {
  executeWorkerStep,
  mutateQueueDelivery,
  type WorkerStepContext,
  type WorkerStepExecutionResult,
  type WorkerStepOptions,
  type WorkerStepOutput,
} from './mutate.js';
export {
  withBatchTransaction,
  withQueueTransaction,
  type QueueTransaction,
  type QueueTransactionOptions,
} from './transaction.js';
