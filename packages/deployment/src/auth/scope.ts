import type { RequestScope } from '@agentdb/application';
import type {
  ActiveMembership,
  PlatformAdminBinding,
  PrincipalMembershipDirectory,
  ResolvedPrincipal,
  ResolvedPrincipalMemberships,
} from './types.js';
import { authenticationRequired, permissionDenied } from './errors.js';
import { normalizeIssuer, normalizeSubject } from './jwt.js';

/**
 * The request's principal by issuer and subject, with its active memberships when the
 * directory reads both in one round trip; otherwise memberships are left to
 * resolveRequestScope, which reads them only for a tenant caller.
 */
export async function lookupRequestPrincipal(
  directory: PrincipalMembershipDirectory,
  issuer: string,
  subject: string,
): Promise<{ identity?: ResolvedPrincipal; memberships?: readonly ActiveMembership[] }> {
  if (directory.resolvePrincipal) {
    const resolved: ResolvedPrincipalMemberships = await directory.resolvePrincipal(
      issuer,
      subject,
    );
    return resolved.identity
      ? { identity: resolved.identity, memberships: resolved.memberships }
      : {};
  }
  const identity = await directory.lookupIdentity(issuer, subject);
  return identity ? { identity } : {};
}

export async function resolveRequestScope(input: {
  path: string;
  issuer: string;
  subject: string;
  identity: ResolvedPrincipal;
  directory: PrincipalMembershipDirectory;
  platformAdminBinding?: PlatformAdminBinding;
  /** Memberships read with the identity in this request; read from the directory if absent. */
  memberships?: readonly ActiveMembership[];
}): Promise<{ scope: RequestScope; tenantId?: string }> {
  if (input.path.startsWith('/v1/worker/')) {
    throw authenticationRequired('worker routes require pool-worker credentials');
  }
  if (input.identity.status !== 'active') {
    throw authenticationRequired('principal revoked');
  }
  if (input.path.startsWith('/v1/admin/')) {
    return resolvePlatformScope(
      input.identity,
      input.issuer,
      input.subject,
      input.platformAdminBinding,
    );
  }
  if (input.identity.kind === 'platform_admin') {
    assertPlatformAdminBinding(
      input.issuer,
      input.subject,
      input.identity,
      input.platformAdminBinding,
    );
    return { scope: 'platform' };
  }
  return resolveTenantScope(
    input.memberships ?? (await input.directory.listActiveMemberships(input.identity.principalId)),
  );
}

function resolvePlatformScope(
  identity: ResolvedPrincipal,
  issuer: string,
  subject: string,
  binding: PlatformAdminBinding | undefined,
): { scope: 'platform' } {
  if (identity.kind !== 'platform_admin') {
    throw permissionDenied('platform administrator required');
  }
  assertPlatformAdminBinding(issuer, subject, identity, binding);
  return { scope: 'platform' };
}

function resolveTenantScope(memberships: readonly ActiveMembership[]): {
  scope: 'tenant';
  tenantId: string;
} {
  if (memberships.length === 0) {
    throw permissionDenied('active membership required');
  }
  if (memberships.length > 1) {
    throw permissionDenied('ambiguous tenant membership');
  }
  const tenantId = memberships[0]?.tenantId;
  if (!tenantId) {
    throw permissionDenied('active membership required');
  }
  return { scope: 'tenant', tenantId };
}

export function assertPlatformAdminBinding(
  issuer: string,
  subject: string,
  identity: ResolvedPrincipal,
  binding: PlatformAdminBinding | undefined,
): void {
  if (identity.kind !== 'platform_admin') {
    return;
  }
  if (!binding) {
    return;
  }
  const normalizedIssuer = normalizeIssuer(issuer);
  const normalizedSubject = normalizeSubject(subject);
  const bindingIssuer = normalizeIssuer(binding.issuer);
  const bindingSubject = normalizeSubject(binding.subject);
  if (normalizedIssuer !== bindingIssuer || normalizedSubject !== bindingSubject) {
    throw permissionDenied('platform administrator binding mismatch');
  }
}
