import type { AuthenticatedRequestContext, RequestAuthenticationPort } from '@agentdb/application';
import type { JwksCache } from './jwks-cache.js';
import type {
  OidcAuthRuntimeConfig,
  PlatformAdminBinding,
  PrincipalMembershipDirectory,
} from './types.js';
import { parseBearerAuthorization } from './bearer.js';
import {
  assertJwtPolicy,
  assertJwtTimeClaims,
  decodeJwt,
  normalizeIssuer,
  normalizeSubject,
  verifyJwtSignature,
} from './jwt.js';
import { assertPlatformAdminBinding, resolveRequestScope } from './scope.js';
import { AuthError, authenticationRequired } from './errors.js';

export interface OidcRequestAuthenticatorOptions {
  readonly config: OidcAuthRuntimeConfig;
  readonly directory: PrincipalMembershipDirectory;
  readonly jwksCache: JwksCache;
  readonly platformAdminBinding?: PlatformAdminBinding;
  readonly now?: () => number;
}

export function createOidcRequestAuthenticator(
  options: OidcRequestAuthenticatorOptions,
): RequestAuthenticationPort {
  const now = options.now ?? (() => Math.floor(Date.now() / 1000));
  return {
    capability: 'request-authentication',
    async authenticate(input): Promise<AuthenticatedRequestContext> {
      const token = parseBearerAuthorization(input.authorizationHeader);
      const decoded = decodeJwt(token);
      const kid = decoded.header.kid;
      if (!kid) {
        throw authenticationRequired('jwt missing key id');
      }
      const claims = assertJwtPolicy(decoded.payload, decoded.header, {
        issuer: options.config.issuer,
        audiences: options.config.audiences,
        algorithms: options.config.algorithms,
      });
      assertJwtTimeClaims(decoded.payload, now(), options.config.clockSkewSeconds);
      let jwk;
      try {
        jwk = await options.jwksCache.getKey(options.config.jwksUri, kid);
      } catch (error) {
        if (
          !(error instanceof AuthError) ||
          !error.message.includes('signing key not found')
        ) {
          throw error;
        }
        jwk = await options.jwksCache.refreshOnUnknownKid(options.config.jwksUri, kid);
      }
      verifyJwtSignature(decoded.header.alg ?? '', decoded.signingInput, decoded.signature, jwk);
      const issuer = normalizeIssuer(claims.issuer);
      const subject = normalizeSubject(claims.subject);
      const identity = await options.directory.lookupIdentity(issuer, subject);
      if (!identity) {
        throw authenticationRequired('unknown identity');
      }
      assertPlatformAdminBinding(issuer, subject, identity, options.platformAdminBinding);
      const resolved = await resolveRequestScope({
        path: input.path,
        issuer,
        subject,
        identity,
        directory: options.directory,
        ...(options.platformAdminBinding
          ? { platformAdminBinding: options.platformAdminBinding }
          : {}),
      });
      const context: AuthenticatedRequestContext = {
        principalId: identity.principalId,
        scope: resolved.scope,
        requestId: input.requestId,
        correlationId: input.correlationId,
      };
      if (resolved.tenantId) {
        return { ...context, tenantId: resolved.tenantId };
      }
      return context;
    },
  };
}
