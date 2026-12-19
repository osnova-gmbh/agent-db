import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import {
  runCoreMigrations,
  withMigratorClient,
} from '../../packages/db-core/src/migration/index.ts';
import {
  withReadOnlyTenantGucTransaction,
  withTenantGucTransaction,
} from '../../packages/database/src/signals.ts';
import {
  adaptMigratorClient,
  applyTenantModule,
  listTenantModules,
  tenantSchemaName,
} from '../../packages/database/src/commands/module-control.ts';

/** Real PG17 proof for slice 2A. */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_module_control_pg17_do_not_print';
const testPort = process.env['AGENTDB_MODULE_CONTROL_TEST_PORT'] ?? '55449';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';

function roleConfig(user: string, password = CANARY): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(testPort),
    connectionTimeoutMillis: 5_000,
    user,
    password,
    database: 'agentdb',
  };
}

async function startEphemeralPostgres(containerName: string): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  const args = [
    'run',
    '-d',
    '--rm',
    '--name',
    containerName,
    '--cpus',
    '1',
    '--memory',
    '1g',
    '-p',
    `127.0.0.1:${testPort}:5432`,
    '-e',
    'POSTGRES_USER=agentdb_local',
    '-e',
    'POSTGRES_PASSWORD=replace-me-local-only',
    '-e',
    'POSTGRES_DB=agentdb',
    '-e',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    '-e',
    'LANG=C.UTF-8',
    '-e',
    'LC_ALL=C.UTF-8',
  ];
  const extraLabel = process.env['AGENTDB_DOCKER_LABEL'];
  if (extraLabel) args.push('--label', extraLabel);
  args.push(pgImage, 'postgres', '-c', 'statement_timeout=30s', '-c', 'max_connections=50');
  await execFileAsync(dockerBin, args);

  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const ready = await execFileAsync(dockerBin, [
      'exec',
      containerName,
      'pg_isready',
      '-h',
      '127.0.0.1',
      '-U',
      'agentdb_local',
      '-d',
      'agentdb',
    ])
      .then(() => true)
      .catch(() => false);
    if (ready) {
      const probe = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
      const ok = await probe
        .connect()
        .then(async () => {
          await probe.end();
          return true;
        })
        .catch(async () => {
          await probe.end().catch(() => undefined);
          return false;
        });
      if (ok) return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL 17 container ${containerName} did not become ready in time`);
}

async function execAdminSql(containerName: string, sql: string): Promise<void> {
  await execFileAsync(dockerBin, [
    'exec',
    containerName,
    'psql',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    'agentdb_local',
    '-d',
    'agentdb',
    '-c',
    sql,
  ]);
}

const DAY0_SQL = `
CREATE TABLE IF NOT EXISTS notes (
  tenant_id uuid NOT NULL,
  note_id uuid NOT NULL DEFAULT gen_random_uuid(),
  body text NOT NULL,
  PRIMARY KEY (tenant_id, note_id)
);
ALTER TABLE notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE notes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notes_isolation ON notes;
CREATE POLICY notes_isolation ON notes
  USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));
CREATE FUNCTION note_count() RETURNS bigint LANGUAGE sql STABLE AS $$ SELECT 1::bigint $$;
`;
const DAY2_SQL = DAY0_SQL.replace(
  'CREATE FUNCTION note_count',
  'CREATE OR REPLACE FUNCTION note_count',
).replace('SELECT 1::bigint', 'SELECT 2::bigint');
const NO_RLS_SQL = `
CREATE TABLE bad_notes (tenant_id uuid NOT NULL, note_id uuid NOT NULL, PRIMARY KEY (tenant_id, note_id));
`;
const BAD_PK_SQL = `
CREATE TABLE bad_pk (
  tenant_id uuid NOT NULL, note_id uuid NOT NULL, PRIMARY KEY (note_id, tenant_id));
ALTER TABLE bad_pk ENABLE ROW LEVEL SECURITY;
ALTER TABLE bad_pk FORCE ROW LEVEL SECURITY;
CREATE POLICY bad_pk_isolation ON bad_pk
  USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));
