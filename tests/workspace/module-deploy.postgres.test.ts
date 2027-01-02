import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../packages/db-core/src/migration/index.ts';
import {
  loadModuleBundle,
  manifestDigest,
  parseModuleManifest,
} from '../../packages/module-kit/src/index.ts';
import { moduleSession, transaction } from '../../packages/deployment/src/modules/session.ts';

/**
 * scripts/module-deploy.mjs, the deployment entry point, on a migrated PG17. The timestamp
 * baseline publishes module platform contract 2 and keeps no legacy module registry
 * (tenant_modules, module_installation_runs, module_migrations, policy_versions,
 * policy_bindings, tenant_domain_schemas, application_bindings) and no tenant audit event
 * stream. Approved format-2 artifacts plan, apply, repeat and inspect end to end; the
 * legacy format-1 install and initializeApplication paths, whose audit events were the only
 * callers of core.append_event and core.tenant_audit_stream_id, refuse without changing
 * anything.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const script = join(repoRoot, 'scripts', 'module-deploy.mjs');
const CANARY = 'CANARY_module_deploy_pg17_do_not_print';
const external = process.env['AGENTDB_TEST_EXTERNAL_PG_PORT'];
const testPort = external ?? process.env['AGENTDB_MODULE_DEPLOY_TEST_PORT'] ?? '55481';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';
const SUPERUSER = { user: 'agentdb_local', password: 'replace-me-local-only' };
const OPERATOR = '11111111-1111-1111-1111-111111111111';
const containerName = `agentdb-module-deploy-${randomUUID().slice(0, 8)}`;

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

async function startEphemeralPostgres(): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  const args = ['run', '-d', '--rm', '--name', containerName, '--cpus', '1', '--memory', '1g'];
  args.push('-p', `127.0.0.1:${testPort}:5432`);
  for (const value of [
    `POSTGRES_USER=${SUPERUSER.user}`,
    `POSTGRES_PASSWORD=${SUPERUSER.password}`,
    'POSTGRES_DB=agentdb',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    'LANG=C.UTF-8',
    'LC_ALL=C.UTF-8',
  ])
    args.push('-e', value);
  const extraLabel = process.env['AGENTDB_DOCKER_LABEL'];
  if (extraLabel) args.push('--label', extraLabel);
  args.push(pgImage, 'postgres', '-c', 'statement_timeout=30s', '-c', 'max_connections=50');
  await execFileAsync(dockerBin, args);
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const probe = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
    const ok = await probe.connect().then(
      () => probe.end().then(() => true),
      () =>
        probe.end().then(
          () => false,
          () => false,
        ),
    );
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL 17 container ${containerName} did not become ready in time`);
}

/** Runs the deployment script as an operator would: credentials and approvals in env. */
async function deploy(
  operation: string,
  input: unknown,
  approvals: unknown[] = [],
  principalId: string | null = OPERATOR,
): Promise<{ code: number; result: Record<string, unknown> }> {
  const env: NodeJS.ProcessEnv = {
    PATH: process.env['PATH'],
    AGENTDB_DEPLOYMENT_MODE: 'test',
    AGENTDB_DEPLOYMENT_DATABASE_URL: `postgres://agentdb_migrator:${CANARY}@127.0.0.1:${testPort}/agentdb`,
    AGENTDB_DEPLOYMENT_APPROVED_ARTIFACTS: JSON.stringify(approvals),
    ...(principalId ? { AGENTDB_DEPLOYMENT_PRINCIPAL_ID: principalId } : {}),
  };
  const child = spawn(process.execPath, [script, '--operation', operation], { cwd: repoRoot, env });
  let stdout = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString('utf8')));
  child.stdin.end(JSON.stringify(input));
  const code = await new Promise<number>((resolve) => child.on('close', (c) => resolve(c ?? -1)));
  return { code, result: JSON.parse(stdout.trim()) as Record<string, unknown> };
}

