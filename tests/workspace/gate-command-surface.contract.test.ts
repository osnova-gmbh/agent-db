import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const migrationsDir = join(repoRoot, 'migrations', 'core');

/**
 * `POST /v1/admin/tenants` returned 500 on main because core.cmd_create_tenant was dropped by
 * the baseline rewrite while the API still called it. Every SQL function the packaged-runtime
 * gate path (tenant, principal, membership, artifact upload, request context) calls from the
 * database package must be defined by a migration.
 */
const GATE_PATH_FUNCTIONS = [
  'begin_request',
  'switch_request_principal',
  'lookup_identity',
  'list_active_memberships',
  'resolve_request_principal',
  'cmd_create_tenant',
  'cmd_transition_tenant',
  'cmd_resolve_principal',
  'cmd_create_membership',
  'cmd_allocate_artifact_upload',
  'cmd_finalize_artifact_upload',
  'cmd_get_artifact',
  'get_artifact_upload',
];

function migrationSql(): string {
  return readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => readFileSync(join(migrationsDir, name), 'utf8'))
    .join('\n');
}

describe('packaged-runtime gate command surface', () => {
  it('defines every SQL function the gate path calls', () => {
    const sql = migrationSql();
    const missing = GATE_PATH_FUNCTIONS.filter(
      (name) => !new RegExp(`CREATE (?:OR REPLACE )?FUNCTION core\\.${name}\\(`).test(sql),
    );
    expect(missing).toEqual([]);
  });

  it('is referenced by the database package commands it covers', () => {
    const tenants = readFileSync(
      join(repoRoot, 'packages/database/src/commands/tenants.ts'),
      'utf8',
    );
    expect(tenants).toContain('core.cmd_create_tenant(');
    const artifacts = readFileSync(
      join(repoRoot, 'packages/database/src/commands/artifacts.ts'),
      'utf8',
    );
    expect(artifacts).toContain('core.get_artifact_upload(');
  });
});
