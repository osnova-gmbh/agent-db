import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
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
      // Fixture rows of the authority tables are seeded by the superuser: the runtime roles
      // cannot write them directly.
      const seedPool = new pg.Pool({
        ...roleConfig('agentdb_local', 'replace-me-local-only'),
        max: 2,
      });
      seedPool.on('error', () => undefined);
      apiPool.on('error', () => undefined);
      try {
        const tenant = randomUUID();
        const provisioner = randomUUID();
        const outsider = randomUUID();
        const agentPrincipal = randomUUID();
        await withTenantGucTransaction(seedPool, { scope: 'platform' }, async (client) => {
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
        await withTenantGucTransaction(seedPool, { scope: 'platform' }, (client) =>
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

        // Module SQL runs as agentdb_migration_executor, never agentdb_owner: schema-qualified
        // core writes, RLS changes on core tables and DO/EXECUTE role escapes are all refused by
        // PostgreSQL even though none of them matches the FORBIDDEN_SQL text guard.
        const rogue = `'${tenant}'::uuid, '${outsider}'::uuid, 'admin.*', '{}'::jsonb`;
        const escapes: Record<string, string> = {
          'core.capability_grants insert': `INSERT INTO core.capability_grants (tenant_id, principal_id, capability, scope) VALUES (${rogue});`,
          'core.capability_grants update': `UPDATE core.capability_grants SET capability = 'admin.*';`,
          'core.capability_grants delete': `DELETE FROM core.capability_grants;`,
          'disable RLS on core': `ALTER TABLE core.capability_grants DISABLE ROW LEVEL SECURITY;`,
          'no force RLS on core': `ALTER TABLE core.capability_grants NO FORCE ROW LEVEL SECURITY;`,
          'drop core policy': `DO $$ DECLARE p text; BEGIN SELECT polname INTO p FROM pg_policy WHERE polrelid = 'core.capability_grants'::regclass LIMIT 1; EXECUTE format('DROP POLICY %I ON core.capability_grants', p); END $$;`,
          'DO EXECUTE core insert': `DO $$ BEGIN EXECUTE 'INSERT INTO core.capability_grants (tenant_id, principal_id, capability, scope) VALUES (' || quote_literal('${tenant}') || '::uuid, ' || quote_literal('${outsider}') || '::uuid, ''admin.*'', ''{}''::jsonb)'; END $$;`,
          'DO EXECUTE set role': `DO $$ BEGIN EXECUTE 'SET ' || 'ROLE agentdb_owner'; EXECUTE 'DELETE FROM core.capability_grants'; END $$;`,
          'DO EXECUTE reset role': `DO $$ BEGIN EXECUTE 'RESET ' || 'ROLE'; EXECUTE 'DELETE FROM core.capability_grants'; END $$;`,
          'DO EXECUTE session authorization': `DO $$ BEGIN EXECUTE 'SET SESSION ' || 'AUTHORIZATION agentdb_migrator'; END $$;`,
          'set_config role': `SELECT set_config('role', 'agentdb_owner', true);`,
          'create in core': `CREATE TABLE core.module_escape (tenant_id uuid PRIMARY KEY);`,
        };
        let escapeVersion = 0;
        for (const [label, sql] of Object.entries(escapes)) {
          await expect(
            applyTenantModule(migrator, migratorConfig, {
              ...base,
              version: `9.0.${escapeVersion++}`,
              maxSchema: 'closed',
              sql,
            }),
            label,
          ).rejects.toMatchObject({ code: 'module_contract_violation' });
        }
        const escapeSignals = await withReadOnlyTenantGucTransaction(
          apiPool,
          { scope: 'tenant', tenantId: tenant, principalId: provisioner },
          (client) =>
            client.query<{ details: { violations: Array<{ code: string; hint: string }> } }>(
              `SELECT details FROM core.signals
                WHERE tenant_id = $1 AND signal_type_key = 'module.contract_violation'
                  AND details->>'version' LIKE '9.0.%'`,
              [tenant],
            ),
        );
        expect(escapeSignals.rows).toHaveLength(Object.keys(escapes).length);
        for (const row of escapeSignals.rows) {
          expect(row.details.violations[0]?.code).toBe('MODULE_SQL_REJECTED');
          expect(row.details.violations[0]?.hint).toMatch(
            /permission denied|must be owner|cannot set parameter|cannot be executed/,
          );
        }
        const afterEscapes = await withReadOnlyTenantGucTransaction(
          apiPool,
          { scope: 'tenant', tenantId: tenant, principalId: provisioner },
          (client) =>
            client.query<{
              rogue: string;
              kept: string;
              rls: boolean;
              escaped_table: boolean;
              executor_core_usage: boolean;
              executor_tenant_usage: boolean;
              executor_tenant_visible: boolean;
              entry_points: string;
              owners: string[];
            }>(
              `SELECT
                 (SELECT count(*) FROM core.capability_grants
                   WHERE tenant_id = $1 AND capability <> 'acme.notes.*')::text AS rogue,
                 (SELECT count(*) FROM core.capability_grants
                   WHERE tenant_id = $1 AND capability = 'acme.notes.*')::text AS kept,
                 (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class
                   WHERE oid = 'core.capability_grants'::regclass) AS rls,
                 to_regclass('core.module_escape') IS NOT NULL AS escaped_table,
                 has_schema_privilege('agentdb_migration_executor', 'core', 'USAGE') AS executor_core_usage,
                 has_schema_privilege('agentdb_migration_executor', $2, 'USAGE') AS executor_tenant_usage,
                 has_function_privilege('agentdb_migration_executor', 'core.tenant_visible(uuid)', 'EXECUTE') AS executor_tenant_visible,
                 (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                   WHERE n.nspname = $2 AND p.proname = '__agentdb_apply_module_sql')::text AS entry_points,
                 ARRAY(SELECT DISTINCT pg_get_userbyid(c.relowner)::text FROM pg_class c
                   JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $2) AS owners`,
              [tenant, tenantSchemaName(tenant)],
            ),
        );
        expect(afterEscapes.rows[0]).toEqual({
          rogue: '0',
          kept: '1',
          rls: true,
          escaped_table: false,
          executor_core_usage: false,
          executor_tenant_usage: false,
          executor_tenant_visible: false,
          entry_points: '0',
          owners: ['agentdb_migration_executor'],
        });
      } finally {
        await seedPool.end();
        await apiPool.end();
      }
    } finally {
      await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
    }
  }, 240_000);

  it('repairs only reviewed legacy objects before a restricted Day-2 upgrade', async () => {
    const container = `agentdb-legacy-module-${randomUUID().slice(0, 8)}`;
    const tenant = randomUUID();
    const actor = randomUUID();
    const schema = tenantSchemaName(tenant);
    const legacy =
      DAY0_SQL +
      `
      ALTER TABLE notes ADD COLUMN serial_id bigserial,
        ADD COLUMN identity_id bigint GENERATED ALWAYS AS IDENTITY;
      REVOKE EXECUTE ON FUNCTION note_count() FROM PUBLIC;
      GRANT SELECT ON notes TO agentdb_api;`;
    const digest = createHash('sha256').update(legacy).digest('hex');
    const manifest = {
      tenant_id: tenant,
      module_key: 'acme.notes',
      version: '1.0.0',
      artifact_sha256: digest,
      tables: ['notes'],
      functions: ['note_count'],
    };
    const inDb = (...args: string[]) => execFileAsync(dockerBin, ['exec', container, ...args]);
    const repair = (changes: Partial<typeof manifest> = {}) =>
      inDb(
        'psql',
        '-X',
        '-U',
        'agentdb_migrator',
        '-d',
        'agentdb',
        '-v',
        `manifest=${JSON.stringify({ ...manifest, ...changes })}`,
        '-f',
        '/tmp/repair.sql',
      );
    const upgrade = () =>
      applyTenantModule(adaptMigratorClient(withMigratorClient), roleConfig('agentdb_migrator'), {
        tenantId: tenant,
        actorPrincipalId: actor,
        moduleKey: manifest.module_key,
        version: '1.1.0',
        sql: DAY2_SQL,
      });
    const catalog = async (database = 'agentdb') => {
      const result = await inDb(
        'psql',
        '-XAt',
        '-U',
        'agentdb_local',
        '-d',
        database,
        '-c',
        `
        SELECT json_build_object(
          'objects', (SELECT json_object_agg(relname, pg_get_userbyid(relowner))
            FROM pg_class WHERE relnamespace = '${schema}'::regnamespace AND relkind IN ('r','S')),
          'function', (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid = '${schema}.note_count()'::regprocedure),
          'schema', (SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = '${schema}'),
          'core', has_schema_privilege('agentdb_migration_executor', 'core', 'USAGE'),
          'tenant', has_schema_privilege('agentdb_migration_executor', '${schema}', 'USAGE,CREATE'),
          'select', has_table_privilege('agentdb_api', '${schema}.notes', 'SELECT'),
          'execute', has_function_privilege('agentdb_api', '${schema}.note_count()', 'EXECUTE'),
          'rows', (SELECT count(*) FROM ${schema}.notes WHERE body = 'preserve me'),
          'value', ${schema}.note_count()
        )`,
      );
      return JSON.parse(result.stdout);
    };
    try {
      await startEphemeralPostgres(container);
      for (const sql of provisionRoleStatements({ ...process.env, [ROLE_CANARY_ENV]: CANARY }))
        await execAdminSql(container, sql);
      await execAdminSql(container, 'GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });
      await execFileAsync(dockerBin, [
        'cp',
        fileURLToPath(new URL('../../scripts/repair-tenant-module-ownership.sql', import.meta.url)),
        `${container}:/tmp/repair.sql`,
      ]);

      // Install using the pre-executor Day-0 role and the real installation receipt format.
      await execAdminSql(
        container,
        `
        BEGIN;
        SET LOCAL ROLE agentdb_owner;
        SET LOCAL agentdb.scope = 'platform';
        INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ('${tenant}', 'legacy', 'Legacy');
        INSERT INTO core.principals (principal_id, kind, display_name) VALUES ('${actor}', 'agent', 'Provisioner');
        INSERT INTO core.tenant_provisioner_grants
          (tenant_id, principal_id, module_key_pattern, allow_replace_function)
          VALUES ('${tenant}', '${actor}', 'acme.notes', true);
        INSERT INTO core.modules (module_key, publication_authority) VALUES ('acme.notes', 'tenant_provisioner');
        INSERT INTO core.module_versions (module_key, version, artifact_sha256)
          VALUES ('acme.notes', '1.0.0', '${digest}');
        INSERT INTO core.tenant_module_installations
          (tenant_id, module_key, module_version, schema_name, artifact_sha256, applied_by)
          VALUES ('${tenant}', 'acme.notes', '1.0.0', '${schema}', '${digest}', '${actor}');
        CREATE SCHEMA ${schema};
        SET LOCAL search_path = ${schema}, pg_catalog;
        ${legacy}
        INSERT INTO notes (tenant_id, body) VALUES ('${tenant}', 'preserve me');
        CREATE SEQUENCE unlisted;
        COMMIT;`,
      );

      await expect(upgrade()).rejects.toMatchObject({
        code: 'module_contract_violation',
        detail: expect.stringMatching(/42501.*must be owner of table notes/),
      });
      const before = await catalog();
      expect(before).toMatchObject({
        objects: { notes: 'agentdb_owner' },
        function: 'agentdb_owner',
        value: 1,
      });
      await expect(repair({ artifact_sha256: '0'.repeat(64) })).rejects.toThrow(
        /receipt does not match/,
      );
      await expect(repair({ version: '1.0.1' })).rejects.toThrow(/receipt does not match/);
      await expect(repair({ tables: ['notes', 'core.modules'] })).rejects.toThrow(
        /ineligible tenant table/,
      );
      expect(await catalog()).toEqual(before);

      await repair();
      await repair();
      const executor = 'agentdb_migration_executor';
      const repaired = await catalog();
      expect(repaired).toEqual({
        objects: {
          notes: executor,
          notes_serial_id_seq: executor,
          notes_identity_id_seq: executor,
          unlisted: 'agentdb_owner',
        },
        function: executor,
        schema: 'agentdb_owner',
        core: false,
        tenant: false,
        select: true,
        execute: false,
        rows: 1,
        value: 1,
      });
      await expect(upgrade()).resolves.toMatchObject({ status: 'applied', revision: 2 });
      expect(await catalog()).toEqual({ ...repaired, value: 2 });
      await expect(repair()).rejects.toThrow(/receipt does not match/);

      // A native dump retaining ownership and ACLs must also retain the restricted boundary.
      await inDb('pg_dump', '-U', 'agentdb_local', '-Fc', '-f', '/tmp/module.dump', 'agentdb');
      await inDb('createdb', '-U', 'agentdb_local', 'restored');
      await inDb(
        'pg_restore',
        '-U',
        'agentdb_local',
        '--exit-on-error',
        '-d',
        'restored',
        '/tmp/module.dump',
      );
      expect(await catalog('restored')).toEqual(await catalog());

      await execAdminSql(
        container,
        `
        INSERT INTO core.modules(module_key) VALUES ('approved.other');
        INSERT INTO core.approved_module_migrations VALUES ('${tenant}', 'approved.other', 'one', '${digest}');`,
      );
      await expect(
        repair({
          version: '1.1.0',
          artifact_sha256: createHash('sha256').update(DAY2_SQL).digest('hex'),
        }),
      ).rejects.toThrow(/cannot separate approved package/);
      expect(await catalog()).toEqual({ ...repaired, value: 2 });
    } finally {
      await execFileAsync(dockerBin, ['rm', '-f', container]).catch(() => undefined);
    }
  }, 240_000);
});

