import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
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
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';
import { EVIDENCE_SHA } from './artifact-finalize-required.helpers.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const port = 55483;
const CANARY = 'CANARY_artifact_finalize_upgrade_do_not_print';
const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-artifact-finalize-upgrade',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_artifact_finalize_upgrade_pg',
  AGENTDB_PG_NETWORK: 'agentdb_artifact_finalize_upgrade_net',
};
const TARGET_PRE = '000071__case_intake_storage';
const SCHEMA_HEAD = '000167__invoice_database_governance_release';
const TENANT = '11111111-1111-4111-8111-111111111111';
const LEGACY_EVIDENCE = 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
const FINAL_ARTIFACT = '22222222-2222-4222-8222-222222222222';
const FINAL_UPLOAD = '33333333-3333-4333-8333-333333333333';
const LEGACY_ARTIFACT = '44444444-4444-4444-8444-444444444444';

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

async function seedPre072Artifacts() {
  const handle = `t/${TENANT}/u/${FINAL_UPLOAD}/g/1`;
  await composeQuery(
    `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle)
     VALUES ('${TENANT}', 'upgrade-acme', 'Upgrade Acme', 'active')
     ON CONFLICT (tenant_id) DO NOTHING;
     INSERT INTO core.artifacts (
       tenant_id, artifact_id, sha256, byte_length, media_type, classification
     ) VALUES (
       '${TENANT}', '${LEGACY_ARTIFACT}', decode('${LEGACY_EVIDENCE}', 'hex'), 32,
       'application/octet-stream', 'internal'
     );
     INSERT INTO core.artifacts (
       tenant_id, artifact_id, sha256, byte_length, media_type, classification,
       storage_uri, classification_registry_version
     ) VALUES (
       '${TENANT}', '${FINAL_ARTIFACT}', decode('${EVIDENCE_SHA}', 'hex'), 32,
       'application/octet-stream', 'internal', '${handle}', 1
     );
     INSERT INTO core.artifact_uploads (
       tenant_id, upload_id, artifact_id, handle, sha256, byte_length, media_type,
       classification, classification_registry_version, generation, lifecycle,
       expires_at, finalized_at
     ) VALUES (
       '${TENANT}', '${FINAL_UPLOAD}', '${FINAL_ARTIFACT}', '${handle}',
       decode('${EVIDENCE_SHA}', 'hex'), 32, 'application/octet-stream', 'internal', 1,
       1, 'finalized', clock_timestamp() + interval '15 minutes', clock_timestamp()
     );`,
    { paths, env },
  );
}

describe('artifact finalize required populated upgrade', () => {
  beforeAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
    await composeUp({ paths, env });
    for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
    for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
    await migrateUpTo(TARGET_PRE);
    await seedPre072Artifacts();
    await runCoreMigrations(
      repoRoot,
      { host: '127.0.0.1', port, user: 'agentdb_migrator', password: CANARY, database: 'agentdb' },
      { mode: 'up' },
    );
  }, 240_000);

  afterAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('migrates populated artifact rows through the current schema head', async () => {
    const schema = await composeQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
      { paths, env },
    );
    expect(schema.stdout).toContain(SCHEMA_HEAD);
    const placeholders = await composeQuery(
      `SELECT count(*)::int AS n FROM core.artifacts a
        LEFT JOIN core.artifact_uploads u
          ON u.tenant_id = a.tenant_id AND u.artifact_id = a.artifact_id AND u.lifecycle = 'finalized'
       WHERE a.tenant_id = '${TENANT}'::uuid AND u.upload_id IS NULL;`,
      { paths, env },
    );
    expect(placeholders.stdout).toMatch(/\b1\b/);
  }, 60_000);

  it('keeps lock_finalized_artifact internal with no runtime execute grants', async () => {
    const grants = await composeQuery(
      `SELECT count(*)::int AS n FROM information_schema.routine_privileges
        WHERE routine_schema = 'core'
          AND routine_name = 'lock_finalized_artifact'
          AND privilege_type = 'EXECUTE'
          AND grantee IN ('agentdb_api', 'agentdb_coordinator', 'PUBLIC');`,
      { paths, env },
    );
    expect(grants.stdout).toMatch(/\b0\b/);
  }, 30_000);

  it('rejects legacy hash-only rows with P0001 not_found after upgrade', async () => {
    const probe = await composeQuery(
      `DO $$
       DECLARE
         v_state text;
         v_msg text;
       BEGIN
         PERFORM core.lock_finalized_artifact(
           '${TENANT}'::uuid, '${LEGACY_ARTIFACT}'::uuid, NULL
         );
         RAISE EXCEPTION 'expected failure';
       EXCEPTION WHEN OTHERS THEN
         GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_msg = MESSAGE_TEXT;
         IF v_state <> 'P0001' OR v_msg <> 'not_found' THEN
           RAISE EXCEPTION 'unexpected error state=% msg=%', v_state, v_msg;
         END IF;
       END $$;`,
      { paths, env },
    );
    expect(probe.stdout).not.toContain('unexpected error');
  }, 30_000);

  it('accepts seeded finalized evidence bytes after upgrade', async () => {
    const ok = await composeQuery(
      `SET ROLE agentdb_owner;
       SELECT core.lock_finalized_artifact(
         '${TENANT}'::uuid, '${FINAL_ARTIFACT}'::uuid, NULL
       )::text;`,
      { paths, env },
    );
    expect(ok.stdout).toContain(FINAL_ARTIFACT);
  }, 30_000);
});
