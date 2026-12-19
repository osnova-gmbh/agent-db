/**
 * Static pre-flight for tenant module SQL (authoritative checks run against the catalog
 * in the control plane). Gives coding agents constructive hints before `modules/apply`.
 */
export interface TenantSqlFinding {
  readonly code: 'PRIMARY_KEY_NOT_TENANT_FIRST' | 'MISSING_GUC_RLS_POLICY' | 'RLS_NOT_FORCED';
  readonly table: string;
  readonly hint: string;
}

const CREATE_TABLE =
  /create\s+table\s+(?:if\s+not\s+exists\s+)?((?:"[^"]+"|[\w.]+))\s*\(([\s\S]*?)\)\s*;/gi;

function bare(name: string): string {
  return (name.split('.').pop() ?? name).replaceAll('"', '').toLowerCase();
}

export function lintTenantModuleSql(sql: string): TenantSqlFinding[] {
  const findings: TenantSqlFinding[] = [];
  const text = sql.replace(/--.*$/gm, '');
  for (const match of text.matchAll(CREATE_TABLE)) {
    const table = bare(match[1] ?? '');
    const body = match[2] ?? '';
    const pk = /primary\s+key\s*\(\s*"?(\w+)"?/i.exec(body);
    if (!pk || pk[1]?.toLowerCase() !== 'tenant_id')
      findings.push({
        code: 'PRIMARY_KEY_NOT_TENANT_FIRST',
        table,
        hint: `Declare PRIMARY KEY (tenant_id, ...) on ${table}.`,
      });
    const escaped = table.replace(/[^\w]/g, '');
    const enable = new RegExp(
      `alter\\s+table\\s+(?:[\\w."]*\\.)?"?${escaped}"?\\s+enable\\s+row\\s+level\\s+security`,
      'i',
    );
    const force = new RegExp(
      `alter\\s+table\\s+(?:[\\w."]*\\.)?"?${escaped}"?\\s+force\\s+row\\s+level\\s+security`,
      'i',
    );
    if (!enable.test(text) || !force.test(text))
      findings.push({
        code: 'RLS_NOT_FORCED',
        table,
        hint: `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY; ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;`,
      });
    const policy = new RegExp(
      `create\\s+policy\\s+\\S+\\s+on\\s+(?:[\\w."]*\\.)?"?${escaped}"?[\\s\\S]*?tenant_visible\\s*\\(\\s*tenant_id\\s*\\)`,
      'i',
    );
    if (!policy.test(text))
      findings.push({
        code: 'MISSING_GUC_RLS_POLICY',
        table,
        hint: `CREATE POLICY ${table}_isolation ON ${table} USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));`,
      });
  }
  return findings;
}

export function tenantModuleCapability(moduleKey: string): string {
  return `${moduleKey}.*`;
}
