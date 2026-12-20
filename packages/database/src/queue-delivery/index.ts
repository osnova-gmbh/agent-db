import type { Pool } from 'pg';
import type { ApiQueueDeliveryPort, ApiTransactionalQueuePort } from '@agentdb/application';
import { admitQueueWork } from './admission.js';
import { claimQueueWork } from './claim.js';
import { cancelQueueRun } from './cancel.js';
import { mutateQueueDelivery } from './mutate.js';

export function createApiQueueDelivery(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
  legacyDefaultPoolId?: () => string | undefined,
): ApiQueueDeliveryPort {
  return {
    capability: 'api-queue-delivery',
    admit: (identity, command, input, key) =>
      admitQueueWork(pool, queue, identity, command, input, key),
    claim: (identity, poolId, key) =>
      claimQueueWork(
        pool,
        queue,
        identity,
        poolId ?? identity.workerPoolId ?? legacyDefaultPoolId?.(),
        key,
      ),
    cancelRun: (identity, runId, version, key) =>
      cancelQueueRun(pool, queue, identity, runId, version, key),
    mutate: (identity, action, attemptId, input, key) =>
      mutateQueueDelivery(pool, queue, identity, action, attemptId, input, key),
  };
}

export {
  bindNewQueueDispatches,
  bindNewQueueDispatchesIfNeeded,
  countCreatedDispatches,
  type QueueRuntimeRole,
} from './bind-new.js';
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
