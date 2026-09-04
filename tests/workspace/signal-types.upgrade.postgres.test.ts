import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
} from '../../packages/db-core/src/index.ts';
import {
  acquireCoreMigrationLock,
  applyPending,
  discoverCoreMigrations,
  ensureLedger,
  loadApplied,
} from '../../packages/db-core/src/migration/index.ts';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const CANARY = 'CANARY_s4_signal_upgrade_do_not_print';
const port = 55442;
const TARGET_PRE = '000069__event_multi_attribution';
const TARGET_FULL = '000070__signal_types';
const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-s4-signal-upgrade',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_s4_signal_upgrade_pg',
  AGENTDB_PG_NETWORK: 'agentdb_s4_signal_upgrade_net',
};

async function migrateThrough(targetIdentity: string) {
  const config = {
    host: '127.0.0.1',
    port,
    user: 'agentdb_migrator',
    password: CANARY,
    database: 'agentdb',
  };
  const lock = await acquireCoreMigrationLock(config);
  try {
    await ensureLedger(lock.client);
    const discovered = discoverCoreMigrations(repoRoot);
    const targetIdx = discovered.findIndex((m) => m.identity === targetIdentity);
    if (targetIdx < 0) throw new Error(`missing migration ${targetIdentity}`);
    const through = discovered.slice(0, targetIdx + 1);
    const applied = await loadApplied(lock.client);
    await applyPending(lock.client, through.slice(applied.length));
  } finally {
    await lock.release();
  }
}

describe('signal types populated upgrade (WS4-T01)', () => {
  beforeAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
    await composeUp({ paths, env });
    for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
    for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
    await migrateThrough(TARGET_PRE);
    await migrateThrough(TARGET_FULL);
  }, 180_000);

  afterAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
  }, 60_000);

  it('applies 000070 over populated baseline and exposes signal type registry', async () => {
    const schema = await composeQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
      { paths, env },
    );
    expect(schema.stdout).toContain(TARGET_FULL);
    const tables = await composeQuery(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'core' AND table_name IN ('signal_types', 'signal_type_versions', 'signals')
        ORDER BY table_name;`,
      { paths, env },
    );
    expect(tables.stdout).toContain('signal_types');
    expect(tables.stdout).toContain('signal_type_versions');
    expect(tables.stdout).not.toContain('signals');
  });
});