`;

describe('PG17 module control plane (apply/list)', () => {
  it('applies Day-0 and Day-2 module SQL, rejects contract violations with signals, auto-grants capabilities', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const containerName = `agentdb-module-control-${randomUUID().slice(0, 8)}`;
    try {
      await startEphemeralPostgres(containerName);
      for (const sql of provisionRoleStatements(env)) await execAdminSql(containerName, sql);
      await execAdminSql(containerName, 'GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });

      const migrator = adaptMigratorClient(withMigratorClient);
      const migratorConfig = roleConfig('agentdb_migrator');
      const apiPool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
      apiPool.on('error', () => undefined);
      try {
        const tenant = randomUUID();
        const provisioner = randomUUID();
        const outsider = randomUUID();
        const agentPrincipal = randomUUID();
        await withTenantGucTransaction(apiPool, { scope: 'platform' }, async (client) => {
          await client.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ($1, 'mc-tenant', 'MC Tenant')`,
            [tenant],
          );
          await client.query(
            `INSERT INTO core.principals (principal_id, kind, display_name)
             VALUES ($1, 'agent', 'Provisioner'), ($2, 'agent', 'Outsider'), ($3, 'agent', 'Agent')`,
            [provisioner, outsider, agentPrincipal],
          );
          await client.query(
            `INSERT INTO core.tenant_provisioner_grants
               (tenant_id, principal_id, module_key_pattern, allow_replace_function)
             VALUES ($1, $2, 'acme.notes', true), ($1, $2, 'acme.bad-rls', false), ($1, $2, 'acme.bad-pk', false)`,
            [tenant, provisioner],
          );
        });

        const base = {
          tenantId: tenant,
          actorPrincipalId: provisioner,
          moduleKey: 'acme.notes',
          requestId: 'req-mc-1',
        };

        // Unauthorized principal is rejected in production mode.
        await expect(
          applyTenantModule(migrator, migratorConfig, {
            ...base,
            actorPrincipalId: outsider,
            version: '1.0.0',
            sql: DAY0_SQL,
          }),
        ).rejects.toMatchObject({ code: 'forbidden' });

        // Day-0 apply.
        const day0 = await applyTenantModule(migrator, migratorConfig, {
          ...base,
          version: '1.0.0',
          sql: DAY0_SQL,
        });
        expect(day0).toMatchObject({
          status: 'applied',
          revision: 1,
          schemaName: tenantSchemaName(tenant),
          grantedCapability: 'acme.notes.*',
        });
        expect(day0.grantedPrincipalIds).toContain(provisioner);

        // Same version + same SQL is idempotent.
        const again = await applyTenantModule(migrator, migratorConfig, {
          ...base,
          version: '1.0.0',
          sql: DAY0_SQL,
        });
        expect(again).toMatchObject({ status: 'unchanged', revision: 1 });

        // Day-2 CREATE OR REPLACE FUNCTION update.
        const day2 = await applyTenantModule(migrator, migratorConfig, {
          ...base,
          version: '1.1.0',
          sql: DAY2_SQL,
        });
        expect(day2).toMatchObject({ status: 'applied', revision: 2 });
        const fn = await withReadOnlyTenantGucTransaction(
          apiPool,
          { scope: 'tenant', tenantId: tenant, principalId: provisioner },
          (client) =>
            client.query<{ n: string }>(
              `SELECT pg_get_functiondef(p.oid) AS n FROM pg_proc p
                 JOIN pg_namespace s ON s.oid = p.pronamespace
                WHERE s.nspname = $1 AND p.proname = 'note_count'`,
              [tenantSchemaName(tenant)],
            ),
        );
        expect(fn.rows[0]?.n).toContain('2::bigint');

        // Non-authorized replace without grant/dev is rejected for a provisioner lacking allow_replace_function.
        await withTenantGucTransaction(apiPool, { scope: 'platform' }, (client) =>
          client.query(
            `UPDATE core.tenant_provisioner_grants SET allow_replace_function = false
              WHERE tenant_id = $1`,
            [tenant],
          ),
        );
        await expect(
          applyTenantModule(migrator, migratorConfig, { ...base, version: '1.2.0', sql: DAY2_SQL }),
        ).rejects.toMatchObject({ code: 'forbidden' });
        // ...but dev mode permits it.
        await expect(
          applyTenantModule(
            migrator,
            migratorConfig,
            { ...base, version: '1.2.0', sql: DAY2_SQL, maxSchema: 'open' },
            { mode: 'dev' },
          ),
        ).resolves.toMatchObject({ status: 'applied', revision: 3 });

        // Violations: missing RLS policy and non-tenant_id-first PK are rejected and signalled.
        await expect(
          applyTenantModule(migrator, migratorConfig, {
            ...base,
            moduleKey: 'acme.bad-rls',
            version: '1.0.0',
            sql: NO_RLS_SQL,
          }),
        ).rejects.toMatchObject({ code: 'module_contract_violation' });
        await expect(
          applyTenantModule(migrator, migratorConfig, {
            ...base,
            moduleKey: 'acme.bad-pk',
            version: '1.0.0',
            sql: BAD_PK_SQL,
          }),
        ).rejects.toMatchObject({ code: 'module_contract_violation' });

        const signals = await withReadOnlyTenantGucTransaction(
          apiPool,
          { scope: 'tenant', tenantId: tenant, principalId: provisioner },
          (client) =>
            client.query<{ details: { violations: Array<{ code: string; hint: string }> } }>(
              `SELECT details FROM core.signals
                WHERE tenant_id = $1 AND signal_type_key = 'module.contract_violation'
                ORDER BY recorded_at`,
              [tenant],
            ),
        );
        expect(signals.rows).toHaveLength(2);
        const codes = signals.rows.flatMap((r) => r.details.violations.map((v) => v.code));
        expect(codes).toContain('MISSING_GUC_RLS_POLICY');
        expect(codes).toContain('PRIMARY_KEY_NOT_TENANT_FIRST');
        const policyHint = signals.rows
          .flatMap((r) => r.details.violations)
          .find((v) => v.code === 'MISSING_GUC_RLS_POLICY')?.hint;
        expect(policyHint).toContain('core.tenant_visible');

        // Rolled-back violations leave no schema objects or installations behind.
        const listed = await withReadOnlyTenantGucTransaction(
          apiPool,
          { scope: 'tenant', tenantId: tenant, principalId: provisioner },
          (client) => listTenantModules(client, { tenantId: tenant }),
        );
        expect(listed.modules.map((m) => m.moduleKey)).toEqual(['acme.notes']);
        expect(listed.modules[0]).toMatchObject({
          version: '1.2.0',
          revision: 3,
          maxSchema: 'open',
        });

        // <moduleKey>.* capability auto-granted exactly once to the provisioner.
        const grants = await withReadOnlyTenantGucTransaction(
          apiPool,
          { scope: 'tenant', tenantId: tenant, principalId: provisioner },
          (client) =>
            client.query<{ principal_id: string }>(
              `SELECT principal_id FROM core.capability_grants
                WHERE tenant_id = $1 AND capability = 'acme.notes.*' AND revoked_at IS NULL`,
              [tenant],
            ),
        );
        expect(grants.rows.map((r) => r.principal_id)).toEqual([provisioner]);
      } finally {
        await apiPool.end();
      }
    } finally {
      await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
    }
  }, 240_000);
});
