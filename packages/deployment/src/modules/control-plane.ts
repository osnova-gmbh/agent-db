import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { lintTenantModuleSql, type TenantSqlFinding } from '@agentdb/module-kit';

/** Control-plane apply call (HTTP client or in-process command); injected by the caller. */
export type ApplyModuleCall = (request: {
  moduleKey: string;
  version: string;
  sql: string;
  maxSchema?: 'closed' | 'open';
  installationIds?: string[];
}) => Promise<{ status: string; revision: number; grantedCapability: string }>;

export class ModuleLintError extends Error {
  constructor(readonly findings: readonly TenantSqlFinding[]) {
    super(
      `module SQL violates tenant contract: ${findings.map((f) => `${f.code}(${f.table})`).join(', ')}`,
    );
  }
}

/**
 * Installer: concatenates `*.sql` files (lexical order) from a module directory, lints them,
 * and submits through the control plane so no raw Postgres credentials are needed.
 */
export async function installModuleDirectory(
  apply: ApplyModuleCall,
  options: {
    dir: string;
    moduleKey: string;
    version: string;
    maxSchema?: 'closed' | 'open';
    installationIds?: string[];
  },
) {
  const files = (await readdir(options.dir)).filter((f) => f.endsWith('.sql')).sort();
  if (files.length === 0) throw new Error(`no .sql files in ${options.dir}`);
  const parts: string[] = [];
  for (const file of files) parts.push(await readFile(join(options.dir, file), 'utf8'));
  const sql = parts.join('\n');
  const findings = lintTenantModuleSql(sql);
  if (findings.length > 0) throw new ModuleLintError(findings);
  return apply({
    moduleKey: options.moduleKey,
    version: options.version,
    sql,
    ...(options.maxSchema ? { maxSchema: options.maxSchema } : {}),
    ...(options.installationIds ? { installationIds: options.installationIds } : {}),
  });
}
