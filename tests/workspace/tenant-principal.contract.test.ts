import { describe, expect, it } from 'vitest';
import {
  ERROR_CODES,
  parseCreateMembershipRequest,
  parseCreateTenantRequest,
  parseResolvePrincipalRequest,
} from '../../packages/contracts/src/index.ts';

describe('tenant and principal contract schemas', () => {
  it('defines the stable error catalog', () => {
    expect(ERROR_CODES).toContain('tenant_scope_violation');
    expect(ERROR_CODES).toContain('idempotency_conflict');
    expect(ERROR_CODES).toContain('authentication_required');
  });

  it('rejects authoritative tenantId and principalId on create-tenant bodies', () => {
    expect(() =>
      parseCreateTenantRequest({ tenantId: 'x', slug: 'acme', displayName: 'Acme' }),
    ).toThrow(/tenant_scope_violation/);
    expect(() =>
      parseResolvePrincipalRequest({
        principalId: 'x',
        issuer: 'https://idp.example',
        subject: 'ada',
        kind: 'user',
        displayName: 'Ada',
      }),
    ).toThrow(/tenant_scope_violation/);
  });

  it('parses membership target principal as a resource, not caller authority', () => {
    const parsed = parseCreateMembershipRequest({
      principalId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      role: 'tenant_admin',
    });
    expect(parsed.role).toBe('tenant_admin');
    expect(parsed.principalId).toMatch(/^aaaaaaaa/);
  });

  it('accepts a valid tenant create body', () => {
    expect(parseCreateTenantRequest({ slug: 'acme', displayName: 'Acme Corp' })).toEqual({
      slug: 'acme',
      displayName: 'Acme Corp',
    });
  });
});
