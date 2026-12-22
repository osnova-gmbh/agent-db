import type { JwksCache } from './jwks-cache.js';
import type { OidcAuthRuntimeConfig, ProviderCallbackRuntimeConfig } from './types.js';

export interface AuthReadinessSnapshot {
  readonly oidc: {
    readonly issuer: string;
    readonly jwksUri: string;
    readonly audiences: readonly string[];
    readonly algorithms: readonly string[];
    readonly jwksCacheEntries: number;
    readonly jwksLastRefreshAt: number | undefined;
  };
  readonly worker: {
    readonly configured: boolean;
  };
  readonly providerCallback: {
    readonly configured: boolean;
    readonly replayWindowSeconds: number;
  };
}

export function buildAuthReadinessSnapshot(input: {
  oidc: OidcAuthRuntimeConfig;
  jwksCache: JwksCache;
  workerConfigured: boolean;
  providerCallback: ProviderCallbackRuntimeConfig;
}): AuthReadinessSnapshot {
  return {
    oidc: {
      issuer: input.oidc.issuer,
      jwksUri: input.oidc.jwksUri,
      audiences: input.oidc.audiences,
      algorithms: input.oidc.algorithms,
      jwksCacheEntries: input.jwksCache.size,
      jwksLastRefreshAt: input.jwksCache.lastRefreshTimestamp,
    },
    worker: {
      configured: input.workerConfigured,
    },
    providerCallback: {
      configured: input.providerCallback.providerSecrets.size > 0,
      replayWindowSeconds: input.providerCallback.replayWindowSeconds,
    },
  };
}
