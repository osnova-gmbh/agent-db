export {
  AuthError,
  authenticationRequired,
  permissionDenied,
  redactAuthMessage,
} from './errors.js';
export type { AuthErrorCode } from './errors.js';
export {
  createProductionAuthAdapters,
  assertProductionRequestAuthentication,
  readPlatformAdminBinding,
  PLATFORM_ADMIN_ISSUER_ENV,
  PLATFORM_ADMIN_SUBJECT_ENV,
  type CreateProductionAuthAdaptersInput,
  type ProductionAuthAdapters,
} from './factory.js';
export {
  createOidcRequestAuthenticator,
  type OidcRequestAuthenticatorOptions,
} from './oidc-request-auth.js';
export {
  createProviderCallbackVerifier,
  parseProviderCallbackSecrets,
  providerCallbackSigningInput,
  providerIdFromCallbackPath,
  signProviderCallback,
  PROVIDER_CALLBACK_MAC_VERSION,
  type ProviderCallbackVerifierOptions,
} from './provider-callback.js';
export { buildAuthReadinessSnapshot, type AuthReadinessSnapshot } from './readiness.js';
export { assertPlatformAdminBinding, isPlatformScopeRoute, resolveRequestScope } from './scope.js';
export {
  createTestRequestAuthenticator,
  isTestOnlyRequestAuthenticator,
  type TestIdentityMapping,
  type TestOnlyRequestAuthenticationPort,
  type TestRequestAuthenticatorOptions,
} from './test-verifier.js';
export type {
  ActiveMembership,
  AuthAdapterSecrets,
  JwkMlDsaPublicKey,
  JwkPublicKey,
  JwksDocument,
  JwksFetcher,
  OidcAuthRuntimeConfig,
  PlatformAdminBinding,
  PrincipalMembershipDirectory,
  ProviderCallbackRuntimeConfig,
  ResolvedPrincipal,
  WorkerAuthRuntimeConfig,
} from './types.js';
export { createPoolWorkerCredentialVerifier } from './worker-credential.js';
export {
  JwksCache,
  createHttpJwksFetcher,
  jwksTlsOptions,
  type HttpJwksFetcherOptions,
  type JwksCacheOptions,
} from './jwks-cache.js';
export {
  assertJwtPolicy,
  assertJwtTimeClaims,
  decodeJwt,
  normalizeIssuer,
  normalizeSubject,
  verifyJwtSignature,
  clearParsedJwtKeys,
  type VerifiedJwtClaims,
} from './jwt.js';
export { parseBearerAuthorization } from './bearer.js';
export {
  base64UrlDecode,
  constantTimeEqual,
  constantTimeEqualHex,
  digestSha256Hex,
} from './crypto-utils.js';