/**
 * Writes a well-formed format-1 artifact: a platform schema range instead of a platform
 * contract, and one hashed migration that must never run.
 */
async function writeFormatOneBundle(): Promise<string> {
  const bundlePath = await mkdtemp(join(tmpdir(), 'agentdb-format-1-module-'));
  const sql = 'CREATE TABLE format_one_marker (marker_id integer PRIMARY KEY);\n';
  await mkdir(join(bundlePath, 'migrations'));
  await writeFile(join(bundlePath, 'migrations', '000001__format_one.sql'), sql);
  const manifest = {
    formatVersion: 1,
    moduleKey: 'example.format-one',
    version: '1.0.0',
    platform: { minSchema: 202, maxSchema: 999999 },
    upgradeFrom: [],
    retention: 'preserve',
    migrations: [
      {
        id: '000001__format_one',
        path: 'migrations/000001__format_one.sql',
        sha256: createHash('sha256').update(sql).digest('hex'),
      },
    ],
    files: [],
    exports: [],
    resources: [],
    policies: [],
    evidence: [],
  };
  await writeFile(join(bundlePath, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return bundlePath;
}

const migrator = roleConfig('agentdb_migrator');
let observer: pg.Client;
let tenantId = '';

beforeAll(async () => {
  if (!external) await startEphemeralPostgres();
  const admin = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
  await admin.connect();
  try {
    for (const sql of provisionRoleStatements({ ...process.env, [ROLE_CANARY_ENV]: CANARY }))
      await admin.query(sql);
    await admin.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
  } finally {
    await admin.end();
  }
  await runCoreMigrations(repoRoot, migrator, { mode: 'up' });
  observer = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
  await observer.connect();
  const bootstrap = new pg.Client(migrator);
  await bootstrap.connect();
  try {
    await bootstrap.query("SELECT core.bootstrap_operator('https://idp.example','deployer')");
  } finally {
    await bootstrap.end();
  }
  // The tenant is provisioned with the deployment session's own tenant commands.
  tenantId = randomUUID();
  const hash = createHash('sha256').update('module-deploy').digest();
  await moduleSession(migrator, (client) =>
    transaction(client, OPERATOR, async () => {
      await client.query('SELECT core.cmd_create_tenant($1,$2,$3,$4,$5,$6)', [
        tenantId,
        randomUUID(),
        'module-deploy',
        'Module deploy',
        'module-deploy:create',
        hash,
      ]);
      await client.query(
        "SELECT core.cmd_transition_tenant($1,1,'active','tenant.activated',$2,$3)",
        [tenantId, 'module-deploy:activate', hash],
      );
    }),
  );
}, 180_000);

afterAll(async () => {
  await observer?.end();
  if (!external) await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
});

describe('module deployment script on the timestamp baseline', () => {
  it('protects packaged event history on fresh install and upgrade without blocking permitted writes', async () => {
    const fresh = await createPurgeTenant('event-history-fresh');
    const upgraded = await createPurgeTenant('event-history-upgrade');
    const initial = `
      CREATE TABLE {{tenantSchema}}.protected_events (
        tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
        event_id integer NOT NULL, PRIMARY KEY (tenant_id, event_id)
      );
      ALTER TABLE {{tenantSchema}}.protected_events OWNER TO agentdb_owner;
      ALTER TABLE {{tenantSchema}}.protected_events ENABLE ROW LEVEL SECURITY;
      ALTER TABLE {{tenantSchema}}.protected_events FORCE ROW LEVEL SECURITY;
      CREATE POLICY event_tenant ON {{tenantSchema}}.protected_events TO agentdb_owner
        USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));
      CREATE TRIGGER events_immutable BEFORE UPDATE OR DELETE ON {{tenantSchema}}.protected_events
        FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
      CREATE TABLE {{tenantSchema}}.mutable_records (
        tenant_id uuid PRIMARY KEY REFERENCES core.tenants(tenant_id), value integer NOT NULL
      );
      ALTER TABLE {{tenantSchema}}.mutable_records OWNER TO agentdb_owner;
      ALTER TABLE {{tenantSchema}}.mutable_records ENABLE ROW LEVEL SECURITY;
      ALTER TABLE {{tenantSchema}}.mutable_records FORCE ROW LEVEL SECURITY;
      CREATE POLICY mutable_tenant ON {{tenantSchema}}.mutable_records TO agentdb_owner
        USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));
    `;
    const protection = `CREATE TRIGGER events_no_truncate BEFORE TRUNCATE
      ON {{tenantSchema}}.protected_events FOR EACH STATEMENT
      EXECUTE FUNCTION core.reject_immutable_mutation();`;
    const bundlePath = await mkdtemp(join(tmpdir(), 'module-event-protection-'));
    async function apply(tenant: string, version: string, texts: string[]) {
      const migrations = texts.map((sql, i) => ({
        id: `00000${i + 1}__events`,
        path: `migrations/00000${i + 1}__events.sql`,
        sha256: createHash('sha256').update(sql).digest('hex'),
      }));
      const manifest = parseModuleManifest({
        formatVersion: 2,
        moduleKey: 'example.event-history',
        version,
        platform: { contract: { major: 2, minor: 1 } },
        upgradeFrom: version === '1.0.0' ? [] : version === '1.1.0' ? ['1.0.0'] : ['1.1.0'],
        retention: 'preserve',
        migrations,
        files: [],
        exports: [],
        resources: [],
        policies: [],
        evidence: [],
      });
      await mkdir(join(bundlePath, 'migrations'), { recursive: true });
      for (const [i, migration] of migrations.entries())
        await writeFile(join(bundlePath, migration.path), texts[i]!);
      await writeFile(join(bundlePath, 'manifest.json'), JSON.stringify(manifest));
      const digest = manifestDigest(manifest);
      // Validate the actual on-disk bytes and approval, then use the packaged CLI.
      expect((await loadModuleBundle(bundlePath, digest)).artifactSha256).toBe(digest);
      const outcome = await deploy(
        'apply',
        { tenantId: tenant, bundlePath, approvedArtifactSha256: digest },
        [{ moduleKey: manifest.moduleKey, artifactSha256: digest }],
      );
      return outcome;
    }
    async function asRole(role: string, tenant: string, sql: string) {
      const client = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
      await client.connect();
      try {
        await client.query(`SET ROLE ${role}`);
        expect((await client.query('SELECT current_user AS role')).rows).toEqual([{ role }]);
        await client.query(
          "SELECT set_config('agentdb.scope','tenant',false), set_config('agentdb.tenant_id',$1,false)",
          [tenant],
        );
        return await client.query(sql);
      } finally {
        await client.end();
      }
    }
    const events = (tenant: string) => `"${schema(tenant)}".protected_events`;
    try {
      const installed = await apply(upgraded, '1.0.0', [initial]);
      expect(installed.code, JSON.stringify(installed)).toBe(0);
      await asRole(
        'agentdb_owner',
        upgraded,
        `INSERT INTO ${events(upgraded)} VALUES ('${upgraded}',1)`,
      );
      expect(await apply(upgraded, '1.1.0', [initial, protection])).toMatchObject({ code: 0 });
      expect(await apply(fresh, '1.1.0', [initial, protection])).toMatchObject({ code: 0 });
      for (const tenant of [fresh, upgraded]) {
        expect(await apply(tenant, '1.1.0', [initial, protection])).toMatchObject({ code: 0 });
        await asRole(
          'agentdb_owner',
          tenant,
          `INSERT INTO ${events(tenant)} VALUES ('${tenant}',2)`,
        );
        for (const sql of [
          `TRUNCATE ${events(tenant)}`,
          `TRUNCATE ${events(tenant)} RESTART IDENTITY CASCADE`,
          `UPDATE ${events(tenant)} SET event_id=3`,
          `DELETE FROM ${events(tenant)}`,
        ])
          await expect(asRole('agentdb_owner', tenant, sql)).rejects.toMatchObject({
            code: '55000',
          });
        for (const worker of ['agentdb_api', 'agentdb_coordinator'])
          await expect(asRole(worker, tenant, `TRUNCATE ${events(tenant)}`)).rejects.toMatchObject({
            code: '42501',
          });
        // Both wrong-tenant reads and writes stay fenced under the non-superuser owner.
        expect(
          (
            await asRole(
              'agentdb_owner',
              tenant === fresh ? upgraded : fresh,
              `SELECT * FROM ${events(tenant)}`,
            )
          ).rows,
        ).toEqual([]);
        await expect(
          asRole(
            'agentdb_owner',
            tenant,
            `INSERT INTO ${events(tenant)} VALUES ('${tenant === fresh ? upgraded : fresh}',9)`,
          ),
        ).rejects.toMatchObject({ code: '42501' });
        const mutable = `"${schema(tenant)}".mutable_records`;
        await asRole(
          'agentdb_owner',
          tenant,
          `INSERT INTO ${mutable} VALUES ('${tenant}',1); UPDATE ${mutable} SET value=2; DELETE FROM ${mutable};`,
        );
        expect(
          (await observer.query(`SELECT event_id FROM ${events(tenant)} ORDER BY event_id`)).rows,
        ).toEqual(tenant === upgraded ? [{ event_id: 1 }, { event_id: 2 }] : [{ event_id: 2 }]);
        expect(
          (
            await observer.query(
              'SELECT migration_id FROM core.approved_module_migrations WHERE tenant_id=$1 AND module_key=$2 ORDER BY migration_id',
              [tenant, 'example.event-history'],
            )
          ).rows,
        ).toEqual([{ migration_id: '000001__events' }, { migration_id: '000002__events' }]);
      }
      // No new arbitrary function/schema/argument escape is accepted by the real CLI.
      for (const invalid of [
        protection.replace('{{tenantSchema}}', 'core'),
        protection.replace('{{tenantSchema}}', 'public'),
        protection.replace('{{tenantSchema}}', schema(upgraded)),
        protection.replace('core.reject_immutable_mutation', '{{tenantSchema}}.custom'),
        protection.replace('()', "('argument')"),
        protection + 'TRUNCATE {{tenantSchema}}.protected_events;',
      ])
        expect(await apply(fresh, '1.2.0', [initial, protection, invalid])).toMatchObject({
          code: 1,
        });
      expect((await observer.query(`SELECT event_id FROM ${events(fresh)}`)).rows).toEqual([
        { event_id: 2 },
      ]);
      await expect(
        asRole(SUPERUSER.user, upgraded, `TRUNCATE ${events(upgraded)}`),
      ).rejects.toMatchObject({ code: '55000' });
      // Even a superuser fires enabled triggers by default, but can bypass them.
      // Roll this demonstration back so the upgraded history stays intact.
      await asRole(
        SUPERUSER.user,
        upgraded,
        `BEGIN; SET LOCAL session_replication_role=replica; TRUNCATE ${events(upgraded)}; ROLLBACK;`,
      );
      expect(
        (await observer.query(`SELECT event_id FROM ${events(upgraded)} ORDER BY event_id`)).rows,
      ).toEqual([{ event_id: 1 }, { event_id: 2 }]);
      // The guard is not a security boundary against an owner who deliberately disables it.
      await asRole(
        'agentdb_owner',
        fresh,
        `ALTER TABLE ${events(fresh)} DISABLE TRIGGER events_no_truncate; TRUNCATE ${events(fresh)}; ALTER TABLE ${events(fresh)} ENABLE TRIGGER events_no_truncate;`,
      );
      expect((await observer.query(`SELECT * FROM ${events(fresh)}`)).rows).toEqual([]);
      // Preserve supported offboarding with the immutable row and statement guards installed.
      for (const tenant of [fresh, upgraded]) {
        await observer.query("UPDATE core.tenants SET lifecycle='suspended' WHERE tenant_id=$1", [
          tenant,
        ]);
        expect(await purge(tenant)).toMatchObject({ lifecycle: 'deleted', complete: true });
        expect(
          (await observer.query('SELECT to_regnamespace($1) AS ns', [schema(tenant)])).rows,
        ).toEqual([{ ns: null }]);
      }
    } finally {
      await rm(bundlePath, { recursive: true, force: true });
    }
  }, 120_000);

  it('plans, applies, repeats and inspects an approved format-2 module', async () => {
    const bundlePath = fileURLToPath(new URL('./fixtures/reference-module-v2/', import.meta.url));
    const manifest = JSON.parse(readFileSync(join(bundlePath, 'manifest.json'), 'utf8'));
    const digest = manifestDigest(manifest);
    const input = { tenantId, bundlePath, approvedArtifactSha256: digest };
    const approvals = [{ moduleKey: manifest.moduleKey, artifactSha256: digest }];

    expect(await deploy('plan', input, approvals, null)).toMatchObject({
      code: 1,
      result: { error: { code: 'authentication_required' } },
    });
    expect(await deploy('apply', input, [])).toMatchObject({
      code: 1,
      result: { error: { code: 'permission_denied' } },
    });
    expect(await deploy('plan', input, approvals)).toMatchObject({
      code: 0,
      result: { tenantId, moduleKey: manifest.moduleKey, status: 'ready', baseRevision: 0 },
    });
    const applied = await deploy('apply', input, approvals);
    expect(applied).toMatchObject({
      code: 0,
      result: {
        tenantId,
        moduleKey: manifest.moduleKey,
        moduleVersion: manifest.version,
        artifactSha256: digest,
        status: 'installed',
        revision: 1,
        reused: false,
      },
    });
    expect(await deploy('apply', input, approvals)).toMatchObject({
      code: 0,
      result: { revision: 1, reused: true },
    });
    const inspected = await deploy('inspect', { tenantId, moduleKey: manifest.moduleKey });
    expect(inspected).toMatchObject({
      code: 0,
      result: {
        tenantId,
        modules: [{ moduleKey: manifest.moduleKey, artifactSha256: digest, status: 'installed' }],
      },
    });
    const attempts = inspected.result['attempts'] as Array<Record<string, unknown>>;
    expect(attempts.map((a) => a['attemptId'])).toContain(applied.result['attemptId']);
    // Another tenant's module state is not visible through the inspection.
    expect(
      await deploy('inspect', { tenantId: randomUUID(), moduleKey: manifest.moduleKey }),
    ).toMatchObject({ code: 0, result: { modules: [] } });
  });

  const schema = (id: string) => `tenant_t_${id.replaceAll('-', '')}`;

  async function insertModuleRow(id: string) {
    await observer.query(
      `INSERT INTO "${schema(id)}".reference_agent_requests
       (tenant_id,object_id,request_id,description) VALUES($1,gen_random_uuid(),'test','private')`,
      [id],
    );
  }

  async function createPurgeTenant(slug: string) {
    const doomed = randomUUID();
    await observer.query(
      `INSERT INTO core.tenants(tenant_id,slug,display_name,lifecycle)
       VALUES($1,$2,'Module purge','active')`,
      [doomed, slug],
    );
    return doomed;
  }

  async function prepareModulePurge(slug: string) {
    const doomed = await createPurgeTenant(slug);
    const bundlePath = fileURLToPath(new URL('./fixtures/reference-module-v2/', import.meta.url));
    const manifest = JSON.parse(readFileSync(join(bundlePath, 'manifest.json'), 'utf8'));
    const digest = manifestDigest(manifest);
    const approvals = [{ moduleKey: manifest.moduleKey, artifactSha256: digest }];
    for (const id of [doomed, tenantId]) {
      const input = { tenantId: id, bundlePath, approvedArtifactSha256: digest };
      expect(await deploy('apply', input, approvals)).toMatchObject({ code: 0 });
    }
    await insertModuleRow(doomed);
    await observer.query("UPDATE core.tenants SET lifecycle='suspended' WHERE tenant_id=$1", [
      doomed,
    ]);
    return doomed;
  }

  async function purge(doomed: string, limit = 10000) {
    const api = new pg.Client(roleConfig('agentdb_api'));
    await api.connect();
    try {
      return await transaction(api, OPERATOR, async () => {
        const result = await api.query('SELECT core.cmd_delete_tenant($1,$2) AS r', [
          doomed,
          limit,
        ]);
        return result.rows[0].r;
      });
    } finally {
      await api.end();
    }
  }

  it('drops only the deleted tenant’s installed module schema during a batched purge', async () => {
    const doomed = await prepareModulePurge('module-purge');
    await insertModuleRow(tenantId);
    expect(await purge(doomed, 1)).toMatchObject({ lifecycle: 'deleting', complete: false });
    // Simulate a leftover schema on upgrade. A failed drop must abort completion.
    await observer.query(`CREATE SCHEMA "${schema(doomed)}"`);
    await expect(purge(doomed)).rejects.toMatchObject({ code: '42501' });
    await observer.query(`ALTER SCHEMA "${schema(doomed)}" OWNER TO agentdb_owner`);
    expect(await purge(doomed)).toMatchObject({ lifecycle: 'deleted', complete: true });
    const removed = await observer.query('SELECT 1 FROM pg_namespace WHERE nspname=$1', [
      schema(doomed),
    ]);
    expect(removed.rows).toEqual([]);
    const kept = await observer.query(
      `SELECT tenant_id, description FROM "${schema(tenantId)}".reference_agent_requests`,
    );
    expect(kept.rows).toEqual([{ tenant_id: tenantId, description: 'private' }]);
  });

  it('rolls back a purge when another tenant has a view on the module table', async () => {
    const doomed = await prepareModulePurge('module-dependent');
    const view = `"${schema(tenantId)}".dependent_requests`;
    await observer.query(
      `CREATE VIEW ${view} AS SELECT description FROM "${schema(doomed)}".reference_agent_requests`,
    );
    const functions = async () =>
      (
        await observer.query(
          'SELECT oid FROM pg_proc WHERE pronamespace = to_regnamespace($1) ORDER BY oid',
          [schema(doomed)],
        )
      ).rows;
    const before = await functions();
    expect(before.length).toBeGreaterThan(0);
    await expect(purge(doomed)).rejects.toMatchObject({ code: '2BP01' });
    expect(await functions()).toEqual(before);
    expect((await observer.query(`SELECT * FROM ${view}`)).rows).toEqual([
      { description: 'private' },
    ]);
    const tenant = await observer.query('SELECT lifecycle FROM core.tenants WHERE tenant_id=$1', [
      doomed,
    ]);
    expect(tenant.rows).toEqual([{ lifecycle: 'suspended' }]);
    await observer.query(`DROP VIEW ${view}`);

    // Extended statistics can disappear automatically even with DROP TABLE RESTRICT.
    const stats = `"${schema(tenantId)}".dependent_stats`;
    await observer.query(
      `CREATE STATISTICS ${stats} ON tenant_id, object_id FROM "${schema(doomed)}".reference_agent_requests`,
    );
    await expect(purge(doomed)).rejects.toMatchObject({ code: '2BP01' });
    expect(await functions()).toEqual(before);
    await observer.query(`DROP STATISTICS ${stats}`);

    expect(await purge(doomed)).toMatchObject({ lifecycle: 'deleted', complete: true });
    const removed = await observer.query('SELECT 1 FROM pg_namespace WHERE nspname=$1', [
      schema(doomed),
    ]);
    expect(removed.rows).toEqual([]);
  });

  it('purges local triggers, enum types and partition trees without affecting another installation', async () => {
    const doomed = await createPurgeTenant('module-partitions');
    const sql = `
      CREATE TYPE {{tenantSchema}}.phase AS ENUM ('new', 'saved');
      ALTER TYPE {{tenantSchema}}.phase OWNER TO agentdb_owner;
      CREATE TABLE {{tenantSchema}}.items (
        tenant_id uuid PRIMARY KEY REFERENCES core.tenants(tenant_id),
        state {{tenantSchema}}.phase NOT NULL DEFAULT 'new'
      ) PARTITION BY LIST (tenant_id);
      CREATE TABLE {{tenantSchema}}.items_default PARTITION OF {{tenantSchema}}.items DEFAULT;
      CREATE FUNCTION {{tenantSchema}}.mark_saved() RETURNS trigger
        LANGUAGE plpgsql SET search_path = pg_catalog AS $$
        BEGIN NEW.state := 'saved'; RETURN NEW; END $$;
      ALTER FUNCTION {{tenantSchema}}.mark_saved() OWNER TO agentdb_owner;
      REVOKE ALL ON FUNCTION {{tenantSchema}}.mark_saved() FROM PUBLIC;
      CREATE TRIGGER mark_saved BEFORE INSERT ON {{tenantSchema}}.items
        FOR EACH ROW EXECUTE FUNCTION {{tenantSchema}}.mark_saved();
      ${['items', 'items_default']
        .map(
          (table) => `
        ALTER TABLE {{tenantSchema}}.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE {{tenantSchema}}.${table} FORCE ROW LEVEL SECURITY;
        ALTER TABLE {{tenantSchema}}.${table} OWNER TO agentdb_owner;
      `,
        )
        .join('')}
    `;
    async function apply(tenant: string, sql: string) {
      const id = '000001__partitioned_items';
      const path = `migrations/${id}.sql`;
      const manifest = parseModuleManifest({
        formatVersion: 2,
        moduleKey: 'example.partitioned-items',
        version: '1.0.0',
        platform: { contract: { major: 2, minor: 0 } },
        upgradeFrom: [],
        retention: 'preserve',
        migrations: [{ id, path, sha256: createHash('sha256').update(sql).digest('hex') }],
        files: [],
        exports: [],
        resources: [],
        policies: [],
        evidence: [],
      });
      const digest = manifestDigest(manifest);
      const bundlePath = await mkdtemp(join(tmpdir(), 'agentdb-partitions-'));
      try {
        await mkdir(join(bundlePath, 'migrations'));
        await writeFile(join(bundlePath, path), sql);
        await writeFile(join(bundlePath, 'manifest.json'), JSON.stringify(manifest));

        const input = { tenantId: tenant, bundlePath, approvedArtifactSha256: digest };
        const approvals = [{ moduleKey: manifest.moduleKey, artifactSha256: digest }];
        return await deploy('apply', input, approvals);
      } finally {
        await rm(bundlePath, { recursive: true, force: true });
      }
    }

    // Reject an unhandled schema object at installation, while rollback is possible.
    const unsupported =
      sql + '\nCREATE AGGREGATE {{tenantSchema}}.total(integer) (SFUNC=int4pl, STYPE=integer);';
    expect(await apply(doomed, unsupported)).toMatchObject({ code: 1 });
    expect(
      (await observer.query('SELECT to_regnamespace($1) AS ns', [schema(doomed)])).rows,
    ).toEqual([{ ns: null }]);

    for (const tenant of [doomed, tenantId]) {
      expect(await apply(tenant, sql)).toMatchObject({ code: 0 });
      const saved = await observer.query(
        `INSERT INTO "${schema(tenant)}".items (tenant_id) VALUES ($1) RETURNING state`,
        [tenant],
      );
      expect(saved.rows).toEqual([{ state: 'saved' }]);
    }
    await observer.query("UPDATE core.tenants SET lifecycle='suspended' WHERE tenant_id=$1", [
      doomed,
    ]);
    const external = `"${schema(tenantId)}".external_partition`;
    await observer.query(
      `CREATE TABLE ${external} PARTITION OF "${schema(doomed)}".items FOR VALUES IN ('${randomUUID()}')`,
    );
    await expect(purge(doomed)).rejects.toMatchObject({ code: '2BP01' });
    await observer.query(`DROP TABLE ${external}`);
    expect(await purge(doomed)).toMatchObject({ lifecycle: 'deleted', complete: true });
    const removed = await observer.query('SELECT 1 FROM pg_namespace WHERE nspname=$1', [
      schema(doomed),
    ]);
    expect(removed.rows).toEqual([]);
    const kept = await observer.query(
      `SELECT tenant_id, state FROM "${schema(tenantId)}".items_default`,
    );
    expect(kept.rows).toEqual([{ tenant_id: tenantId, state: 'saved' }]);
  });

  it('refuses a format-1 artifact before touching the removed legacy registry', async () => {
    const bundlePath = await writeFormatOneBundle();
    try {
      const manifest = JSON.parse(readFileSync(join(bundlePath, 'manifest.json'), 'utf8'));
      expect(manifest.formatVersion).toBe(1);
      const digest = manifestDigest(manifest);
      // The artifact itself is well formed: the refusal is the format-1 platform check.
      const bundle = await loadModuleBundle(bundlePath, digest);
      expect(bundle.manifest.formatVersion).toBe(1);
      expect(bundle.artifactSha256).toBe(digest);
      const input = { tenantId, bundlePath, approvedArtifactSha256: digest };
      const approvals = [{ moduleKey: manifest.moduleKey, artifactSha256: digest }];
      for (const operation of ['plan', 'apply'])
        expect(await deploy(operation, input, approvals)).toMatchObject({
          code: 1,
          result: { error: { code: 'validation_failed' } },
        });
      const installed = await observer.query(
        'SELECT count(*)::int AS n FROM core.tenant_module_installations WHERE tenant_id=$1 AND module_key=$2',
        [tenantId, manifest.moduleKey],
      );
      expect(installed.rows[0].n).toBe(0);
      const migrated = await observer.query(
        "SELECT count(*)::int AS n FROM pg_class WHERE relname='format_one_marker'",
      );
      expect(migrated.rows[0].n).toBe(0);
    } finally {
      await rm(bundlePath, { recursive: true, force: true });
    }
  });

  it('refuses initializeApplication without creating a tenant, member or schema', async () => {
    const operator = randomUUID();
    await observer.query(
      "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'user','Application operator')",
      [operator],
    );
    const before = await observer.query('SELECT count(*)::int AS n FROM core.tenants');
    for (const request of [
      { applicationKey: 'test.application', mode: 'create', operatorPrincipalId: operator },
      {
        applicationKey: 'test.application',
        mode: 'attach',
        tenantId,
        operatorPrincipalId: operator,
      },
    ])
      expect(await deploy('initializeApplication', request)).toMatchObject({
        code: 1,
        result: { error: { code: 'installation_failed' } },
      });
    expect((await observer.query('SELECT count(*)::int AS n FROM core.tenants')).rows).toEqual(
      before.rows,
    );
    expect(
      (
        await observer.query(
          'SELECT count(*)::int AS n FROM core.memberships WHERE principal_id=$1',
          [operator],
        )
      ).rows[0].n,
    ).toBe(0);
    expect(
      (
        await observer.query(
          "SELECT count(*)::int AS n FROM pg_namespace WHERE nspname LIKE 'tenant\\_t\\_%' AND nspname<>$1",
          [`tenant_t_${tenantId.replaceAll('-', '')}`],
        )
      ).rows[0].n,
    ).toBe(0);
  });
});
