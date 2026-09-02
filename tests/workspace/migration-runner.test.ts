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
  it('applies the sparse committed corpus as an immutable independent ledger', async () => {
    const env = isolatedEnv();
    await composeReset({ paths, env }).catch(() => undefined);
    try {
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) {
        await composeQuery(sql, { paths, env });
      }
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });

      const first = await runCoreMigrations(repoRoot, migratorConfig(), { mode: 'up' });
      expect(first.applied.map((row) => row.identity)).toEqual([
        '000001__core_hardening',
        '000002__core_bootstrap_tables',
        '000005__immutable_schema_migrations',
      ]);
      const ledger = await composeQuery(
        `SELECT identity, sequence, digest, applied_at IS NOT NULL AS has_time FROM core.schema_migrations ORDER BY sequence;`,
        { paths, env },
      );
      expect(ledger.stdout).toMatch(/000001__core_hardening\s+\|\s+1\s+\|\s+[0-9a-f]{64}\s+\|\s+t/);
      expect(ledger.stdout).toMatch(/000005__immutable_schema_migrations\s+\|\s+5/);

      await composeQuery(
        `INSERT INTO core.component_versions (component, version) VALUES ('sentinel', 'unchanged');`,
        { paths, env },
      );
      const appliedAt = await composeQuery(
        `SELECT identity, applied_at::text FROM core.schema_migrations ORDER BY sequence;`,
        { paths, env },
      );
      const replay = await runCoreMigrations(repoRoot, migratorConfig(), { mode: 'up' });
      expect(replay.applied).toEqual([]);
      const replayedAt = await composeQuery(
        `SELECT identity, applied_at::text FROM core.schema_migrations ORDER BY sequence;`,
        { paths, env },
      );
      expect(replayedAt.stdout).toBe(appliedAt.stdout);

      for (const assignment of [
        `identity = identity || '_changed'`,
        `sequence = sequence + 100`,
        `digest = repeat('0', 64)`,
        `applied_at = now() + interval '1 second'`,
      ]) {
        await expect(
          composeQuery(`UPDATE core.schema_migrations SET ${assignment} WHERE sequence = 1;`, {
            paths,
            env,
          }),
        ).rejects.toThrow(/immutable/);
      }
      await expect(
        composeQuery(`DELETE FROM core.schema_migrations WHERE sequence = 1;`, { paths, env }),
      ).rejects.toThrow(/immutable/);

      const catalog = await composeQuery(
        `SELECT c.relowner::regrole AS owner,
                NOT EXISTS (
                  SELECT 1 FROM information_schema.table_privileges p
                   WHERE p.table_schema = 'core'
                     AND p.table_name = 'schema_migrations'
                     AND p.grantee = 'PUBLIC'
                ) AS no_public_access,
                string_agg(pg_get_constraintdef(k.oid), ' | ' ORDER BY k.conname) AS constraints
           FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
           JOIN pg_constraint k ON k.conrelid = c.oid
          WHERE n.nspname = 'core' AND c.relname = 'schema_migrations'
          GROUP BY c.relowner;`,
        { paths, env },
      );
      expect(catalog.stdout).toMatch(/agentdb_owner\s+\|\s+t/);
      expect(catalog.stdout).toMatch(/PRIMARY KEY \(identity\)/);
      expect(catalog.stdout).toMatch(/UNIQUE \(sequence\)/);
      expect(catalog.stdout).toMatch(/CHECK \(\(sequence > 0\)\)/);
      expect(catalog.stdout).toMatch(/\[0-9a-f\].*64/);
      const columns = await composeQuery(
        `SELECT column_name, data_type, is_nullable FROM information_schema.columns
          WHERE table_schema = 'core' AND table_name = 'schema_migrations'
          ORDER BY ordinal_position;`,
        { paths, env },
      );
      expect(columns.stdout).toMatch(/sequence\s+\|\s+integer\s+\|\s+NO/);
      expect(columns.stdout).toMatch(/applied_at\s+\|\s+timestamp with time zone\s+\|\s+NO/);

      const tamperedFiles: Record<string, string> = {};
      for (const filename of [
        '000001__core_hardening.sql',
        '000002__core_bootstrap_tables.sql',
        '000005__immutable_schema_migrations.sql',
      ]) {
        tamperedFiles[filename] = await readFile(
          join(repoRoot, 'migrations', 'core', filename),
          'utf8',
        );
      }
      tamperedFiles['000001__core_hardening.sql'] += '\n-- tampered\n';
      tamperedFiles['000006__must_not_run.sql'] = 'CREATE TABLE core.must_not_run (id int);\n';
      const tamperedRoot = await fixtureRoot(tamperedFiles);
      await expect(runCoreMigrations(tamperedRoot, migratorConfig())).rejects.toMatchObject({
        code: 'CHECKSUM',
      });
      const unchanged = await composeQuery(
        `SELECT to_regclass('core.must_not_run') IS NULL AS pending_not_applied,
                (SELECT jsonb_agg(to_jsonb(v) ORDER BY component) FROM core.component_versions v) AS versions;`,
        { paths, env },
      );
      expect(unchanged.stdout).toMatch(/t\s+\|.*sentinel.*unchanged/);
    } finally {
      await composeReset({ paths, env }).catch(() => undefined);
    }
  }, 180_000);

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
      });
      const first = await runCoreMigrations(root, migratorConfig(), { mode: 'up' });
      expect(first.applied.map((row) => row.identity)).toEqual(['000001__ok']);
      const second = await runCoreMigrations(root, migratorConfig(), { mode: 'up' });
      expect(second.applied).toEqual([]);
      const owner = await composeQuery(
        `SELECT tableowner FROM pg_tables WHERE schemaname = 'core' AND tablename = 'schema_migrations';`,
        { paths, env },
      );
      expect(owner.stdout).toMatch(/agentdb_owner/);

      const failRoot = await fixtureRoot({
        '000001__ok.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n',
        '000002__boom.sql': 'THIS IS NOT SQL;\n',
      });
      await expect(
        runCoreMigrations(failRoot, migratorConfig(), { mode: 'up' }),
      ).rejects.toBeInstanceOf(MigrationInputError);
      const leftover = await composeQuery(
        `SELECT COUNT(*) FROM core.schema_migrations WHERE identity = '000002__boom';`,
        { paths, env },
      );
      expect(leftover.stdout).toMatch(/\b0\b/);

      const tamper = await fixtureRoot({
        '000001__ok.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n-- changed\n',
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
      expect(status.stdout).toMatch(/verified 1; pending 0/);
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
