export type {
  AttemptCredentialPort,
  ProviderDispatchCredentialPort,
  AuthenticatedRequestContext,
  PoolWorkerCredentialPort,
  ProviderCallbackVerificationPort,
  RequestAuthenticationPort,
  VerifiedAttemptCredentialContext,
  VerifiedPoolWorkerContext,
  VerifiedProviderCallbackContext,
} from './auth-ports.js';
export type {
  StructuredLogAttributes,
  StructuredLogEvent,
  StructuredLogLevel,
  StructuredLogValue,
  StructuredLoggingPort,
} from './logging-ports.js';
export type {
  AgentDbError,
  AgentDbId,
  CohortTransitionResource,
  RequestIdentity,
  RequestScope,
} from '@agentdb/contracts';
export { isErrorCode } from '@agentdb/contracts';
export type {
  ApiArtifactTransferPort,
  ApiActionReviewPort,
  ApiMailboxQueuePort,
  ApiInvoiceReviewQueuePort,
  ApiCoreCommandPort,
  ApiCoreQueryPort,
  ApiQueueDeliveryPort,
  ApiTransactionalQueuePort,
  FetchedQueueJob,
  QueueSendPolicy,
  QueueSqlExecutor,
  ApiRequestScope,
  ApiRequestUnitOfWorkPort,
  ClockPort,
  CoordinatorArtifactRetentionPort,
  CoordinatorActionClaim,
  CoordinatorActionQueuePort,
  CoordinatorTimerQueuePort,
  CoordinatorCommandPort,
  CoordinatorMaintenanceQueuePort,
  CoordinatorQueuePort,
  GovernedSchemaExecutorPort,
  IdPort,
  SignedModuleMigratorPort,
  TelemetryPort,
} from './ports.js';

export type { ApiMessagingPort, MessageRequestContext } from './messaging.js';
export {
  parseTraceparent,
  formatTraceparent,
  propagatingTracer,
  traceIdAsUuid,
  type TraceContext,
  type MessageSpan,
  type MessageTracer,
  type SpanAttributes,
} from './message-trace.js';

export { parseMessageIntent, rfc8785 } from '@agentdb/contracts';
export type { MessageIntent, MessageTask, MessagePage } from '@agentdb/contracts';

export { parseAcceptQueryRequest, parseAdmitProcessingIntakeRequest } from '@agentdb/contracts';