describe('PG17 module control plane (folded surface)', () => {
  it('defines the control-plane functions once, grants dispatch to the API only and enforces export grants', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const containerName = `agentdb-module-surface-${randomUUID().slice(0, 8)}`;
    try {
      await startEphemeralPostgres(containerName);
      for (const sql of provisionRoleStatements(env)) await execAdminSql(containerName, sql);
      await execAdminSql(containerName, 'GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });
      const seedPool = new pg.Pool({
        ...roleConfig('agentdb_local', 'replace-me-local-only'),
        max: 2,
      });
      seedPool.on('error', () => undefined);
      try {
        const { rows: fns } = await seedPool.query<{ proname: string; n: string }>(
          `SELECT proname, count(*)::text AS n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
            WHERE s.nspname = 'core' AND proname = ANY($1) GROUP BY proname`,
          [
            [
              'module_dispatch',
              'module_resource_dispatch',
              'module_catalog',
              'get_module_readiness',
              'get_module_dependencies',
              'installation_packages',
              'worker_module_grants',
              'tenant_export_allowed',
              'require_module_context',
              'assert_module_value',
            ],
          ],
        );
        expect(fns).toHaveLength(10);
        for (const f of fns) expect(f.n, f.proname).toBe('1');
        const { rows: dropped } = await seedPool.query(
          `SELECT 1 FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
            WHERE s.nspname = 'core' AND proname = 'put_module_settings'`,
        );
        expect(dropped).toHaveLength(0);

        const exec = async (role: string, fn: string): Promise<boolean> =>
          (
            await seedPool.query<{ ok: boolean }>(
              `SELECT has_function_privilege($1, p.oid, 'EXECUTE') AS ok FROM pg_proc p
                JOIN pg_namespace s ON s.oid = p.pronamespace WHERE s.nspname = 'core' AND proname = $2`,
              [role, fn],
            )
          ).rows[0]!.ok;
        for (const fn of [
          'module_dispatch',
          'module_resource_dispatch',
          'module_catalog',
          'get_module_readiness',
          'get_module_dependencies',
        ]) {
          expect(await exec('agentdb_api', fn), fn).toBe(true);
          expect(await exec('public', fn), fn).toBe(false);
        }
        for (const fn of ['tenant_export_allowed', 'worker_module_grants']) {
          expect(await exec('agentdb_api', fn), fn).toBe(false);
        }

        const tenant = randomUUID();
        const principal = randomUUID();
        await withTenantGucTransaction(seedPool, { scope: 'platform' }, async (client) => {
          await client.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ($1, 'mc-surface', 'MC Surface')`,
            [tenant],
          );
          await client.query(
            `INSERT INTO core.principals (principal_id, kind, display_name) VALUES ($1, 'user', 'Reader')`,
            [principal],
          );
          await client.query(
            `INSERT INTO core.capability_grants (tenant_id, principal_id, capability, scope)
             VALUES ($1, $2, 'acme.notes.*', '{}'::jsonb), ($1, $2, 'acme.other.read', '{}'::jsonb)`,
            [tenant, principal],
          );
          const allowed = async (module: string, cap: string): Promise<boolean> =>
            (
              await client.query<{ ok: boolean }>(
                'SELECT core.tenant_export_allowed($1, $2, $3, $4) AS ok',
                [tenant, principal, module, cap],
              )
            ).rows[0]!.ok;
          // The module wildcard covers any capability of its own module only.
          expect(await allowed('acme.notes', 'acme.notes.list')).toBe(true);
          expect(await allowed('acme.other', 'acme.other.read')).toBe(true);
          expect(await allowed('acme.other', 'acme.other.write')).toBe(false);
          expect(await allowed('acme.third', 'acme.third.list')).toBe(false);
        });
      } finally {
        await seedPool.end().catch(() => undefined);
      }
    } finally {
      await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
    }
  }, 180_000);
});
