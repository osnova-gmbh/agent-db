import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type {
  AttemptCredentialPort,
  PoolWorkerCredentialPort,
  ProviderCallbackVerificationPort,
  RequestAuthenticationPort,
} from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';
import { extractPathIds, resolveHttpAuthClass } from './auth-catalog.js';

function header(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

function requestIds(request: IncomingMessage): { requestId: string; correlationId: string } {
  return {
    requestId: header(request, 'x-agentdb-request-id') ?? randomUUID(),
    correlationId: header(request, 'x-agentdb-correlation-id') ?? randomUUID(),
  };
}

export interface HttpAuthPorts {
  readonly requestAuthentication: RequestAuthenticationPort;
  readonly poolWorkerCredential: PoolWorkerCredentialPort;
  readonly attemptCredential: AttemptCredentialPort;
  readonly providerCallbackVerification: ProviderCallbackVerificationPort;
  readonly providerCallbackPrincipalId: string;
}

export async function authenticateHttpRequest(
  request: IncomingMessage,
  path: string,
  method: string,
  rawBody: Uint8Array | undefined,
  ports: HttpAuthPorts,
): Promise<RequestIdentity | undefined> {
  const authClass = resolveHttpAuthClass(method, path);
  if (!authClass || authClass === 'public') {
    return undefined;
  }
  const ids = requestIds(request);
  if (authClass === 'clientOrAttempt' && header(request, 'x-agentdb-attempt-token') !== undefined) {
    return authenticateTokenAttempt(request, ids, ports);
  }
  if (authClass === 'providerCallback') {
    if (!rawBody) {
      throw new HttpCommandError('authentication_required', 'callback body required');
    }
    const verified = await ports.providerCallbackVerification.verify({
      signatureHeader: header(request, 'x-agentdb-signature'),
      timestampHeader: header(request, 'x-agentdb-timestamp'),
      method,
      path,
      body: rawBody,
      requestId: ids.requestId,
      correlationId: ids.correlationId,
    });
    // The route reads the provider from the path; it must be the provider whose secret
    // verified the signature.
    if (verified.providerId !== extractPathIds(path).provider) {
      throw new HttpCommandError('authentication_required', 'callback provider mismatch');
    }
    // Open (needs core.cmd_provider_callback): platform scope until the SQL binds the
    // callback to the provider configuration's tenant.
    return {
      scope: 'platform',
      principalId: ports.providerCallbackPrincipalId,
      requestId: ids.requestId,
      correlationId: ids.correlationId,
    };
  }
  if (authClass === 'poolWorker' || authClass === 'attempt') {
    const worker = await ports.poolWorkerCredential.verify({
      authorizationHeader: header(request, 'authorization'),
      requestId: ids.requestId,
      correlationId: ids.correlationId,
    });
    const binding = worker.binding
      ? {
          tenantId: worker.binding.tenantId,
          workerId: worker.binding.workerId,
          workerPoolId: worker.binding.poolId,
        }
      : {};
    if (authClass === 'poolWorker') {
      return {
        scope: 'worker',
        principalId: worker.workerPrincipalId,
        ...binding,
        requestId: ids.requestId,
        correlationId: ids.correlationId,
      };
    }
    const pathIds = extractPathIds(path);
    const attemptToken = header(request, 'x-agentdb-attempt-token');
    const verified = await ports.attemptCredential.verify({
      workerPrincipalId: worker.workerPrincipalId,
      attemptTokenHeader: attemptToken,
      ...(pathIds.attemptId ? { attemptId: pathIds.attemptId } : {}),
      ...(pathIds.executionId ? { executionId: pathIds.executionId } : {}),
      requestId: ids.requestId,
      correlationId: ids.correlationId,
    });
    const trimmedToken = attemptToken?.trim();
    return {
      scope: 'worker',
      principalId: worker.workerPrincipalId,
      ...binding,
      requestId: ids.requestId,
      correlationId: ids.correlationId,
      attemptId: verified.attemptId,
      ...(trimmedToken ? { attemptToken: trimmedToken } : {}),
    };
  }
  // 'client', 'clientOrAttempt' without an attempt token, and the OIDC admin classes.
  const authenticated = await ports.requestAuthentication.authenticate({
    authorizationHeader: header(request, 'authorization'),
    path,
    requestId: ids.requestId,
    correlationId: ids.correlationId,
  });
  return {
    scope: authenticated.scope,
    principalId: authenticated.principalId,
    requestId: authenticated.requestId,
    correlationId: authenticated.correlationId,
    ...(authenticated.tenantId ? { tenantId: authenticated.tenantId } : {}),
  };
}

/**
 * A `clientOrAttempt` route called with `X-AgentDb-Attempt-Token`: the caller must hold the
 * pool-worker bearer, and the token must name a live attempt of that worker principal. The
 * routes carry no attempt id, so the attempt (and its tenant) is found by the token. The
 * tenant therefore comes from the attempt, never from the body or another header; a scoped
 * worker token bound to another tenant fails closed. The worker-step transaction verifies the
 * attempt again with core.verify_worker_attempt, as on the attempt routes.
 */
async function authenticateTokenAttempt(
  request: IncomingMessage,
  ids: { requestId: string; correlationId: string },
  ports: HttpAuthPorts,
): Promise<RequestIdentity> {
  const worker = await ports.poolWorkerCredential.verify({
    authorizationHeader: header(request, 'authorization'),
    requestId: ids.requestId,
    correlationId: ids.correlationId,
  });
  const attemptToken = header(request, 'x-agentdb-attempt-token');
  const verified = await ports.attemptCredential.verify({
    workerPrincipalId: worker.workerPrincipalId,
    attemptTokenHeader: attemptToken,
    resolveByToken: true,
    requestId: ids.requestId,
    correlationId: ids.correlationId,
  });
  const tenantId = verified.tenantId;
  if (!tenantId || (worker.binding && worker.binding.tenantId !== tenantId)) {
    throw new HttpCommandError('authentication_required', 'invalid attempt credential');
  }
  const trimmedToken = attemptToken?.trim();
  if (!trimmedToken) throw new HttpCommandError('authentication_required', 'attempt token');
  return {
    scope: 'worker',
    principalId: worker.workerPrincipalId,
    tenantId,
    ...(worker.binding
      ? { workerId: worker.binding.workerId, workerPoolId: worker.binding.poolId }
      : {}),
    requestId: ids.requestId,
    correlationId: ids.correlationId,
    attemptId: verified.attemptId,
    attemptToken: trimmedToken,
  };
}
