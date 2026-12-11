import type { DeploymentMode, OidcPolicyConfig } from '../config/types.js';

export interface ResolvedPrincipal {
  readonly principalId: string;
  readonly kind: string;
  readonly status: string;
}

export interface ActiveMembership {
  readonly tenantId: string;
}

/** A principal and its active memberships, read together for one request. */
export interface ResolvedPrincipalMemberships {
  readonly identity?: ResolvedPrincipal;
  readonly memberships: readonly ActiveMembership[];
}

/** Injected directory for issuer/subject principal lookup and active membership resolution. */
export interface PrincipalMembershipDirectory {
  lookupIdentity(issuer: string, subject: string): Promise<ResolvedPrincipal | undefined>;
  listActiveMemberships(principalId: string): Promise<readonly ActiveMembership[]>;
  /**
   * Both lookups in one round trip, read fresh for every request (never cached), so a
   * revoked identity, principal, membership or tenant fails the next request. Optional:
   * authenticators fall back to lookupIdentity and listActiveMemberships without it.
   */
  resolvePrincipal?(issuer: string, subject: string): Promise<ResolvedPrincipalMemberships>;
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

/** Post-quantum JWK (draft-ietf-cose-dilithium): an ML-DSA-65 public key. */
export interface JwkMlDsaPublicKey {
  readonly kid: string;
  readonly kty: 'AKP';
  readonly alg: 'ML-DSA-65';
  readonly pub: string;
}

export type JwkPublicKey = JwkRsaPublicKey | JwkMlDsaPublicKey;

export interface JwksDocument {
  readonly keys: readonly JwkPublicKey[];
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
