import type { Pool } from 'pg';
import {
  createPoolWorkerCredentialVerifier,
  createProviderCallbackVerifier,
  createTestRequestAuthenticator,
  defaultProviderIdResolver,
} from '@agentdb/deployment/auth';
import {
  createPrincipalMembershipDirectory,
  createAttemptCredentialVerifier,
} from '../../packages/database/src/index.ts';
import type { HttpAuthPorts } from '../../services/api/src/auth-edge.ts';

const WORKER_PRINCIPAL = '44444444-4444-4444-4444-444444444444';
const PROVIDER_PRINCIPAL = '11111111-1111-1111-1111-111111111111';

export function createIntegrationTestAuthPorts(pool: Pool): HttpAuthPorts {
  const directory = createPrincipalMembershipDirectory(pool);
  const poolWorkerCredential = createPoolWorkerCredentialVerifier({
    credential: process.env['AGENTDB_WORKER_CREDENTIAL'] ?? 'worker-secret',
    workerPrincipalId: WORKER_PRINCIPAL,
  });
  const mappings = new Map<string, { issuer: string; subject: string }>([
    ['platform-admin', { issuer: 'agentdb.local', subject: 'platform-admin' }],
    ['ada', { issuer: 'https://idp.example', subject: 'ada' }],
    ['bev', { issuer: 'https://idp.example', subject: 'bev' }],
    ['cam', { issuer: 'https://idp.example', subject: 'cam' }],
    ['frozen', { issuer: 'https://idp.example', subject: 'frozen' }],
    ['a2-approver', { issuer: 'https://idp.example', subject: 'a2-approver' }],
    ['a2-scanner', { issuer: 'https://idp.example', subject: 'a2-scanner' }],
    ['a2-mailbox-admin', { issuer: 'https://idp.example', subject: 'a2-mailbox-admin' }],
    ['decision-reviewer', { issuer: 'https://idp.example', subject: 'decision-reviewer' }],
    ['decision-outsider', { issuer: 'https://idp.example', subject: 'decision-outsider' }],
    ['worker-1', { issuer: 'agentdb.local', subject: 'worker-1' }],
    ['worker-2', { issuer: 'agentdb.local', subject: 'worker-2' }],
  ]);
  return {
    requestAuthentication: createTestRequestAuthenticator({
      directory,
      mappings,
      platformAdminBinding: { issuer: 'agentdb.local', subject: 'platform-admin' },
    }),
    poolWorkerCredential: {
      capability: 'pool-worker-credential',
      async verify(input) {
        const subject =
          input.authorizationHeader === 'Bearer worker-secret-2' ? 'worker-2' : 'worker-1';
        const verified =
          subject === 'worker-2'
            ? {
                workerPrincipalId: WORKER_PRINCIPAL,
                requestId: input.requestId,
                correlationId: input.correlationId,
              }
            : await poolWorkerCredential.verify(input);
        const worker = await directory.lookupIdentity('agentdb.local', subject);
        if (!worker) throw new Error('integration worker principal is not seeded');
        return { ...verified, workerPrincipalId: worker.principalId };
      },
    },
    attemptCredential: createAttemptCredentialVerifier(pool),
    providerCallbackVerification: createProviderCallbackVerifier({
      signingSecret: process.env['AGENTDB_PROVIDER_CALLBACK_SECRET'] ?? 'callback-secret',
      replayWindowSeconds: 300,
      replayCacheMaxEntries: 1000,
      resolveProviderId: defaultProviderIdResolver('payments'),
    }),
    providerCallbackPrincipalId: PROVIDER_PRINCIPAL,
  };
}

export function bearer(subject: string): Record<string, string> {
  return { authorization: `Bearer ${subject}` };
}
