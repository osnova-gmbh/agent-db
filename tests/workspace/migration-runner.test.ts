import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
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
  MIGRATION_EXIT,
  MigrationInputError,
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

describe('core migration runner', () => {
  it('applies once, no-ops the second time, rolls back failure, and rejects checksum tamper', async () => {
    const env = isolatedEnv();
    await composeReset({ paths, env }).catch(() => undefined);
    try {
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) {
        await composeQuery(sql, { paths, env });
      }
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
      const root = await fixtureRoot({
        '000001__ok.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n',
      });
      const first = await runCoreMigrations(root, migratorConfig(), 'up');
      expect(first.applied.map((row) => row.identity)).toEqual(['000001__ok']);
      const second = await runCoreMigrations(root, migratorConfig(), 'up');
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
      await expect(runCoreMigrations(failRoot, migratorConfig(), 'up')).rejects.toBeInstanceOf(
        MigrationInputError,
      );
      const leftover = await composeQuery(
        `SELECT COUNT(*) FROM core.schema_migrations WHERE identity = '000002__boom';`,
        { paths, env },
      );
      expect(leftover.stdout).toMatch(/\b0\b/);

      const tamper = await fixtureRoot({
        '000001__ok.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n-- changed\n',
      });
      try {
        await runCoreMigrations(tamper, migratorConfig(), 'up');
        throw new Error('expected checksum failure');
      } catch (err) {
        expect(err).toBeInstanceOf(MigrationInputError);
        expect((err as MigrationInputError).exitCode).toBe(MIGRATION_EXIT.CHECKSUM);
      }

      const { acquireCoreMigrationLock } = await import(
        '../../packages/db-core/src/migration/lock.ts'
      );
      const held = await acquireCoreMigrationLock(migratorConfig());
      try {
        await expect(
          acquireCoreMigrationLock(migratorConfig(), { timeoutMs: 1000 }),
        ).rejects.toMatchObject({ code: 'LOCK' });
      } finally {
        await held.release();
      }
    } finally {
      await composeReset({ paths, env }).catch(() => undefined);
    }
  }, 180_000);
});
