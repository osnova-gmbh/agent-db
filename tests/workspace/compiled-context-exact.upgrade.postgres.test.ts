import { createHash } from 'node:crypto';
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
import { TENANT_A } from './compiled-context-exact.helpers.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const port = 55487;
const CANARY = 'CANARY_compiled_context_exact_upgrade_do_not_print';
const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-ws5-compiled-context-exact-upgrade',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_ws5_compiled_context_exact_upgrade_pg',
  AGENTDB_PG_NETWORK: 'agentdb_ws5_compiled_context_exact_upgrade_net',
};
const TARGET_PRE = '000072__artifact_finalize_required';
const SCHEMA_HEAD = '000167__invoice_database_governance_release';
const LEGACY_SNAPSHOT = '88888888-8888-4888-8888-888888888888';
const LEGACY_MANIFEST = '99999999-9999-4999-8999-999999999999';
const LEGACY_ITEM = 'aaaa0000-0000-4000-8000-000000000001';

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

async function seedPre073Snapshot() {
  const rendered = 'legacy-inline-bytes';
  const digest = createHash('sha256').update(rendered, 'utf8').digest('hex');
  const versions = JSON.stringify([
    {
      itemId: LEGACY_ITEM,
      itemVersion: 1,
      authorityClass: 'evidence',
      sha256: digest,
    },
  ]);
  await composeQuery(
    `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle)
     VALUES ('${TENANT_A}', 'upgrade-a', 'Upgrade A', 'active')
     ON CONFLICT (tenant_id) DO NOTHING;
     INSERT INTO core.context_manifests (
       tenant_id, manifest_id, max_classification, classification_registry_version,
       budget_bytes, budget_items, budget_tokens
     ) VALUES ('${TENANT_A}', '${LEGACY_MANIFEST}', 'internal', 1, 65536, 32, 8192);
     INSERT INTO core.context_items (
       tenant_id, item_id, item_version, authority_class, provenance, classification,
       classification_registry_version, content, content_sha256, byte_length
     ) VALUES (
       '${TENANT_A}', '${LEGACY_ITEM}', 1, 'evidence', 'legacy', 'internal', 1,
       '${rendered}', decode('${digest}', 'hex'), ${Buffer.byteLength(rendered, 'utf8')}
     );
     INSERT INTO core.context_manifest_items (
       tenant_id, manifest_id, position, item_id, item_version, authority_class
     ) VALUES ('${TENANT_A}', '${LEGACY_MANIFEST}', 1, '${LEGACY_ITEM}', 1, 'evidence');
     INSERT INTO core.compiled_context_snapshots (
       tenant_id, snapshot_id, manifest_id, rendered_sha256, rendered_byte_length, item_versions
     ) VALUES (
       '${TENANT_A}', '${LEGACY_SNAPSHOT}', '${LEGACY_MANIFEST}',
       decode('${digest}', 'hex'), ${Buffer.byteLength(rendered, 'utf8')}, '${versions}'::jsonb
     );`,
    { paths, env },
  );
}

describe('compiled context exact populated upgrade', () => {
  beforeAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
    await composeUp({ paths, env });
    for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
    for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
    await migrateUpTo(TARGET_PRE);
    await seedPre073Snapshot();
    await runCoreMigrations(
      repoRoot,
      { host: '127.0.0.1', port, user: 'agentdb_migrator', password: CANARY, database: 'agentdb' },
      { mode: 'up' },
    );
  }, 240_000);

  afterAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('migrates populated context snapshots through the current schema head', async () => {
    const schema = await composeQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
      { paths, env },
    );
    expect(schema.stdout).toContain(SCHEMA_HEAD);
    const legacy = await composeQuery(
      `SELECT rendered_artifact_id::text AS artifact_id, token_count::text AS token_count
         FROM core.compiled_context_snapshots
        WHERE snapshot_id = '${LEGACY_SNAPSHOT}'::uuid;`,
      { paths, env },
    );
    expect(legacy.stdout).toContain('| 0');
    expect(legacy.stdout).toContain('artifact_id');
  }, 60_000);

  it('keeps validation helpers internal without runtime execute grants', async () => {
    const grants = await composeQuery(
      `SELECT count(*)::int AS n FROM information_schema.routine_privileges
        WHERE routine_schema = 'core'
          AND routine_name IN (
            'assert_compiled_exact_payload', 'require_exact_compiled_snapshot',
            'assert_compiled_manifest_item_versions', 'assert_jsonb_int_range'
          )
          AND privilege_type = 'EXECUTE'
          AND grantee IN ('agentdb_api', 'agentdb_coordinator', 'PUBLIC');`,
      { paths, env },
    );
    expect(grants.stdout).toMatch(/\b0\b/);
  }, 30_000);

  it('rejects legacy snapshots via require_exact_compiled_snapshot after upgrade', async () => {
    const probe = await composeQuery(
      `DO $$
       DECLARE v_state text; v_msg text;
       BEGIN
         PERFORM core.require_exact_compiled_snapshot(
           '${TENANT_A}'::uuid, '${LEGACY_SNAPSHOT}'::uuid
         );
         RAISE EXCEPTION 'expected failure';
       EXCEPTION WHEN OTHERS THEN
         GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_msg = MESSAGE_TEXT;
         IF v_state <> 'P0001' OR v_msg <> 'validation_failed' THEN
           RAISE EXCEPTION 'unexpected error state=% msg=%', v_state, v_msg;
         END IF;
       END $$;`,
      { paths, env },
    );
    expect(probe.stdout).not.toContain('unexpected error');
  }, 30_000);
});
