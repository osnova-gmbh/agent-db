import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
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
  ACTOR,
  CANARY,
  TENANT,
  createCase,
  createTask,
  env as baseEnv,
  paths,
  upgradePort,
  repoRoot,
  seedTenantFixtures,
  withRequest,
} from './case-task-event-producers.helpers.ts';

const TARGET_PRE = '000075__claim_materialization';
const TARGET = '000076__case_task_event_producers';
const SCHEMA_HEAD = '000138__mailbox_fenced_processing_admission';
const LEGACY_CASE = '11111111-1111-4111-8111-111111111111';
const LEGACY_TASK = '22222222-2222-4222-8222-222222222222';
const env = {
  ...baseEnv,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-ws1-case-task-producers-upgrade',
  POSTGRES_HOST_PORT: String(upgradePort),
  AGENTDB_PG_VOLUME: 'agentdb_ws1_case_task_producers_upgrade_pg',
  AGENTDB_PG_NETWORK: 'agentdb_ws1_case_task_producers_upgrade_net',
};
const port = upgradePort;

async function migrateUpTo(targetIdentity: string) {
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

describe('case task event producers populated upgrade', () => {
  beforeAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
    await composeUp({ paths, env });
    for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
    for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
    await migrateUpTo(TARGET_PRE);
    await seedTenantFixtures(env);
    await withRequest(
      async (client) => {
        await createCase(client, LEGACY_CASE, 'legacy-case', 'Legacy case');
        await createTask(client, LEGACY_TASK, LEGACY_CASE, 'legacy-task', 'Legacy task');
      },
      { port },
    );
    const legacyEvent = randomUUID();
    await composeQuery(
      `DO $$
       DECLARE v_pos bigint;
       BEGIN
         SELECT current_position + 1 INTO v_pos
           FROM core.event_streams
          WHERE stream_id = '${LEGACY_CASE}';
         INSERT INTO core.events (
           tenant_id, event_id, type_key, type_version, actor_principal_id, effective_principal_id,
           occurred_at, accepted_at, correlation_id, payload, record_hash,
           classification, classification_registry_version, retention_registry_version,
           retention_profile_version
         ) VALUES (
           '${TENANT}', '${legacyEvent}', 'task.created', 1, '${ACTOR}', '${ACTOR}',
           clock_timestamp(), clock_timestamp(), '${randomUUID()}',
           '{"taskId":"${LEGACY_TASK}","legacy":true}'::jsonb, decode(repeat('33', 32), 'hex'),
           'internal', 1, 1, 1
         );
         INSERT INTO core.event_objects (tenant_id, event_id, object_id, role_name)
         VALUES ('${TENANT}', '${legacyEvent}', '${LEGACY_CASE}', 'subject');
         INSERT INTO core.event_stream_entries (tenant_id, stream_id, event_id, position, stream_hash)
         VALUES (
           '${TENANT}', '${LEGACY_CASE}', '${legacyEvent}', v_pos,
           decode(repeat('44', 32), 'hex')
         );
         UPDATE core.event_streams
            SET current_position = v_pos,
                current_hash = decode(repeat('44', 32), 'hex'),
                version = version + 1
          WHERE stream_id = '${LEGACY_CASE}';
       END $$;`,
      { paths, env: { ...process.env, ...env } },
    );
    await runCoreMigrations(
      repoRoot,
      { host: '127.0.0.1', port, user: 'agentdb_migrator', password: CANARY, database: 'agentdb' },
      { mode: 'up' },
    );
  }, 300_000);

  afterAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('applies through 000076 over populated cases, tasks, and legacy stream entries', async () => {
    const schema = await composeQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
      { paths, env },
    );
    expect(schema.stdout).toContain(SCHEMA_HEAD);
    const applied = await composeQuery(
      `SELECT count(*)::int AS n FROM core.schema_migrations WHERE identity = '${TARGET}';`,
      { paths, env },
    );
    expect(applied.stdout).toMatch(/\b1\b/);
    const legacy = await composeQuery(
      `SELECT count(*)::int AS n FROM core.events
        WHERE event_id IN (
          SELECT event_id FROM core.event_stream_entries WHERE stream_id = '${LEGACY_CASE}'
        );`,
      { paths, env },
    );
    expect(legacy.stdout).toMatch(/\b[1-9]\d*\b/);
  }, 60_000);

  it('backfills task streams for existing tasks during upgrade', async () => {
    const row = await composeQuery(
      `SELECT stream_key, current_position::int
         FROM core.event_streams
        WHERE tenant_id = '${TENANT}' AND stream_id = '${LEGACY_TASK}';`,
      { paths, env },
    );
    expect(row.stdout).toContain(`task:${LEGACY_TASK}`);
    expect(row.stdout).toMatch(/\b0\b/);
  }, 60_000);

  it('creates task streams transactionally for new tasks after upgrade', async () => {
    const caseId = randomUUID();
    const taskId = randomUUID();
    await withRequest(
      async (client) => {
        await createCase(client, caseId, 'post-upgrade-case');
        await createTask(client, taskId, caseId, 'post-upgrade-task');
      },
      { port },
    );
    const stream = await composeQuery(
      `SELECT count(*)::int AS n FROM core.event_streams
        WHERE tenant_id = '${TENANT}' AND stream_id = '${taskId}'
          AND stream_key = 'task:${taskId}';`,
      { paths, env },
    );
    expect(stream.stdout).toMatch(/\b1\b/);
    const membership = await composeQuery(
      `SELECT count(DISTINCT stream_id)::int AS n FROM core.event_stream_entries
        WHERE tenant_id = '${TENANT}' AND event_id = (
          SELECT event_id FROM core.events
           WHERE tenant_id = '${TENANT}' AND type_key = 'task.created'
             AND payload ->> 'taskId' = '${taskId}'
           ORDER BY accepted_at DESC LIMIT 1
        );`,
      { paths, env },
    );
    expect(membership.stdout).toMatch(/\b3\b/);
  }, 60_000);
});
