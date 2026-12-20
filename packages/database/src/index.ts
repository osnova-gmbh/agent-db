import type { Pool } from 'pg';
import type { ApiRequestUnitOfWorkPort, CoordinatorCommandPort } from '@agentdb/application';
import { createCoordinatorCommandPort } from './commands/coordinator.js';
import { createApiRequestUnitOfWork } from './unit-of-work.js';

export interface DatabaseAdapterFactories {
  createApiRequestUnitOfWork(): ApiRequestUnitOfWorkPort;
  createCoordinatorCommands(): CoordinatorCommandPort;
}

export function defineDatabaseAdapterFactories(
  factories: DatabaseAdapterFactories,
): DatabaseAdapterFactories {
  return factories;
}

export function createDatabaseAdapters(pool: Pool): DatabaseAdapterFactories {
  return defineDatabaseAdapterFactories({
    createApiRequestUnitOfWork: () => createApiRequestUnitOfWork(pool),
    createCoordinatorCommands: () => createCoordinatorCommandPort(pool),
  });
}

export {
  createApiRequestUnitOfWork,
  createReadOnlyUnitOfWork,
  readOnlyUnitOfWork,
  type ApiRequestUnitOfWork,
  type ReadOnlyRequestScope,
  type ReadOnlyUnitOfWorkOptions,
  type ReadOnlyUnitOfWorkPort,
} from './unit-of-work.js';
export {
  bindNewQueueDispatches,
  bindNewQueueDispatchesIfNeeded,
  countCreatedDispatches,
  createApiQueueDelivery,
  executeWorkerStep,
  withBatchTransaction,
  withQueueTransaction,
  type QueueRuntimeRole,
  type QueueTransaction,
  type QueueTransactionOptions,
  type WorkerStepContext,
  type WorkerStepExecutionResult,
  type WorkerStepOptions,
  type WorkerStepOutput,
} from './queue-delivery/index.js';
export { createCoordinatorActionQueue } from './action-queue.js';
export { createCoordinatorTimerQueue } from './timer-queue.js';
export { createQueueCutover, type CutoverInventory } from './commands/cutover/index.js';
export { createApiActionReview } from './action-review.js';
export { createApiMailboxQueue } from './mailbox-queue.js';
export { beginRequest, switchRequestPrincipal } from './commands/begin-request.js';
export {
  createCommandPort,
  createQueryPort,
  lookupPrincipalIdentity,
  requestHash,
} from './commands/dispatch.js';
export { createCoordinatorCommandPort } from './commands/coordinator.js';
export {
  rebuildProjection,
  recordProjectionRebuildFailure,
  type ProjectionRebuildInput,
} from './commands/projection-rebuild.js';
export { claimQueueOutbox, finishQueueOutbox } from './commands/worker.js';
export {
  assertRecoveryActive,
  enterRecoveryFreeze,
  readRecoveryMode,
} from './commands/recovery.js';
export {
  AUTH_REVOCATION_CHANNEL,
  DEFAULT_AUTH_CACHE_MAX_ENTRIES,
  DEFAULT_AUTH_CACHE_TTL_MS,
  createPrincipalMembershipDirectory,
  lookupPrincipalMemberships,
  type AuthRevocationNotification,
  type DirectoryGrant,
  type DirectoryMembership,
  type DirectoryPrincipal,
  type PrincipalDirectoryOptions,
  type PrincipalMembershipDirectoryAdapter,
  type ResolvedPrincipalContext,
  type RevocationListenerClient,
} from './principal-directory.js';
export {
  buildVerifyAttemptTokenQuery,
  createAttemptCredentialVerifier,
  hashAttemptToken,
  verifyAttemptTokenInTransaction,
  type VerifiedAttemptRow,
  type VerifyAttemptTokenInput,
} from './attempt-credential.js';
export { appendEventAttributed } from './commands/events.js';
export {
  acceptCaseIntake,
  admitCaseIntakeTriage,
  createCaseStartTemplate,
  quarantineCaseIntake,
  recordResolutionCandidate,
  rejectCaseIntake,
  resolveCaseIntake,
  type CommandIdentity,
} from './commands/intakes.js';
export type {
  AppendEventAttributedResult,
  EventClassificationInput,
  EventObjectLinkInput,
  EventPayloadArtifactInput,
  EventRetentionInput,
  EventStreamMembershipInput,
} from './commands/events.js';
export { recordCompiledContext } from './commands/compiled-context-exact.js';
export {
  CommandError,
  SET_TRANSACTION_CONTEXT_SQL,
  buildTransactionContextQuery,
  formatGroupIdsGuc,
  pipelineTransactionContext,
  transactionContextParams,
} from './sql.js';
export type { PipelineTransactionOptions, SqlClient, TransactionContextIdentity } from './sql.js';

export { createProviderDispatchCredentialVerifier } from './provider-dispatch-credential.js';

export {
  createApiMessaging,
  type MessageRecipient,
  type MessagingLimits,
  type NativeMessageAdmission,
} from './messaging/index.js';
export {
  createMessageOutbox,
  type BatchAttempt,
  type BatchClaim,
  type MessagePeer,
  type OutboundLimits,
  type OutboxOptions,
} from './messaging/outbound.js';
export {
  DELIVERY_FAILURE_CODES,
  deliveryFailureCode,
  type DeliveryAttempt,
  type DeliveryFailureCode,
  type DeliveryObserver,
} from './messaging/delivery-observer.js';
export {
  readMessageObligations,
  readMessageSpend,
  type MessageObligationSnapshot,
  type MessageSpendSnapshot,
} from './messaging/metrics.js';
export { SpendRefusal, type SpendEvent, type SpendObserver } from './messaging/spend.js';

export {
  createExternalMessageBackend,
  type ExternalBatching,
  type ExternalMessageRecipient,
} from './messaging/external.js';
export {
  DEFAULT_MESSAGE_RETENTION_DAYS,
  DEFAULT_RETENTION_PURGE_INTERVAL_MS,
  MAX_MESSAGE_RETENTION_DAYS,
  RETENTION_PURGE_BATCH,
  applyMessageRetention,
  messageRetentionSeconds,
} from './messaging/retention.js';
export {
  createReceiptSigner,
  createReceiptSignerPool,
  verifyReceipt,
  deliveryReceipt,
  deliveryReceiptAsync,
  deliverySubject,
  canonicalSha256,
  RECEIPT_PURPOSES,
  RECEIPT_ALGORITHM,
  type ReceiptSigner,
  type SignedReceipt,
} from './messaging/receipts.js';
export { dispatchWave2Command, dispatchWave2Query } from './commands/wave2-http.js';
export { createWorkerResolver } from './worker-resolver.js';
export {
  applyTenantModule,
  adaptMigratorClient,
  type ApplyTenantModuleInput,
} from './commands/module-control.js';
export type { ModuleControlRuntime, Wave2CommandOptions } from './commands/wave2-http.js';
export { bootstrapLocalTestAdmin } from './commands/local-test-admin.js';
