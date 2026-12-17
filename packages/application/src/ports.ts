import type { AgentDbId, ArtifactDescriptor, RequestIdentity } from '@agentdb/contracts';

export interface ApiCoreCommandPort {
  readonly capability: 'api-core-command';
  execute(command: { name: string; input: unknown }): Promise<unknown>;
}
export interface ApiCoreQueryPort {
  readonly capability: 'api-core-query';
  execute(query: { name: string; input: unknown }): Promise<unknown>;
}
export interface CoordinatorCommandPort {
  readonly capability: 'coordinator-command';
  execute(command: { name: string; input: unknown; fence: string }): Promise<unknown>;
}
export interface QueueSqlExecutor {
  executeSql(sql: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
}
export interface FetchedQueueJob {
  readonly id: string;
  readonly retryCount: number;
  readonly data: Readonly<Record<string, unknown>>;
}
export interface QueueSendPolicy {
  readonly retryLimit: number;
  readonly retryDelay: number;
  readonly startAfter?: string;
  /**
   * Start order among ready jobs of one queue: higher starts first, ties start oldest first.
   * A safe integer, 0 when absent. AgentDB sets it from the tenant's unsettled jobs so a
   * shared queue starts tenants' jobs round-robin (migration 000321).
   */
  readonly priority?: number;
}
export interface ApiTransactionalQueuePort {
  readonly capability: 'api-transactional-queue';
  start(): Promise<void>;
  ensureQueue(queue: string): Promise<void>;
  send(
    queue: string,
    data: Readonly<Record<string, unknown>>,
    policy: QueueSendPolicy,
    db: QueueSqlExecutor,
  ): Promise<string>;
  fetch(queue: string, db: QueueSqlExecutor): Promise<FetchedQueueJob | undefined>;
  /**
   * Insert jobs with caller-chosen ids in one statement, inside the caller's transaction.
   * Queue defaults (expiry, heartbeat) apply as for send. Throws unless every job was inserted.
   */
  sendMany(
    queue: string,
    jobs: ReadonlyArray<{ readonly id: string; readonly data: Readonly<Record<string, unknown>> }>,
    policy: QueueSendPolicy,
    db: QueueSqlExecutor,
  ): Promise<void>;
  /** Fetch up to `limit` jobs (1-1000) with their retry count in one statement. */
  fetchMany(queue: string, limit: number, db: QueueSqlExecutor): Promise<FetchedQueueJob[]>;
  /** Complete active jobs in one statement; returns how many were completed. */
  completeMany(queue: string, jobIds: readonly string[], db: QueueSqlExecutor): Promise<number>;
  touch(queue: string, jobId: string, db: QueueSqlExecutor): Promise<number>;
  complete(queue: string, jobId: string, db: QueueSqlExecutor): Promise<number>;
  fail(queue: string, jobId: string, db: QueueSqlExecutor): Promise<number>;
  cancel(queue: string, jobId: string, db: QueueSqlExecutor): Promise<number>;
  schedule(
    queue: string,
    cron: string,
    data: Readonly<Record<string, unknown>>,
    key: string,
    db: QueueSqlExecutor,
  ): Promise<void>;
}
export interface ApiQueueDeliveryPort {
  readonly capability: 'api-queue-delivery';
  admit(
    identity: RequestIdentity,
    command: 'queries.accept' | 'processing.admit',
    input: Readonly<Record<string, unknown>>,
    idempotencyKey: string,
  ): Promise<unknown>;
  claim(
    identity: RequestIdentity,
    poolId: string | undefined,
    idempotencyKey: string,
  ): Promise<unknown | undefined>;
  cancelRun(
    identity: RequestIdentity,
    runId: string,
    expectedVersion: number,
    idempotencyKey: string,
  ): Promise<unknown>;
  mutate(
    identity: RequestIdentity,
    action: 'heartbeat' | 'park' | 'complete' | 'fail' | 'processing.outcome',
    attemptId: string,
    input: Readonly<Record<string, unknown>>,
    idempotencyKey: string,
  ): Promise<unknown>;
}
export interface ApiActionReviewPort {
  readonly capability: 'api-action-review';
  claim(identity: RequestIdentity, idempotencyKey: string): Promise<unknown | undefined>;
  decide(
    identity: RequestIdentity,
    jobId: string,
    deliveryGeneration: number,
    decision: 'approve' | 'reject' | 'ignore',
    idempotencyKey: string,
  ): Promise<unknown>;
}
export interface ApiInvoiceReviewQueuePort {
  readonly capability: 'api-invoice-review-queue';
  redrive(
    identity: RequestIdentity,
    invocationId: string,
    input: Readonly<Record<string, unknown>>,
    idempotencyKey: string,
  ): Promise<unknown>;
  submit(
    identity: RequestIdentity,
    input: Readonly<Record<string, unknown>>,
    idempotencyKey: string,
  ): Promise<unknown>;
  claim(
    identity: RequestIdentity,
    route: Readonly<Record<string, unknown>>,
    idempotencyKey: string,
  ): Promise<unknown | undefined>;
  mutate(
    identity: RequestIdentity,
    invocationId: string,
    kind: 'complete' | 'retry' | 'heartbeat',
    input: Readonly<Record<string, unknown>>,
    idempotencyKey: string,
  ): Promise<unknown>;
  health(identity: RequestIdentity, route: Readonly<Record<string, unknown>>): Promise<unknown>;
}
export interface ApiMailboxQueuePort {
  readonly capability: 'api-mailbox-queue';
  register(
    identity: RequestIdentity,
    input: {
      source: string;
      namespace: string;
      checkpointKey: string;
      scannerPrincipalId: string;
    },
    idempotencyKey: string,
  ): Promise<unknown>;
  claim(
    identity: RequestIdentity,
    sourceId: string,
    kind: 'scan' | 'attachment',
    idempotencyKey: string,
  ): Promise<unknown | undefined>;
  heartbeat(
    identity: RequestIdentity,
    sourceId: string,
    kind: 'scan' | 'attachment',
    jobId: string,
    deliveryGeneration: number,
  ): Promise<unknown>;
  completeScan(
    identity: RequestIdentity,
    sourceId: string,
    input: {
      jobId: string;
      deliveryGeneration: number;
      expectedVersion: number;
      state: Readonly<Record<string, unknown>>;
      attachments: readonly {
        eventId: string;
        messageId: string;
        attachmentRef: string;
      }[];
    },
    idempotencyKey: string,
  ): Promise<unknown>;
  completeAttachment(
    identity: RequestIdentity,
    sourceId: string,
    jobId: string,
    deliveryGeneration: number,
    idempotencyKey: string,
  ): Promise<unknown>;
  admitAttachment(
    identity: RequestIdentity,
    sourceId: string,
    jobId: string,
    deliveryGeneration: number,
    admission: Readonly<Record<string, unknown>>,
    idempotencyKey: string,
  ): Promise<unknown>;
}
export interface CoordinatorQueuePort {
  readonly capability: 'coordinator-queue';
  start(): Promise<void>;
  publish(job: { queue: string; jobId: string; payload: unknown }): Promise<void>;
  schedule(queue: string, at: string): Promise<void>;
  redrive(jobId: string): Promise<void>;
  reconcile(): Promise<void>;
}
export interface CoordinatorActionClaim {
  readonly tenantId: string;
  readonly actionId: string;
  readonly attemptId: string;
  readonly generation: number;
  readonly queueName: string;
  readonly jobId: string;
  readonly deliveryGeneration: number;
  readonly provider: string;
  readonly operation: string;
  readonly credentialAccount: string;
  readonly idempotencyKey: string;
  readonly inputSha256: string;
  readonly dispatchToken?: string;
}
export interface CoordinatorActionQueuePort {
  readonly capability: 'coordinator-action-queue';
  claim(kind: 'dispatch' | 'reconcile'): Promise<CoordinatorActionClaim | undefined>;
  heartbeat(claim: CoordinatorActionClaim): Promise<void>;
  settle(
    claim: CoordinatorActionClaim,
    kind: 'dispatch' | 'reconcile',
    result: string,
  ): Promise<void>;
  /**
   * After a delivery failed in the coordinator, close its attempt if the queue
   * job is dead, so its provider-resource lock is released. A live job is left alone.
   */
  releaseIfDead(claim: CoordinatorActionClaim): Promise<void>;
}
export interface CoordinatorTimerQueuePort {
  readonly capability: 'coordinator-timer-queue';
  /** Fetch and settle at most one due timer; return 1 only when it fired. */
  releaseDue(): Promise<number>;
}
/** Queue delivery owns the cadence and acknowledgement of coordinator maintenance. */
export interface CoordinatorMaintenanceQueuePort {
  readonly capability: 'coordinator-maintenance-queue';
  startOrphanCleanup(handler: () => Promise<void>): Promise<void>;
  startFailedWorkProjection(handler: () => Promise<void>): Promise<void>;
  /** Periodic, cluster-exclusive tick for the tenant purge runner. */
  startTenantPurge?(handler: () => Promise<void>): Promise<void>;
  /**
   * Delete queue jobs by id through the queue library's public API (coordinator queue
   * role). Returns how many jobs were removed; ids that are already gone count as 0.
   */
  deleteJobs?(queue: string, jobIds: readonly string[]): Promise<number>;
  stop(): Promise<void>;
}
export interface ApiArtifactTransferPort {
  readonly capability: 'api-artifact-transfer';
  put(
    body: AsyncIterable<Uint8Array>,
    metadata: Omit<ArtifactDescriptor, 'handle'>,
  ): Promise<ArtifactDescriptor>;
  /**
   * With `expected`, the stream fails with `size_mismatch` or `hash_mismatch`
   * instead of yielding its final chunk when the stored content differs.
   */
  get(
    handle: string,
    expected?: { sha256: string; size: number },
  ): Promise<AsyncIterable<Uint8Array>>;
  writeHandle(
    handle: string,
    body: AsyncIterable<Uint8Array>,
    expected: { sha256?: string; size?: number },
  ): Promise<{ sha256: string; size: number }>;
  verifyHandle(handle: string, expected: { sha256: string; size: number }): Promise<void>;
}
export interface CoordinatorArtifactRetentionPort {
  readonly capability: 'coordinator-artifact-retention';
  deleteClaimed(input: {
    handle: string;
    retentionClaimId: AgentDbId;
    auditId: AgentDbId;
    /** When given, the delete is refused with `fenced_delete` unless the content matches. */
    expected?: { sha256?: string; size?: number };
  }): Promise<void>;
  reconcile(): Promise<void>;
  /** Count without deleting. Required when running tenant purges. */
  countTenantPrefix?(tenantId: AgentDbId): Promise<number>;
  /** Idempotently deletes every artifact body under `t/<tenantId>/`; returns objects removed. */
  deleteTenantPrefix(tenantId: AgentDbId): Promise<{ deleted: number }>;
}
export interface SignedModuleMigratorPort {
  readonly capability: 'signed-module-migrator';
  migrate(bundle: { manifestChecksum: string; signature: string }): Promise<void>;
}
export interface GovernedSchemaExecutorPort {
  readonly capability: 'governed-schema-executor';
  execute(statement: string, approvalId: AgentDbId): Promise<void>;
}
export interface TelemetryPort {
  readonly capability: 'redacted-telemetry';
  record(name: string, attributes: Readonly<Record<string, string | number | boolean>>): void;
}
export interface ClockPort {
  now(): string;
}
export interface IdPort {
  create(): AgentDbId;
}

export interface ApiRequestScope {
  readonly commands: ApiCoreCommandPort;
  readonly queries: ApiCoreQueryPort;
  authorize(permission: string): Promise<void>;
}
/**
 * Starts one transaction on one connection, invokes trusted begin_request with
 * the resolved identity, and runs authorization and command/query work inside
 * the callback. Success commits; any thrown/rejected error rolls back. Scoped
 * capabilities are invalid after the callback settles and must never be cached.
 */
export interface ApiRequestUnitOfWorkPort {
  readonly capability: 'api-request-unit-of-work';
  run<T>(identity: RequestIdentity, work: (scope: ApiRequestScope) => Promise<T>): Promise<T>;
}
