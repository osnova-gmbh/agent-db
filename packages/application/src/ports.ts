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
export interface ApiQueuePort {
  readonly capability: 'api-queue';
  fetch(queue: string): Promise<unknown>;
  touch(jobId: string): Promise<void>;
  complete(jobId: string): Promise<void>;
  fail(jobId: string): Promise<void>;
}
export interface CoordinatorQueuePort {
  readonly capability: 'coordinator-queue';
  start(): Promise<void>;
  publish(job: { queue: string; jobId: string; payload: unknown }): Promise<void>;
  schedule(queue: string, at: string): Promise<void>;
  redrive(jobId: string): Promise<void>;
  reconcile(): Promise<void>;
}
export interface ApiArtifactTransferPort {
  readonly capability: 'api-artifact-transfer';
  put(
    body: AsyncIterable<Uint8Array>,
    metadata: Omit<ArtifactDescriptor, 'handle'>,
  ): Promise<ArtifactDescriptor>;
  get(handle: string): Promise<AsyncIterable<Uint8Array>>;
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
  }): Promise<void>;
  reconcile(): Promise<void>;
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
