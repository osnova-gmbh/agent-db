import type {
  ApiArtifactTransferPort,
  ApiCoreCommandPort,
  ApiCoreQueryPort,
  ApiTransactionalQueuePort,
  ApiRequestScope,
  ApiRequestUnitOfWorkPort,
  CoordinatorArtifactRetentionPort,
  CoordinatorCommandPort,
  CoordinatorQueuePort,
  GovernedSchemaExecutorPort,
  SignedModuleMigratorPort,
} from '@agentdb/application';

declare const apiCommands: ApiCoreCommandPort;
declare const coordinatorCommands: CoordinatorCommandPort;
declare const apiArtifacts: ApiArtifactTransferPort;
declare const coordinatorArtifacts: CoordinatorArtifactRetentionPort;
declare const apiQueue: ApiTransactionalQueuePort;
declare const coordinatorQueue: CoordinatorQueuePort;
declare const migrator: SignedModuleMigratorPort;
declare const schemaExecutor: GovernedSchemaExecutorPort;
declare const requestScope: ApiRequestScope;
// @ts-expect-error Process-specific command grants are intentionally non-assignable.
const invalidCoordinatorCommands: CoordinatorCommandPort = apiCommands;
// @ts-expect-error Process-specific command grants are intentionally non-assignable.
const invalidApiCommands: ApiCoreCommandPort = coordinatorCommands;
// @ts-expect-error Transfer capability cannot obtain retention deletion authority.
const invalidRetention: CoordinatorArtifactRetentionPort = apiArtifacts;
// @ts-expect-error Retention capability cannot transfer artifact bodies.
const invalidTransfer: ApiArtifactTransferPort = coordinatorArtifacts;
// @ts-expect-error API queue consumers cannot supervise coordinator transport.
const invalidCoordinatorQueue: CoordinatorQueuePort = apiQueue;
// @ts-expect-error Coordinator queue supervision cannot claim API jobs.
const invalidApiQueue: ApiTransactionalQueuePort = coordinatorQueue;
// @ts-expect-error A validated signed bundle does not grant arbitrary schema execution.
const invalidExecutor: GovernedSchemaExecutorPort = migrator;
// @ts-expect-error Governed schema authority cannot impersonate signed-module migration.
const invalidMigrator: SignedModuleMigratorPort = schemaExecutor;
// @ts-expect-error Commands and queries are scoped values, never a unit-of-work factory.
const invalidUnitOfWork: ApiRequestUnitOfWorkPort = requestScope;
declare const escapedCommands: ApiCoreCommandPort;
declare const escapedQueries: ApiCoreQueryPort;
void [
  invalidCoordinatorCommands,
  invalidApiCommands,
  invalidRetention,
  invalidTransfer,
  invalidCoordinatorQueue,
  invalidApiQueue,
  invalidExecutor,
  invalidMigrator,
  invalidUnitOfWork,
  escapedCommands,
  escapedQueries,
];
