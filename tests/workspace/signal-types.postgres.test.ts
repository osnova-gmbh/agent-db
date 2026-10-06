import type pg from 'pg';
import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import {
  bindBaselineEnv,
  fixtureQuery as composeQuery,
  fixtureConnection,
} from './postgres-baseline.env.ts';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { composePaths, composeReset, composeUp } from '../../scripts/compose.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const CANARY = 'CANARY_s4_signal_types_do_not_print';
const port = 55449;
const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-s4-signal-types',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_s4_signal_types_pg',
  AGENTDB_PG_NETWORK: 'agentdb_s4_signal_types_net',
};

function migratorConfig(): pg.ClientConfig {
  return fixtureConnection(env, {
    host: '127.0.0.1',
    port,
    user: 'agentdb_migrator',
    password: CANARY,
    database: 'agentdb',
  });
}

async function tableExists(table: string): Promise<boolean> {
  const result = await composeQuery(
    `SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'core' AND table_name = '${table}';`,
    { paths, env },
  );
  return result.stdout.includes('(1 row)');
}

describe('signal types migration (WS4-T01)', () => {
  let pilot: PilotDatabase | undefined;
  let coldStarted = false;
  beforeAll(async () => {
    pilot = await bindBaselineEnv(env);
    if (!pilot) {
      coldStarted = true;
      await composeReset({ paths, env }).catch(() => undefined);
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
      for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
      await runCoreMigrations(repoRoot, migratorConfig());
    }
  }, 120_000);

  afterAll(async () => {
    if (pilot) await pilot.close();
    else if (coldStarted) await composeReset({ paths, env }).catch(() => undefined);
  }, 60_000);

  it('creates signal types, versions, and normalized signal instances', async () => {
    expect(await tableExists('signal_types')).toBe(true);
    expect(await tableExists('signal_type_versions')).toBe(true);
    expect(await tableExists('signals')).toBe(true);
  });

  it('records the current schema component version', async () => {
    const schema = await composeQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
      { paths, env },
    );
    expect(schema.stdout).toContain('000178__optional_database_modules_release');
  });

  it('assigns agentdb_owner and runtime SELECT-only grants on signal tables', async () => {
    for (const table of ['signal_types', 'signal_type_versions']) {
      const owner = await composeQuery(
        `SELECT tableowner FROM pg_tables WHERE schemaname = 'core' AND tablename = '${table}';`,
        { paths, env },
      );
      expect(owner.stdout).toContain('agentdb_owner');
      const grants = await composeQuery(
        `SELECT
           has_table_privilege('agentdb_api', 'core.${table}', 'SELECT') AS api_read,
           NOT has_table_privilege('agentdb_api', 'core.${table}', 'INSERT,UPDATE,DELETE') AS api_no_write,
           has_table_privilege('agentdb_coordinator', 'core.${table}', 'SELECT') AS coordinator_read,
           NOT has_table_privilege('agentdb_coordinator', 'core.${table}', 'INSERT,UPDATE,DELETE') AS coordinator_no_write;`,
        { paths, env },
      );
      expect(grants.stdout).toMatch(/t\s+\|\s+t\s+\|\s+t\s+\|\s+t/);
    }
  });

  it('rejects one-character and invalid type keys', async () => {
    await expect(
      composeQuery(
        `INSERT INTO core.signal_types (type_key, display_name) VALUES ('a', 'One char');`,
        {
          paths,
          env,
        },
      ),
    ).rejects.toThrow();
    await expect(
      composeQuery(
        `INSERT INTO core.signal_types (type_key, display_name) VALUES ('Bad-Key', 'Invalid key');`,
        { paths, env },
      ),
    ).rejects.toThrow();
  });

  it('enforces display_name, version, contract object, and key checks', async () => {
    await expect(
      composeQuery(`INSERT INTO core.signal_types (type_key, display_name) VALUES ('ab', '');`, {
        paths,
        env,
      }),
    ).rejects.toThrow();
    await expect(
      composeQuery(
        `INSERT INTO core.signal_types (type_key, display_name) VALUES ('ab', ' padded ');`,
        { paths, env },
      ),
    ).rejects.toThrow();
    await composeQuery(
      `INSERT INTO core.signal_types (type_key, display_name) VALUES ('constraint.violation', 'Constraint violation');`,
      { paths, env },
    );
    await expect(
      composeQuery(
        `INSERT INTO core.signal_type_versions (type_key, type_version, contract)
         VALUES ('constraint.violation', 2147483648, '{}'::jsonb);`,
        { paths, env },
      ),
    ).rejects.toThrow();
    await expect(
      composeQuery(
        `INSERT INTO core.signal_type_versions (type_key, type_version, contract)
         VALUES ('constraint.violation', 1, '[]'::jsonb);`,
        { paths, env },
      ),
    ).rejects.toThrow();
    await composeQuery(
      `INSERT INTO core.signal_type_versions (type_key, type_version, contract)
       VALUES ('constraint.violation', 1, '{"contractVersion":"agentdb.signal-type.v1"}'::jsonb);`,
      { paths, env },
    );
  });

  it('rejects owner-level update and delete on signal_type_versions via immutability trigger', async () => {
    await expect(
      composeQuery(
        `SET ROLE agentdb_owner;
         UPDATE core.signal_type_versions SET contract = '{"x":1}'::jsonb
          WHERE type_key = 'constraint.violation' AND type_version = 1;`,
        { paths, env },
      ),
    ).rejects.toThrow(/invalid_transition|immutable/i);
    await expect(
      composeQuery(
        `SET ROLE agentdb_owner;
         DELETE FROM core.signal_type_versions
          WHERE type_key = 'constraint.violation' AND type_version = 1;`,
        { paths, env },
      ),
    ).rejects.toThrow(/invalid_transition|immutable/i);
  });
});
