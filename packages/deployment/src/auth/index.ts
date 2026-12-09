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
  type CreateProductionAuthAdaptersInput,
  type ProductionAuthAdapters,
} from './factory.js';
export {
  createOidcRequestAuthenticator,
  type OidcRequestAuthenticatorOptions,
} from './oidc-request-auth.js';
export {
  createProviderCallbackVerifier,
  defaultProviderIdResolver,
  type ProviderCallbackVerifierOptions,
} from './provider-callback.js';
export { buildAuthReadinessSnapshot, type AuthReadinessSnapshot } from './readiness.js';
export { assertPlatformAdminBinding, resolveRequestScope } from './scope.js';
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
  JwkRsaPublicKey,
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
export { JwksCache, createHttpJwksFetcher, type JwksCacheOptions } from './jwks-cache.js';
export {
  assertJwtPolicy,
  assertJwtTimeClaims,
  decodeJwt,
  normalizeIssuer,
  normalizeSubject,
  verifyJwtSignature,
  type VerifiedJwtClaims,
} from './jwt.js';
export { parseBearerAuthorization } from './bearer.js';
export {
  base64UrlDecode,
  constantTimeEqual,
  constantTimeEqualHex,
  digestSha256Hex,
} from './crypto-utils.js';
