import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import {
  CORE_MIGRATION_LOCK_KEYS,
  MIGRATION_EXIT,
  MigrationInputError,
  acquireCoreMigrationLock,
  runCoreMigrations,
} from '../../packages/db-core/src/migration/index.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const CANARY = 'CANARY_s2t2_do_not_print';
const fixtures = new Set<string>();

afterEach(async () => {
  for (const dir of fixtures) {
    await rm(dir, { recursive: true, force: true });
  }
  fixtures.clear();
});

function isolatedEnv() {
  return {
    ...process.env,
    [ROLE_CANARY_ENV]: CANARY,
    AGENTDB_COMPOSE_PROJECT: 'agentdb-s2-runner',
    POSTGRES_HOST_PORT: '55435',
    AGENTDB_PG_VOLUME: 'agentdb_s2_runner_pg',
    AGENTDB_PG_NETWORK: 'agentdb_s2_runner_net',
  };
}

function migratorConfig() {
  return {
    host: '127.0.0.1',
    port: 55435,
    user: 'agentdb_migrator',
    password: CANARY,
    database: 'agentdb',
  };
}

async function fixtureRoot(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), 'agentdb-runner-'));
  fixtures.add(root);
  await mkdir(join(root, 'migrations', 'core'), { recursive: true });
  for (const [name, body] of Object.entries(files)) {
    await writeFile(join(root, 'migrations', 'core', name), body);
  }
  return root;
}

function runCli(args: string[], env: NodeJS.ProcessEnv, cwd: string) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [join(repoRoot, 'scripts', 'migrate-core.mjs'), ...args],
      {
        cwd,
        env,
        shell: false,
        windowsHide: true,
      },
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

