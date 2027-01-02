import type {
  PoolWorkerCredentialPort,
  ProviderCallbackVerificationPort,
  RequestAuthenticationPort,
} from '@agentdb/application';
import type { AgentDbDeploymentConfig } from '../config/types.js';
import { readEnv } from '../config/parse.js';
import { createHttpJwksFetcher, JwksCache } from './jwks-cache.js';
import { createOidcRequestAuthenticator } from './oidc-request-auth.js';
import {
  createProviderCallbackVerifier,
  parseProviderCallbackSecrets,
} from './provider-callback.js';
import { buildAuthReadinessSnapshot, type AuthReadinessSnapshot } from './readiness.js';
import { isTestOnlyRequestAuthenticator } from './test-verifier.js';
import type {
  PlatformAdminBinding,
  PrincipalMembershipDirectory,
  ProviderCallbackRuntimeConfig,
  WorkerAuthRuntimeConfig,
} from './types.js';
import { createPoolWorkerCredentialVerifier, type ResolveWorker } from './worker-credential.js';

const DEFAULT_JWKS_CACHE_TTL_MS = 300_000;
const DEFAULT_JWKS_CACHE_MAX_ENTRIES = 8;
const DEFAULT_CALLBACK_REPLAY_CACHE_MAX = 10_000;

export interface CreateProductionAuthAdaptersInput {
  readonly config: AgentDbDeploymentConfig;
  readonly env: NodeJS.ProcessEnv;
  readonly directory: PrincipalMembershipDirectory;
  readonly workerPrincipalId: string;
  readonly resolveWorker?: ResolveWorker;
  readonly platformAdminBinding?: PlatformAdminBinding;
  /** The provider a legacy single (non-map) callback secret is bound to; 'default' if absent. */
  readonly providerId?: string;
  readonly fetchImpl?: typeof fetch;
}

export interface ProductionAuthAdapters {
  readonly requestAuthentication: RequestAuthenticationPort;
  readonly poolWorkerCredential: PoolWorkerCredentialPort;
  readonly providerCallbackVerification: ProviderCallbackVerificationPort;
  readonly readiness: () => AuthReadinessSnapshot;
}

export function createProductionAuthAdapters(
  input: CreateProductionAuthAdaptersInput,
): ProductionAuthAdapters {
  if (input.config.mode === 'production' && input.config.oidc.issuer === 'agentdb.local') {
    throw new Error('test-only oidc issuer forbidden in production composition');
  }
  const workerCredential = requireSecret(input.env, input.config.workerAuth.credential.envVar);
  const callbackSecret = requireSecret(
    input.env,
    input.config.providerCallback.signingSecret.envVar,
  );
  const jwksCache = new JwksCache({
    ttlMs: DEFAULT_JWKS_CACHE_TTL_MS,
    maxEntries: DEFAULT_JWKS_CACHE_MAX_ENTRIES,
    fetcher: createHttpJwksFetcher(input.fetchImpl),
    requireHttps: input.config.mode === 'production',
  });
  const oidcRuntime = {
    ...input.config.oidc,
    mode: input.config.mode,
    jwksCacheTtlMs: DEFAULT_JWKS_CACHE_TTL_MS,
    jwksCacheMaxEntries: DEFAULT_JWKS_CACHE_MAX_ENTRIES,
  };
  const workerRuntime: WorkerAuthRuntimeConfig = {
    credential: workerCredential,
    workerPrincipalId: input.workerPrincipalId,
  };
  const callbackRuntime: ProviderCallbackRuntimeConfig = {
    providerSecrets: parseProviderCallbackSecrets(callbackSecret, input.providerId ?? 'default'),
    replayWindowSeconds: input.config.providerCallback.replayWindowSeconds,
    replayCacheMaxEntries: DEFAULT_CALLBACK_REPLAY_CACHE_MAX,
  };
  const requestAuthentication = createOidcRequestAuthenticator({
    config: oidcRuntime,
    directory: input.directory,
    jwksCache,
    ...(input.platformAdminBinding ? { platformAdminBinding: input.platformAdminBinding } : {}),
  });
  assertProductionRequestAuthentication(requestAuthentication, input.config.mode);
  return {
    requestAuthentication,
    poolWorkerCredential: createPoolWorkerCredentialVerifier(workerRuntime, input.resolveWorker),
    providerCallbackVerification: createProviderCallbackVerifier(callbackRuntime),
    readiness: () =>
      buildAuthReadinessSnapshot({
        oidc: oidcRuntime,
        jwksCache,
        workerConfigured: workerCredential.length > 0,
        providerCallback: callbackRuntime,
      }),
  };
}

export function assertProductionRequestAuthentication(
  port: RequestAuthenticationPort,
  mode: AgentDbDeploymentConfig['mode'],
): void {
  if (mode === 'production' && isTestOnlyRequestAuthenticator(port)) {
    throw new Error('test-only request authentication adapter forbidden in production');
  }
}

export const PLATFORM_ADMIN_ISSUER_ENV = 'AGENTDB_PLATFORM_ADMIN_ISSUER';
export const PLATFORM_ADMIN_SUBJECT_ENV = 'AGENTDB_PLATFORM_ADMIN_SUBJECT';

/**
 * The optional issuer/subject pin for platform administrators. Both variables or neither:
 * a half-set pair would otherwise silently drop the pin and let any active platform_admin
 * principal reach platform scope, so it fails startup instead.
 */
export function readPlatformAdminBinding(env: NodeJS.ProcessEnv): PlatformAdminBinding | undefined {
  const issuer = readEnv(env, PLATFORM_ADMIN_ISSUER_ENV)?.trim() ?? '';
  const subject = readEnv(env, PLATFORM_ADMIN_SUBJECT_ENV)?.trim() ?? '';
  if (!issuer && !subject) return undefined;
  if (!issuer || !subject) {
    throw new Error(
      `${PLATFORM_ADMIN_ISSUER_ENV} and ${PLATFORM_ADMIN_SUBJECT_ENV} must be set together`,
    );
  }
  return { issuer, subject };
}

function requireSecret(env: NodeJS.ProcessEnv, envVar: string): string {
  const value = readEnv(env, envVar);
  if (!value) {
    throw new Error(`missing required secret environment variable ${envVar}`);
  }
  return value;
}
