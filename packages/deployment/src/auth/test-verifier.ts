import type { AuthenticatedRequestContext, RequestAuthenticationPort } from '@agentdb/application';
import type { PlatformAdminBinding, PrincipalMembershipDirectory } from './types.js';
import { parseBearerAuthorization } from './bearer.js';
import { normalizeIssuer, normalizeSubject } from './jwt.js';
import {
  assertPlatformAdminBinding,
  lookupRequestPrincipal,
  resolveRequestScope,
} from './scope.js';
import { authenticationRequired } from './errors.js';

export interface TestIdentityMapping {
  readonly issuer: string;
  readonly subject: string;
}

export interface TestRequestAuthenticatorOptions {
  readonly directory: PrincipalMembershipDirectory;
  readonly mappings: ReadonlyMap<string, TestIdentityMapping>;
  readonly platformAdminBinding?: PlatformAdminBinding;
}

/** Structural marker used by production composition to reject test-only adapters. */
export interface TestOnlyRequestAuthenticationPort extends RequestAuthenticationPort {
  readonly testOnly: true;
}

export function createTestRequestAuthenticator(
  options: TestRequestAuthenticatorOptions,
): TestOnlyRequestAuthenticationPort {
  return {
    capability: 'request-authentication',
    testOnly: true,
    async authenticate(input): Promise<AuthenticatedRequestContext> {
      const token = parseBearerAuthorization(input.authorizationHeader);
      const mapping = options.mappings.get(token);
      if (!mapping) {
        throw authenticationRequired('unknown test identity token');
      }
      const issuer = normalizeIssuer(mapping.issuer);
      const subject = normalizeSubject(mapping.subject);
      const { identity, memberships } = await lookupRequestPrincipal(
        options.directory,
        issuer,
        subject,
      );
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
        ...(memberships ? { memberships } : {}),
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

export function isTestOnlyRequestAuthenticator(
  port: RequestAuthenticationPort,
): port is TestOnlyRequestAuthenticationPort {
  return (port as TestOnlyRequestAuthenticationPort).testOnly === true;
}