describe('core migration runner', () => {
  it('applies once, no-ops, rolls back, rejects tamper, and exits typed CLI codes', async () => {
    const env = isolatedEnv();
    await composeReset({ paths, env }).catch(() => undefined);
    try {
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) {
        await composeQuery(sql, { paths, env });
      }
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });

      const heldLock = await acquireCoreMigrationLock(migratorConfig());
      try {
        const locks = await composeQuery(
          `SELECT classid, objid, granted FROM pg_locks WHERE locktype = 'advisory' AND classid = ${CORE_MIGRATION_LOCK_KEYS[0]} AND objid = ${CORE_MIGRATION_LOCK_KEYS[1]};`,
          { paths, env },
        );
        expect(locks.stdout).toMatch(/t/);
      } finally {
        await heldLock.release();
      }
      const after = await composeQuery(
        `SELECT COUNT(*) FROM pg_locks WHERE locktype = 'advisory' AND classid = ${CORE_MIGRATION_LOCK_KEYS[0]} AND objid = ${CORE_MIGRATION_LOCK_KEYS[1]};`,
        { paths, env },
      );
      expect(after.stdout).toMatch(/\b0\b/);

      const root = await fixtureRoot({
        '000001__ok.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n',
        '000002__ledger.sql': await readFile(
          join(repoRoot, 'migrations/core/000005__schema_migrations.sql'),
          'utf8',
        ),
      });
      const first = await runCoreMigrations(root, migratorConfig(), { mode: 'up' });
      expect(first.applied.map((row) => row.identity)).toEqual(['000001__ok', '000002__ledger']);
      const recordedAt = await composeQuery(
        `SELECT applied_at::text FROM core.schema_migrations WHERE identity = '000001__ok';`,
        { paths, env },
      );
      const second = await runCoreMigrations(root, migratorConfig(), { mode: 'up' });
      expect(second.applied).toEqual([]);
      const retainedAt = await composeQuery(
        `SELECT applied_at::text FROM core.schema_migrations WHERE identity = '000001__ok';`,
        { paths, env },
      );
      expect(retainedAt.stdout).toBe(recordedAt.stdout);
      const ledgerRows = await composeQuery(
        `SELECT sequence, identity, digest ~ '^[0-9a-f]{64}$' AS valid_digest FROM core.schema_migrations ORDER BY sequence;`,
        { paths, env },
      );
      expect(ledgerRows.stdout).toMatch(/1\s+\| 000001__ok\s+\| t/);
      expect(ledgerRows.stdout).toMatch(/2\s+\| 000002__ledger\s+\| t/);
      const owner = await composeQuery(
        `SELECT tableowner FROM pg_tables WHERE schemaname = 'core' AND tablename = 'schema_migrations';`,
        { paths, env },
      );
      expect(owner.stdout).toMatch(/agentdb_owner/);
      const constraints = await composeQuery(
        `SELECT conname, contype FROM pg_constraint WHERE conrelid = 'core.schema_migrations'::regclass ORDER BY conname;`,
        { paths, env },
      );
      expect(constraints.stdout).toMatch(/schema_migrations_digest_check/);
      expect(constraints.stdout).toMatch(/schema_migrations_pkey/);
      expect(constraints.stdout).toMatch(/schema_migrations_sequence_key/);
      const columns = await composeQuery(
        `SELECT column_name, data_type, is_nullable FROM information_schema.columns
         WHERE table_schema = 'core' AND table_name = 'schema_migrations' ORDER BY column_name;`,
        { paths, env },
      );
      expect(columns.stdout).toMatch(/applied_at\s+\|\stimestamp with time zone\s+\|\sNO/);
      expect(columns.stdout).toMatch(/digest\s+\|\stext\s+\|\sNO/);
      expect(columns.stdout).toMatch(/identity\s+\|\stext\s+\|\sNO/);
      expect(columns.stdout).toMatch(/sequence\s+\|\sinteger\s+\|\sNO/);
      const triggers = await composeQuery(
        `SELECT tgname, pg_get_triggerdef(oid) FROM pg_trigger
         WHERE tgrelid = 'core.schema_migrations'::regclass AND NOT tgisinternal ORDER BY tgname;`,
        { paths, env },
      );
      expect(triggers.stdout).toMatch(/schema_migrations_reject_history_change/);
      expect(triggers.stdout).toMatch(/schema_migrations_reject_truncate/);
      expect(triggers.stdout).toMatch(/BEFORE DELETE OR UPDATE/);
      expect(triggers.stdout).toMatch(/BEFORE TRUNCATE/);
      const functionGrants = await composeQuery(
        `SELECT pg_get_userbyid(p.proowner) AS owner,
                has_function_privilege('public', p.oid, 'EXECUTE') AS public_exec
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'core' AND p.proname = 'reject_schema_migration_history_change';`,
        { paths, env },
      );
      expect(functionGrants.stdout).toMatch(/agentdb_owner/);
      expect(functionGrants.stdout).toMatch(/f/);
      const publicMutation = await composeQuery(
        `SELECT has_table_privilege('public', 'core.schema_migrations', 'INSERT,UPDATE,DELETE'), has_table_privilege('agentdb_api', 'core.schema_migrations', 'INSERT,UPDATE,DELETE'), has_table_privilege('agentdb_coordinator', 'core.schema_migrations', 'INSERT,UPDATE,DELETE');`,
        { paths, env },
      );
      expect(publicMutation.stdout).toMatch(/f\s+\| f\s+\| f/);
      await expect(
        composeQuery(`UPDATE core.schema_migrations SET digest = repeat('0', 64);`, { paths, env }),
      ).rejects.toThrow(/append-only/);
      await expect(
        composeQuery(`DELETE FROM core.schema_migrations WHERE identity = '000001__ok';`, {
          paths,
          env,
        }),
      ).rejects.toThrow(/append-only/);
      await expect(
        composeQuery(`TRUNCATE core.schema_migrations;`, { paths, env }),
      ).rejects.toThrow(/append-only/);
      const compatibility = await composeQuery(
        `SELECT to_regclass('core.component_versions') IS NULL AS ledger_isolated;`,
        { paths, env },
      );
      expect(compatibility.stdout).toMatch(/t/);

      const failRoot = await fixtureRoot({
        '000001__ok.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n',
        '000002__ledger.sql': await readFile(
          join(repoRoot, 'migrations/core/000005__schema_migrations.sql'),
          'utf8',
        ),
        '000003__boom.sql': 'THIS IS NOT SQL;\n',
      });
      await expect(
        runCoreMigrations(failRoot, migratorConfig(), { mode: 'up' }),
      ).rejects.toBeInstanceOf(MigrationInputError);
      const leftover = await composeQuery(
        `SELECT COUNT(*) FROM core.schema_migrations WHERE identity = '000003__boom';`,
        { paths, env },
      );
      expect(leftover.stdout).toMatch(/\b0\b/);

      const diverged = await fixtureRoot({
        '000001__other.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n',
        '000002__ledger.sql': await readFile(
          join(repoRoot, 'migrations/core/000005__schema_migrations.sql'),
          'utf8',
        ),
      });
      try {
        await runCoreMigrations(diverged, migratorConfig(), { mode: 'up' });
        throw new Error('expected identity/sequence divergence failure');
      } catch (err) {
        expect(err).toBeInstanceOf(MigrationInputError);
        expect((err as MigrationInputError).exitCode).toBe(MIGRATION_EXIT.CHECKSUM);
      }

      const tamper = await fixtureRoot({
        '000001__ok.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n-- changed\n',
        '000002__ledger.sql': await readFile(
          join(repoRoot, 'migrations/core/000005__schema_migrations.sql'),
          'utf8',
        ),
      });
      try {
        await runCoreMigrations(tamper, migratorConfig(), { mode: 'up' });
        throw new Error('expected checksum failure');
      } catch (err) {
        expect(err).toBeInstanceOf(MigrationInputError);
        expect((err as MigrationInputError).exitCode).toBe(MIGRATION_EXIT.CHECKSUM);
      }

      const held = await acquireCoreMigrationLock(migratorConfig());
      try {
        await expect(
          acquireCoreMigrationLock(migratorConfig(), { timeoutMs: 1000 }),
        ).rejects.toMatchObject({ code: 'LOCK' });
      } finally {
        await held.release();
      }

      const cliEnv = {
        ...env,
        AGENTDB_PG_HOST: '127.0.0.1',
        POSTGRES_HOST_PORT: '55435',
        AGENTDB_PASSWORD_agentdb_migrator: CANARY,
        POSTGRES_DB: 'agentdb',
      };
      const noop = await runCli(['up'], cliEnv, root);
      expect(noop.code).toBe(MIGRATION_EXIT.success);
      expect(noop.stdout).toMatch(/applied 0/);
      const status = await runCli(['status'], cliEnv, root);
      expect(status.code).toBe(MIGRATION_EXIT.success);
      expect(status.stdout).toMatch(/verified 2; pending 0/);
      const tamperCli = await runCli(['up'], cliEnv, tamper);
      expect(tamperCli.code).toBe(MIGRATION_EXIT.CHECKSUM);
      expect(tamperCli.stderr).not.toMatch(/CANARY/);
      const contendedLock = await acquireCoreMigrationLock(migratorConfig());
      try {
        const contended = await runCli(['up'], cliEnv, root);
        expect(contended.code).toBe(MIGRATION_EXIT.LOCK);
        expect(contended.stderr).not.toMatch(/CANARY/);
      } finally {
        await contendedLock.release();
      }
    } finally {
      await composeReset({ paths, env }).catch(() => undefined);
    }
  }, 180_000);
});
