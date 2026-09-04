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
import { composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  ARTIFACT_UPGRADE,
  INBOX_UPGRADE,
  INTAKE_A,
  SHA_UPGRADE,
  TENANT_A,
  countRows,
  env,
  intakeInsertSql,
  paths,
  seedUpgradeBaseline,
} from './case-intake.helpers.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_case_intake_upgrade_do_not_print';
const upgradePort = 55444;
const TARGET_PRE = '000070__signal_types';
const TARGET_FULL = '000071__case_intake_storage';
const upgradeEnv = {
  ...env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-ws2-case-intake-upgrade',
  POSTGRES_HOST_PORT: String(upgradePort),
  AGENTDB_PG_VOLUME: 'agentdb_ws2_case_intake_upgrade_pg',
  AGENTDB_PG_NETWORK: 'agentdb_ws2_case_intake_upgrade_net',
};

async function migrateThrough(targetIdentity: string) {
  const config = {
    host: '127.0.0.1',
    port: upgradePort,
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

describe('case intake populated upgrade (WS2-T02)', () => {
  beforeAll(async () => {
    await composeReset({ paths, env: upgradeEnv }).catch(() => undefined);
    await composeUp({ paths, env: upgradeEnv });
    for (const sql of provisionRoleStatements(upgradeEnv))
      await composeQuery(sql, { paths, env: upgradeEnv });
    for (const sql of databaseHardenStatements())
      await composeQuery(sql, { paths, env: upgradeEnv });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', {
      paths,
      env: upgradeEnv,
    });
    await migrateThrough(TARGET_PRE);
    await seedUpgradeBaseline(upgradeEnv);
    await migrateThrough(TARGET_FULL);
  }, 180_000);

  afterAll(async () => {
    await composeReset({ paths, env: upgradeEnv }).catch(() => undefined);
  }, 60_000);

  it('preserves seeded tenant inbox and artifact rows through 000071', async () => {
    const schema = await composeQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
      { paths, env: upgradeEnv },
    );
    expect(schema.stdout).toContain(TARGET_FULL);
    const inbox = await composeQuery(
      `SELECT count(*)::int FROM core.inbox_messages
        WHERE tenant_id = '${TENANT_A}'::uuid AND inbox_id = '${INBOX_UPGRADE}'::uuid;`,
      { paths, env: upgradeEnv },
    );
    expect(inbox.stdout).toContain('1');
    const artifact = await composeQuery(
      `SELECT byte_length FROM core.artifacts
        WHERE tenant_id = '${TENANT_A}'::uuid AND artifact_id = '${ARTIFACT_UPGRADE}'::uuid;`,
      { paths, env: upgradeEnv },
    );
    expect(artifact.stdout).toContain('48');
    expect(await countRows('case_intakes', undefined, upgradeEnv)).toBe(0);
  });

  it('inserts intake after upgrade using preserved inbox and artifact commitment', async () => {
    await composeQuery(
      intakeInsertSql({
        tenantId: TENANT_A,
        intakeId: INTAKE_A,
        inboxId: `'${INBOX_UPGRADE}'`,
        artifactId: ARTIFACT_UPGRADE,
        artifactSha256: SHA_UPGRADE,
        artifactByteLength: 48,
        artifactMediaType: 'application/json',
        externalEventId: 'upgrade-evt-001',
        source: 'api',
        sourceType: 'api.upload',
      }),
      { paths, env: upgradeEnv },
    );
    expect(await countRows('case_intakes', TENANT_A, upgradeEnv)).toBe(1);
  });
});
