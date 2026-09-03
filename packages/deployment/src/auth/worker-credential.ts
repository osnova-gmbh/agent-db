import type { PoolWorkerCredentialPort, VerifiedPoolWorkerContext } from '@agentdb/application';
import type { WorkerAuthRuntimeConfig } from './types.js';
import { parseBearerAuthorization } from './bearer.js';
import { constantTimeEqual, digestSha256Hex } from './crypto-utils.js';
import { authenticationRequired } from './errors.js';

export function createPoolWorkerCredentialVerifier(
  config: WorkerAuthRuntimeConfig,
): PoolWorkerCredentialPort {
  const expectedDigest = digestSha256Hex(config.credential);
  return {
    capability: 'pool-worker-credential',
    async verify(input): Promise<VerifiedPoolWorkerContext> {
      const presented = parseBearerAuthorization(input.authorizationHeader);
      const presentedDigest = digestSha256Hex(presented);
      if (!constantTimeEqual(expectedDigest, presentedDigest)) {
        throw authenticationRequired('invalid worker credential');
      }
      return {
        workerPrincipalId: config.workerPrincipalId,
        requestId: input.requestId,
        correlationId: input.correlationId,
      };
    },
  };
}
