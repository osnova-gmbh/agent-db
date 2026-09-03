import type { DeploymentMode, OidcPolicyConfig } from '../config/types.js';

export interface ResolvedPrincipal {
  readonly principalId: string;
  readonly kind: string;
  readonly status: string;
}

export interface ActiveMembership {
  readonly tenantId: string;
}

/** Injected directory for issuer/subject principal lookup and active membership resolution. */
export interface PrincipalMembershipDirectory {
  lookupIdentity(issuer: string, subject: string): Promise<ResolvedPrincipal | undefined>;
  listActiveMemberships(principalId: string): Promise<readonly ActiveMembership[]>;
}

export interface PlatformAdminBinding {
  readonly issuer: string;
  readonly subject: string;
}

export interface JwkRsaPublicKey {
  readonly kid: string;
  readonly kty: 'RSA';
  readonly alg?: string;
  readonly n: string;
  readonly e: string;
}

export interface JwksDocument {
  readonly keys: readonly JwkRsaPublicKey[];
}

export interface JwksFetcher {
  fetch(jwksUri: string): Promise<JwksDocument>;
}

export interface OidcAuthRuntimeConfig extends OidcPolicyConfig {
  readonly mode: DeploymentMode;
  readonly jwksCacheTtlMs: number;
  readonly jwksCacheMaxEntries: number;
}

export interface WorkerAuthRuntimeConfig {
  readonly credential: string;
  readonly workerPrincipalId: string;
}

export interface ProviderCallbackRuntimeConfig {
  readonly signingSecret: string;
  readonly replayWindowSeconds: number;
  readonly replayCacheMaxEntries: number;
}

export interface AuthAdapterSecrets {
  readonly workerCredential: string;
  readonly providerCallbackSecret: string;
}
