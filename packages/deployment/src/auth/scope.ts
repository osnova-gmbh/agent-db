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
  if (isPlatformScopeRoute(input.path) && input.identity.kind === 'platform_admin') {
    return resolvePlatformScope(
      input.identity,
      input.issuer,
      input.subject,
      input.platformAdminBinding,
    );
  }
  if (input.path.startsWith('/v1/admin/')) {
    throw permissionDenied('platform administrator required');
  }
  if (input.identity.kind === 'platform_admin') {
    // Platform scope makes every tenant's rows visible (core.tenant_visible), so outside the
    // platform routes an administrator acts only in a tenant it is an active member of.
    assertPlatformAdminBinding(
      input.issuer,
      input.subject,
      input.identity,
      input.platformAdminBinding,
    );
  }
  return resolveTenantScope(
    input.memberships ?? (await input.directory.listActiveMemberships(input.identity.principalId)),
  );
}

/**
 * Routes that run in platform scope for a platform administrator: the /v1/admin/** surface,
 * and the dead-letter redrive and discard of one named queue row, whose SQL resolves the
 * row's own tenant (CONTEXT 3.2). Every other route is tenant scoped, also for an
 * administrator; tenant-wide reads such as the dead-letter list never run in platform scope.
 */
const PLATFORM_OPERATOR_ROUTES: readonly RegExp[] = [
  /^\/v1\/queue\/dead\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(?:redrive|discard)$/,
];

export function isPlatformScopeRoute(path: string): boolean {
  return (
    path.startsWith('/v1/admin/') || PLATFORM_OPERATOR_ROUTES.some((route) => route.test(path))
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
