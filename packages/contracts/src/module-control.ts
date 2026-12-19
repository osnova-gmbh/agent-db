/**
 * Module/schema control-plane contracts (slice 2A).
 * `POST /v1/admin/tenants/{tenantId}/modules/apply`, `GET /v1/admin/tenants/{tenantId}/modules`.
 * Not re-exported from the barrel here; W2-INT wires routes and exports.
 */
export const MODULE_CONTROL_APPLY_PATH = '/v1/admin/tenants/{tenantId}/modules/apply';
export const MODULE_CONTROL_LIST_PATH = '/v1/admin/tenants/{tenantId}/modules';
export const MODULE_CONTRACT_VIOLATION_SIGNAL_TYPE = 'module.contract_violation';

export interface ApplyTenantModuleRequest {
  moduleKey: string;
  version: string;
  sql: string;
  maxSchema?: 'closed' | 'open';
  installationIds?: string[];
}

export interface ApplyTenantModuleResponse {
  status: 'applied' | 'unchanged';
  moduleKey: string;
  version: string;
  schemaName: string;
  revision: number;
  artifactSha256: string;
  grantedCapability: string;
  grantedPrincipalIds: string[];
}

export interface TenantModuleSummary {
  moduleKey: string;
  version: string;
  schemaName: string;
  artifactSha256: string;
  status: string;
  maxSchema: string;
  revision: number;
}

export interface ListTenantModulesResponse {
  modules: TenantModuleSummary[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MODULE_KEY = /^[a-z][a-z0-9._-]{1,95}$/;

export function moduleCapability(moduleKey: string): string {
  return `${moduleKey}.*`;
}

export function parseApplyTenantModuleRequest(value: unknown): ApplyTenantModuleRequest {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('validation_failed');
  const v = value as Record<string, unknown>;
  const allowed = new Set(['moduleKey', 'version', 'sql', 'maxSchema', 'installationIds']);
  for (const key of Object.keys(v)) if (!allowed.has(key)) throw new Error('validation_failed');
  if (typeof v['moduleKey'] !== 'string' || !MODULE_KEY.test(v['moduleKey']))
    throw new Error('validation_failed');
  if (
    typeof v['version'] !== 'string' ||
    v['version'].length < 1 ||
    v['version'].length > 64 ||
    v['version'] !== v['version'].trim()
  )
    throw new Error('validation_failed');
  if (typeof v['sql'] !== 'string' || v['sql'].trim().length === 0 || v['sql'].length > 1_048_576)
    throw new Error('validation_failed');
  const request: ApplyTenantModuleRequest = {
    moduleKey: v['moduleKey'],
    version: v['version'],
    sql: v['sql'],
  };
  if (v['maxSchema'] !== undefined) {
    if (v['maxSchema'] !== 'closed' && v['maxSchema'] !== 'open')
      throw new Error('validation_failed');
    request.maxSchema = v['maxSchema'];
  }
  if (v['installationIds'] !== undefined) {
    const ids = v['installationIds'];
    if (
      !Array.isArray(ids) ||
      ids.length > 64 ||
      !ids.every((id) => typeof id === 'string' && UUID.test(id))
    )
      throw new Error('validation_failed');
    request.installationIds = ids as string[];
  }
  return request;
}

export function parseTenantIdParam(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Error('validation_failed');
  return value;
}
