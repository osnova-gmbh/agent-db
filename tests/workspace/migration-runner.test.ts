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

      const first = await runCoreMigrations(repoRoot, migratorConfig(), { mode: 'up' });
      expect(first.applied.map((row) => row.identity)).toEqual([
        '000001__core_hardening',
        '000002__core_bootstrap_tables',
        '000005__schema_migrations_immutability',
      ]);
      const applicationTimes = await composeQuery(
        'SELECT identity, applied_at FROM core.schema_migrations ORDER BY sequence;',
        { paths, env },
      );
      const second = await runCoreMigrations(repoRoot, migratorConfig(), { mode: 'up' });
      expect(second.applied).toEqual([]);
      const replayTimes = await composeQuery(
        'SELECT identity, applied_at FROM core.schema_migrations ORDER BY sequence;',
        { paths, env },
      );
      expect(replayTimes.stdout).toBe(applicationTimes.stdout);
      const owner = await composeQuery(
        `SELECT tableowner, has_table_privilege('public', 'core.schema_migrations', 'SELECT,INSERT,UPDATE,DELETE') AS public_access FROM pg_tables WHERE schemaname = 'core' AND tablename = 'schema_migrations';`,
        { paths, env },
      );
      expect(owner.stdout).toMatch(/agentdb_owner/);
      expect(owner.stdout).toMatch(/\bf\b/);
      const layout = await composeQuery(
        `SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'core' AND table_name = 'schema_migrations' ORDER BY ordinal_position;`,
        { paths, env },
      );
      expect(layout.stdout).toMatch(/identity\s+\| text\s+\| NO/);
      expect(layout.stdout).toMatch(/sequence\s+\| integer\s+\| NO/);
      expect(layout.stdout).toMatch(/digest\s+\| text\s+\| NO/);
      expect(layout.stdout).toMatch(/applied_at\s+\| timestamp with time zone\s+\| NO/);
      const keys = await composeQuery(
        `SELECT COUNT(*) FROM pg_constraint WHERE conrelid = 'core.schema_migrations'::regclass AND contype IN ('p', 'u', 'c');`,
        { paths, env },
      );
      expect(keys.stdout).toMatch(/\b3\b/);
      await expect(
        composeQuery(`UPDATE core.schema_migrations SET digest = repeat('0', 64);`, { paths, env }),
      ).rejects.toThrow(/immutable/);
      await expect(
        composeQuery(`DELETE FROM core.schema_migrations WHERE sequence = 1;`, { paths, env }),
      ).rejects.toThrow(/immutable/);
      const compatibilityRows = await composeQuery(
        'SELECT COUNT(*) FROM core.component_versions;',
        {
          paths,
          env,
        },
      );
      expect(compatibilityRows.stdout).toMatch(/\b0\b/);

      const committed = Object.fromEntries(
        await Promise.all(
          first.applied.map(async ({ filename }) => [
            filename,
            await readFile(join(repoRoot, 'migrations', 'core', filename), 'utf8'),
          ]),
        ),
      );
      const failRoot = await fixtureRoot({
        ...committed,
        '000006__boom.sql': 'THIS IS NOT SQL;\n',
      });
      await expect(
        runCoreMigrations(failRoot, migratorConfig(), { mode: 'up' }),
      ).rejects.toBeInstanceOf(MigrationInputError);
      const leftover = await composeQuery(
        `SELECT COUNT(*) FROM core.schema_migrations WHERE identity = '000006__boom';`,
        { paths, env },
      );
      expect(leftover.stdout).toMatch(/\b0\b/);

      const tamper = await fixtureRoot({
        ...committed,
        '000001__core_hardening.sql': `${committed['000001__core_hardening.sql']}-- changed\n`,
        '000006__must_not_apply.sql': 'CREATE TABLE core.must_not_apply (id int);\n',
      });
      try {
        await runCoreMigrations(tamper, migratorConfig(), { mode: 'up' });
        throw new Error('expected checksum failure');
      } catch (err) {
        expect(err).toBeInstanceOf(MigrationInputError);
        expect((err as MigrationInputError).exitCode).toBe(MIGRATION_EXIT.CHECKSUM);
      }
      const notApplied = await composeQuery(
        `SELECT to_regclass('core.must_not_apply') IS NULL, COUNT(*) FROM core.component_versions;`,
        { paths, env },
      );
      expect(notApplied.stdout).toMatch(/t\s+\|\s+0/);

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
      const noop = await runCli(['up'], cliEnv, repoRoot);
      expect(noop.code).toBe(MIGRATION_EXIT.success);
      expect(noop.stdout).toMatch(/applied 0/);
      const status = await runCli(['status'], cliEnv, repoRoot);
      expect(status.code).toBe(MIGRATION_EXIT.success);
      expect(status.stdout).toMatch(/verified 3; pending 0/);
      const tamperCli = await runCli(['up'], cliEnv, tamper);
      expect(tamperCli.code).toBe(MIGRATION_EXIT.CHECKSUM);
      expect(tamperCli.stderr).not.toMatch(/CANARY/);
      const contendedLock = await acquireCoreMigrationLock(migratorConfig());
      try {
        const contended = await runCli(['up'], cliEnv, repoRoot);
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
