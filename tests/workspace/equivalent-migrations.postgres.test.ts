import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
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
import {
  EQUIVALENT_MIGRATIONS,
  discoverCoreMigrations,
  runCoreMigrations,
  type DiscoveredMigration,
} from '../../packages/db-core/src/migration/index.ts';

/**
 * The runtime-role authority migration exists twice: 20261221000100 (released on main)
 * and 20261223001100 (staging). Three installations of one PG17 server, one database
 * each, must end with the same core privileges, functions and triggers:
 *   - fresh: the whole corpus at once;
 *   - main: main's corpus (through 20261220000500 plus 20261221000100), then upgraded;
 *   - staging: the corpus without 20261221000100 and 20261223002000, then upgraded.
 * Set AGENTDB_TEST_EXTERNAL_PG_PORT to reuse an already running (fresh) server.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_equivalent_migrations_do_not_print';
const external = process.env['AGENTDB_TEST_EXTERNAL_PG_PORT'];
const testPort = external ?? process.env['AGENTDB_EQUIVALENT_MIGRATIONS_TEST_PORT'] ?? '55487';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';
const SUPERUSER = { user: 'agentdb_local', password: 'replace-me-local-only' };
const containerName = `agentdb-equivalent-migrations-${randomUUID().slice(0, 8)}`;
const [RULE] = EQUIVALENT_MIGRATIONS;
const RELEASED = RULE!.released.identity;
const PREFERRED = RULE!.preferred.identity;
const RECONCILED = RULE!.reconciledBy.identity;
const MAIN_HEAD = '20261220000500';
const roots: string[] = [];

function config(database: string, user: string, password = CANARY): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(testPort),
    connectionTimeoutMillis: 5_000,
    user,
    password,
    database,
  };
}

async function withClient<T>(
  cfg: pg.ClientConfig,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const client = new pg.Client(cfg);
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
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
  args.push(pgImage, 'postgres', '-c', 'statement_timeout=60s', '-c', 'max_connections=50');
  await execFileAsync(dockerBin, args);
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const probe = new pg.Client(config('agentdb', SUPERUSER.user, SUPERUSER.password));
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

/** A migrations/core directory holding exactly the given migrations. */
async function corpus(migrations: DiscoveredMigration[]): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'agentdb-equivalent-'));
  roots.push(root);
  await mkdir(join(root, 'migrations', 'core'), { recursive: true });
  for (const migration of migrations)
    await copyFile(migration.path, join(root, 'migrations', 'core', migration.filename));
  return root;
}

async function createDatabase(name: string): Promise<void> {
  await withClient(config('agentdb', SUPERUSER.user, SUPERUSER.password), async (admin) => {
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.query(`CREATE DATABASE ${name} OWNER ${SUPERUSER.user}`);
  });
  await withClient(config(name, SUPERUSER.user, SUPERUSER.password), async (admin) => {
    await admin.query(`GRANT CREATE ON DATABASE ${name} TO agentdb_owner`);
  });
}

/** Privileges, functions and triggers of the core schema, as text. */
async function snapshot(database: string) {
  return withClient(config(database, SUPERUSER.user, SUPERUSER.password), async (client) => {
    const rows = async (sql: string) => (await client.query(sql)).rows;
    return {
      tables: await rows(`
        SELECT c.relname, c.relkind, coalesce(c.relacl::text, '') AS acl,
               pg_get_userbyid(c.relowner) AS owner
          FROM pg_class c WHERE c.relnamespace = 'core'::regnamespace
         ORDER BY c.relname`),
      columns: await rows(`
        SELECT c.relname, a.attname, a.attacl::text AS acl
          FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
         WHERE c.relnamespace = 'core'::regnamespace AND a.attacl IS NOT NULL
         ORDER BY c.relname, a.attname`),
      functions: await rows(`
        SELECT p.oid::regprocedure::text AS signature, md5(pg_get_functiondef(p.oid)) AS body,
               coalesce(p.proacl::text, '') AS acl, pg_get_userbyid(p.proowner) AS owner,
               p.prosecdef AS definer
          FROM pg_proc p WHERE p.pronamespace = 'core'::regnamespace AND p.prokind = 'f'
         ORDER BY 1`),
      triggers: await rows(`
        SELECT t.tgrelid::regclass::text AS relation, t.tgname, pg_get_triggerdef(t.oid) AS def
          FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
         WHERE c.relnamespace = 'core'::regnamespace AND NOT t.tgisinternal
         ORDER BY 1, 2`),
    };
  });
}

