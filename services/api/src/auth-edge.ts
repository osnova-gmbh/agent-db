import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type {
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

function attemptIdFromPath(path: string): string | undefined {
  return extractPathIds(path).attemptId;
}

export interface HttpAuthPorts {
  readonly requestAuthentication: RequestAuthenticationPort;
  readonly poolWorkerCredential: PoolWorkerCredentialPort;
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
  if (authClass === 'providerCallback') {
    if (!rawBody) {
      throw new HttpCommandError('authentication_required', 'callback body required');
    }
    await ports.providerCallbackVerification.verify({
      signatureHeader: header(request, 'x-agentdb-signature'),
      timestampHeader: header(request, 'x-agentdb-timestamp'),
      body: rawBody,
      requestId: ids.requestId,
      correlationId: ids.correlationId,
    });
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
    const identity: RequestIdentity = {
      scope: 'worker',
      principalId: worker.workerPrincipalId,
      requestId: ids.requestId,
      correlationId: ids.correlationId,
    };
    if (authClass === 'attempt') {
      const attemptId = attemptIdFromPath(path);
      if (!attemptId) {
        throw new HttpCommandError('authentication_required', 'attempt route required');
      }
      return { ...identity, attemptId };
    }
    return identity;
  }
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
