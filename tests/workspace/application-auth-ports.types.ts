import type {
  PoolWorkerCredentialPort,
  ProviderCallbackVerificationPort,
  RequestAuthenticationPort,
  StructuredLoggingPort,
} from '@agentdb/application';

declare const requestAuth: RequestAuthenticationPort;
declare const workerAuth: PoolWorkerCredentialPort;
declare const callbackAuth: ProviderCallbackVerificationPort;
declare const logging: StructuredLoggingPort;

void callbackAuth;

// @ts-expect-error Authentication ports must not be assignable to worker verification.
const invalidWorkerFromRequest: PoolWorkerCredentialPort = requestAuth;
// @ts-expect-error Worker verification must not impersonate request authentication.
const invalidRequestFromWorker: RequestAuthenticationPort = workerAuth;
// @ts-expect-error Provider callback verification is a separate trust boundary.
const invalidCallbackFromRequest: ProviderCallbackVerificationPort = requestAuth;
// @ts-expect-error Logging is observability-only and cannot authenticate callers.
const invalidAuthFromLogging: RequestAuthenticationPort = logging;

void [
  invalidWorkerFromRequest,
  invalidRequestFromWorker,
  invalidCallbackFromRequest,
  invalidAuthFromLogging,
];