async function ledger(database: string): Promise<string[]> {
  return withClient(config(database, SUPERUSER.user, SUPERUSER.password), async (client) =>
    (
      await client.query<{ identity: string }>(
        "SELECT version || '__' || slug AS identity FROM core.schema_migrations ORDER BY version",
      )
    ).rows.map((row) => row.identity),
  );
}

/** One API transaction in a tenant request context; returns 'ok', the error or SQLSTATE. */
async function attemptAsApi(database: string, sql: string, params: unknown[]): Promise<string> {
  return withClient(config(database, SUPERUSER.user, SUPERUSER.password), async (admin) => {
    const [tenant, member] = [randomUUID(), randomUUID()];
    await admin.query("INSERT INTO core.tenants(tenant_id,slug,display_name) VALUES($1,$2,'T')", [
      tenant,
      `t-${tenant.slice(0, 8)}`,
    ]);
    await admin.query(
      "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'user','M')",
      [member],
    );
    await admin.query(
      "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'member')",
      [tenant, member],
    );
    return withClient(config(database, 'agentdb_api'), async (api) => {
      await api.query('BEGIN');
      try {
        await api.query(
          "SELECT core.begin_request('tenant',$1,$2,gen_random_uuid(),gen_random_uuid())",
          [tenant, member],
        );
        await api.query(
          sql,
          params.map((p) => (p === 'TENANT' ? tenant : p === 'MEMBER' ? member : p)),
        );
        return 'ok';
      } catch (error) {
        const e = error as { code?: string; message?: string };
        return e.code === 'P0001' ? String(e.message) : String(e.code);
      } finally {
        await api.query('ROLLBACK');
      }
    });
  });
}

