import type { AgentDbId, RequestIdentity } from '@agentdb/contracts';

/** Resolved caller identity without bearer tokens or raw credentials. */
export interface AuthenticatedRequestContext {
  readonly principalId: AgentDbId;
  readonly scope: RequestIdentity['scope'];
  readonly tenantId?: AgentDbId;
  readonly requestId: AgentDbId;
  readonly correlationId: AgentDbId;
}

/** Verifies OIDC bearer tokens for human and ordinary service callers. */
export interface RequestAuthenticationPort {
  readonly capability: 'request-authentication';
  authenticate(input: {
    authorizationHeader: string | undefined;
    path: string;
    requestId: string;
    correlationId: string;
  }): Promise<AuthenticatedRequestContext>;
}

/** Verified pool-worker identity derived from configured service credentials. */
export interface VerifiedPoolWorkerContext {
  readonly binding?: { tenantId: AgentDbId; workerId: AgentDbId; poolId: AgentDbId };
  readonly workerPrincipalId: AgentDbId;
  readonly requestId: AgentDbId;
  readonly correlationId: AgentDbId;
}

/** Verifies configured pool-worker credentials without accepting caller tenant identity. */
export interface PoolWorkerCredentialPort {
  readonly capability: 'pool-worker-credential';
  verify(input: {
    authorizationHeader: string | undefined;
    requestId: string;
    correlationId: string;
  }): Promise<VerifiedPoolWorkerContext>;
}

/** Verified provider callback context with replay protection metadata only. */
export interface VerifiedProviderCallbackContext {
  readonly providerId: string;
  readonly callbackId: AgentDbId;
  readonly requestId: AgentDbId;
  readonly correlationId: AgentDbId;
}

/** Verifies signed provider callbacks and rejects stale or replayed deliveries. */
export interface ProviderCallbackVerificationPort {
  readonly capability: 'provider-callback-verification';
  verify(input: {
    signatureHeader: string | undefined;
    timestampHeader: string | undefined;
    /** The request method and path; both are signed, and the path names the provider. */
    method: string;
    path: string;
    body: Uint8Array;
    requestId: string;
    correlationId: string;
  }): Promise<VerifiedProviderCallbackContext>;
}

/** Verified attempt context bound to worker principal, token, and generation. */
export interface VerifiedAttemptCredentialContext {
  readonly attemptId: AgentDbId;
  readonly generation: number;
  readonly workerPrincipalId: AgentDbId;
  readonly requestId: AgentDbId;
  readonly correlationId: AgentDbId;
  /** The attempt's tenant, set when the attempt was found by its token alone. */
  readonly tenantId?: AgentDbId;
}

/** Verifies opaque attempt tokens for worker write routes, including execution-keyed paths. */
export interface AttemptCredentialPort {
  readonly capability: 'attempt-credential';
  verify(input: {
    workerPrincipalId: AgentDbId;
    attemptTokenHeader: string | undefined;
    attemptId?: AgentDbId;
    executionId?: AgentDbId;
    /**
     * A route without an attempt or execution id (the governance routes): find the one live
     * attempt of this worker principal that the token names.
     */
    resolveByToken?: boolean;
    requestId: string;
    correlationId: string;
  }): Promise<VerifiedAttemptCredentialContext>;
}

/** Verifies an opaque provider token bound to one current action attempt. */
export interface ProviderDispatchCredentialPort {
  readonly capability: 'provider-dispatch-credential';
  verify(input: {
    authorizationHeader: string | undefined;
    attemptId: string;
    requestId: string;
    correlationId: string;
  }): Promise<AuthenticatedRequestContext>;
}
