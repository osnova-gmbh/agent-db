import type { AgentDbId } from './ids.js';

export interface CreateTenantRequest {
  slug: string;
  displayName: string;
}

export interface TenantResource {
  tenantId: AgentDbId;
  workspaceId?: AgentDbId;
  slug?: string;
  displayName?: string;
  lifecycle: string;
  version: number;
}

export type TenantPurgePhase = 'queue' | 'rows' | 'objects' | 'finishing' | 'done';

/** Body of POST (202) and GET /v1/admin/tenants/{tenantId}/purge. */
export interface TenantPurgeResource {
  tenantId: AgentDbId;
  lifecycle: string;
  version?: number;
  purge: {
    phase: TenantPurgePhase;
    requestedAt: string;
    /** Platform administrator who requested the purge (status read). */
    requestedBy?: AgentDbId;
    /** Per-table deleted row counts; keys are core tables and `<domain schema>.<table>`. */
    rowCounts?: Record<string, number>;
    jobCount?: number;
    objectCount?: number;
    /** When the purge reached `done`; null before. */
    finishedAt?: string | null;
    /** Signed ML-DSA-65 deletion receipt once the purge is done; null before. */
    receipt?: Record<string, unknown> | null;
  };
}

export interface ActivateTenantRequest {
  expectedVersion: number;
}

export interface ResolvePrincipalRequest {
  issuer: string;
  subject: string;
  kind: 'user' | 'agent' | 'service';
  displayName: string;
}

export interface PrincipalResource {
  principalId: AgentDbId;
  created: boolean;
}

export interface CreateMembershipRequest {
  principalId: AgentDbId;
  role: 'tenant_admin' | 'member' | 'viewer';
  workspaceId?: AgentDbId;
  tenantId?: AgentDbId;
}

export interface MembershipResource {
  membershipId: AgentDbId;
  principalId: AgentDbId;
  role: string;
  version: number;
}

const SLUG = /^[a-z][a-z0-9-]{1,62}$/;

function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('validation_failed');
  }
  return value as Record<string, unknown>;
}

function requireString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error('validation_failed');
  }
  return value.trim();
}

export function parseCreateTenantRequest(value: unknown): CreateTenantRequest {
  const record = asRecord(value);
  if ('tenantId' in record || 'principalId' in record) {
    throw new Error('tenant_scope_violation');
  }
  const slug = requireString(record, 'slug').toLowerCase();
  if (!SLUG.test(slug)) throw new Error('validation_failed');
  return { slug, displayName: requireString(record, 'displayName') };
}

export function parseActivateTenantRequest(value: unknown): ActivateTenantRequest {
  const record = asRecord(value);
  const expectedVersion = record['expectedVersion'];
  if (
    typeof expectedVersion !== 'number' ||
    !Number.isInteger(expectedVersion) ||
    expectedVersion < 1
  ) {
    throw new Error('validation_failed');
  }
  return { expectedVersion };
}

export function parseResolvePrincipalRequest(value: unknown): ResolvePrincipalRequest {
  const record = asRecord(value);
  if ('tenantId' in record || 'principalId' in record) {
    throw new Error('tenant_scope_violation');
  }
  const kind = requireString(record, 'kind');
  if (kind !== 'user' && kind !== 'agent' && kind !== 'service') {
    throw new Error('validation_failed');
  }
  return {
    issuer: requireString(record, 'issuer').toLowerCase(),
    subject: requireString(record, 'subject'),
    kind,
    displayName: requireString(record, 'displayName'),
  };
}

export function parseCreateMembershipRequest(value: unknown): CreateMembershipRequest {
  const record = asRecord(value);
  const role = requireString(record, 'role');
  if (role !== 'tenant_admin' && role !== 'member' && role !== 'viewer') {
    throw new Error('validation_failed');
  }
  const request: CreateMembershipRequest = {
    principalId: requireString(record, 'principalId'),
    role,
  };
  if (typeof record['workspaceId'] === 'string') request.workspaceId = record['workspaceId'];
  if (typeof record['tenantId'] === 'string') request.tenantId = record['tenantId'];
  return request;
}