describe('equivalent runtime-role authority migrations on PG17', () => {
  const all = discoverCoreMigrations(repoRoot);
  const identities = all.map((m) => m.identity);

  beforeAll(async () => {
    if (!external) await startEphemeralPostgres();
    await withClient(config('agentdb', SUPERUSER.user, SUPERUSER.password), async (admin) => {
      for (const sql of provisionRoleStatements({ ...process.env, [ROLE_CANARY_ENV]: CANARY }))
        await admin.query(sql);
    });
  }, 90_000);
  afterAll(async () => {
    for (const root of roots) await rm(root, { recursive: true, force: true });
    if (!external)
      await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  });

  it('pins the two equivalent files and the reconciliation present in the corpus', () => {
    for (const pin of [RULE!.released, RULE!.preferred, RULE!.reconciledBy]) {
      expect(all.find((m) => m.identity === pin.identity)?.sha256).toBe(pin.sha256);
    }
  });

  it('upgrades main and staging installations to the state of a fresh installation', async () => {
    // Fresh installation: 20261223001100 runs, 20261221000100 is recorded with it.
    await createDatabase('eq_fresh');
    const fresh = await runCoreMigrations(repoRoot, config('eq_fresh', 'agentdb_migrator'));
    expect(fresh.applied.map((m) => m.identity)).toEqual(identities);
    expect(await ledger('eq_fresh')).toEqual(identities);

    // Main installation: 20261221000100 runs; the upgrade records 20261223001100 and
    // 20261223002000 adds what it has beyond main's migration.
    await createDatabase('eq_main');
    const mainRoot = await corpus(
      all.filter((m) => m.version <= MAIN_HEAD || m.identity === RELEASED),
    );
    await runCoreMigrations(mainRoot, config('eq_main', 'agentdb_migrator'));
    await expect(
      withClient(config('eq_main', SUPERUSER.user, SUPERUSER.password), (c) =>
        c.query("SELECT 1 FROM pg_trigger WHERE tgname = 'capability_grants_runtime_insert'"),
      ),
    ).resolves.toMatchObject({ rowCount: 0 });
    const mainUpgrade = await runCoreMigrations(repoRoot, config('eq_main', 'agentdb_migrator'));
    expect(mainUpgrade.applied.map((m) => m.identity)).toContain(PREFERRED);
    expect(mainUpgrade.applied.map((m) => m.identity)).toContain(RECONCILED);
    expect(mainUpgrade.pending).toEqual([]);
    expect(await ledger('eq_main')).toEqual(identities);

    // Staging installation: 20261223001100 already ran; the upgrade records 20261221000100.
    await createDatabase('eq_staging');
    const stagingRoot = await corpus(
      all.filter((m) => m.identity !== RELEASED && m.identity !== RECONCILED),
    );
    await runCoreMigrations(stagingRoot, config('eq_staging', 'agentdb_migrator'));
    const stagingUpgrade = await runCoreMigrations(
      repoRoot,
      config('eq_staging', 'agentdb_migrator'),
    );
    expect(stagingUpgrade.applied.map((m) => m.identity)).toEqual([RELEASED, RECONCILED]);
    expect(await ledger('eq_staging')).toEqual(identities);

    const expected = await snapshot('eq_fresh');
    expect(expected.functions.map((f) => f.signature)).toEqual(
      expect.arrayContaining([
        'core.carry_installation_capability_grants(uuid,uuid)',
        'core.bootstrap_local_test_admin()',
        'core.guard_runtime_capability_grant()',
      ]),
    );
    expect(expected.triggers.map((t) => t.tgname)).toContain('capability_grants_runtime_insert');
    expect(expected.columns.length).toBeGreaterThan(0);
    expect(await snapshot('eq_main')).toEqual(expected);
    expect(await snapshot('eq_staging')).toEqual(expected);

    // Every installation replays as a no-op.
    for (const database of ['eq_fresh', 'eq_main', 'eq_staging']) {
      const replay = await runCoreMigrations(repoRoot, config(database, 'agentdb_migrator'));
      expect(replay.applied).toEqual([]);
      expect(replay.pending).toEqual([]);
    }
  }, 300_000);

  it('keeps the runtime roles from writing authority tables on every installation', async () => {
    for (const database of ['eq_fresh', 'eq_main', 'eq_staging']) {
      expect(
        await attemptAsApi(
          database,
          "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'platform_admin','x')",
          [randomUUID()],
        ),
      ).toBe('42501');
      expect(
        await attemptAsApi(
          database,
          "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'tenant_admin')",
          ['TENANT', 'MEMBER'],
        ),
      ).toBe('42501');
      expect(
        await attemptAsApi(
          database,
          `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
           VALUES($1,$2,'messages.read','{"recipientId":"ceo"}')`,
          ['TENANT', 'MEMBER'],
        ),
      ).toBe('permission_denied');
      expect(
        await attemptAsApi(
          database,
          'UPDATE core.capability_grants SET revoked_at = NULL WHERE tenant_id = $1',
          ['TENANT'],
        ),
      ).toBe('42501');
      expect(
        await attemptAsApi(
          database,
          `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
           VALUES($1,$2,'invoice.read','{"moduleKey":"acme.invoice"}')`,
          ['TENANT', 'MEMBER'],
        ),
      ).toBe('ok');
    }
  }, 120_000);

  it('records neither equivalent when the executed one fails', async () => {
    // A fresh installation whose 20261223001100 fails: the ledger keeps neither row, so a
    // retry still executes 20261223001100 instead of treating 20261221000100 as executed.
    await createDatabase('eq_failed');
    const beforeRoot = await corpus(
      all.filter((m) => m.version < PREFERRED.slice(0, 14) && m.identity !== RELEASED),
    );
    await runCoreMigrations(beforeRoot, config('eq_failed', 'agentdb_migrator'));
    await withClient(config('eq_failed', SUPERUSER.user, SUPERUSER.password), async (admin) => {
      await admin.query('SET ROLE agentdb_owner');
      await admin.query(
        'CREATE FUNCTION core.guard_runtime_capability_grant() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$',
      );
    });
    await expect(
      runCoreMigrations(repoRoot, config('eq_failed', 'agentdb_migrator')),
    ).rejects.toThrow(new RegExp(`${PREFERRED} failed and was rolled back`));
    const rows = await ledger('eq_failed');
    expect(rows).not.toContain(RELEASED);
    expect(rows).not.toContain(PREFERRED);
  }, 120_000);
});
