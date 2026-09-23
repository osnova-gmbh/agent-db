import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROLE_CANARY_ENV } from '../../packages/db-core/src/index.ts';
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
  UPGRADE_CANARY,
  paths,
  repoRoot,
  upgradeConflictPort,
  upgradePort,
} from './context-event-producers.helpers.ts';

const TARGET_PRE = '000077__worker_event_producers';
const TARGET = '000078__context_event_producers';
const SCHEMA_HEAD = '000138__mailbox_fenced_processing_admission';
const TENANT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const UPLOAD = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ARTIFACT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ITEM = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const MANIFEST = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const SNAPSHOT = '11111111-1111-4111-8111-111111111111';
const LEGACY_EVENT = '22222222-2222-4222-8222-222222222222';
const ACTOR = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SHA = 'a'.repeat(64);

function createStackEnv(port: number, suffix: string) {
  return {
    ...process.env,
    [ROLE_CANARY_ENV]: UPGRADE_CANARY,
    AGENTDB_COMPOSE_PROJECT: `agentdb-ws1-context-event-producers-upgrade-${suffix}`,
    POSTGRES_HOST_PORT: String(port),
    AGENTDB_PG_VOLUME: `agentdb_ws1_context_event_producers_upgrade_${suffix}_pg`,
    AGENTDB_PG_NETWORK: `agentdb_ws1_context_event_producers_upgrade_${suffix}_net`,
  };
}

function createUpgradeHelpers(port: number) {
  const migratorConfig = {
    host: '127.0.0.1' as const,
    port,
    user: 'agentdb_migrator' as const,
    password: UPGRADE_CANARY,
    database: 'agentdb' as const,
  };

  async function ownerQuery<T extends Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ) {
    const client = new pg.Client(migratorConfig);
    await client.connect();
    try {
      await client.query('SET ROLE agentdb_owner');
      return (await client.query<T>(sql, params)).rows;
    } finally {
      await client.end();
    }
  }

  async function migrateUpTo(targetIdentity: string) {
    const lock = await acquireCoreMigrationLock(migratorConfig);
    try {
      await ensureLedger(lock.client);
      const discovered = discoverCoreMigrations(repoRoot);
      const targetIdx = discovered.findIndex((m) => m.identity === targetIdentity);
      if (targetIdx < 0) throw new Error(`missing migration ${targetIdentity}`);
      await applyPending(
        lock.client,
        discovered.slice(0, targetIdx + 1).slice((await loadApplied(lock.client)).length),
      );
    } finally {
      await lock.release();
    }
  }

  return { ownerQuery, migrateUpTo, migratorConfig };
}

describe('context event producers populated upgrade', () => {
  const env = createStackEnv(upgradePort, 'populated');
  const { ownerQuery, migrateUpTo } = createUpgradeHelpers(upgradePort);

  beforeAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
    await composeUp({ paths, env });
    for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
    for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
    await migrateUpTo(TARGET_PRE);
    await composeQuery(
      `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle, version)
       VALUES ('${TENANT}', 'context-upgrade', 'Context Upgrade', 'active', 1)
       ON CONFLICT (tenant_id) DO NOTHING;
       INSERT INTO core.principals (principal_id, kind, status, display_name)
       VALUES ('${ACTOR}', 'user', 'active', 'Upgrade actor')
       ON CONFLICT (principal_id) DO NOTHING;
       INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
       VALUES ('${TENANT}', '${randomUUID()}', 'tenant-audit', 0, decode(repeat('00', 32), 'hex'))
       ON CONFLICT DO NOTHING;
       INSERT INTO core.artifact_uploads (
         tenant_id, upload_id, handle, sha256, byte_length, media_type, classification,
         classification_registry_version, generation, lifecycle, expires_at, finalized_at, artifact_id
       ) VALUES (
         '${TENANT}', '${UPLOAD}', 't/${TENANT}/u/${UPLOAD}/g/1', decode('${SHA}', 'hex'), 32,
         'application/octet-stream', 'internal', 1, 1, 'finalized', now() + interval '1 hour', now(), '${ARTIFACT}'
       );
       INSERT INTO core.artifacts (
         tenant_id, artifact_id, sha256, byte_length, media_type, classification, storage_uri,
         classification_registry_version
       ) VALUES (
         '${TENANT}', '${ARTIFACT}', decode('${SHA}', 'hex'), 32, 'application/octet-stream', 'internal',
         't/${TENANT}/u/${UPLOAD}/g/1', 1
       );
       INSERT INTO core.context_items (
         tenant_id, item_id, item_version, authority_class, provenance, classification,
         classification_registry_version, content, content_sha256, byte_length
       ) VALUES (
         '${TENANT}', '${ITEM}', 1, 'user_request', 'upgrade', 'internal', 1, 'legacy item',
         decode('${SHA}', 'hex'), 32
       );
       INSERT INTO core.context_manifests (
         tenant_id, manifest_id, max_classification, classification_registry_version,
         budget_bytes, budget_items, budget_tokens
       ) VALUES ('${TENANT}', '${MANIFEST}', 'internal', 1, 65536, 32, 8192);
       INSERT INTO core.compiled_context_snapshots (
         tenant_id, snapshot_id, manifest_id, rendered_sha256, rendered_byte_length, item_versions
       ) VALUES (
         '${TENANT}', '${SNAPSHOT}', '${MANIFEST}', decode('${SHA}', 'hex'), 32, '[]'::jsonb
       );
       INSERT INTO core.events (
         tenant_id, event_id, type_key, type_version, actor_principal_id, effective_principal_id,
         occurred_at, accepted_at, correlation_id, payload, record_hash, classification,
         classification_registry_version, retention_registry_version, retention_profile_version
       ) VALUES (
         '${TENANT}', '${LEGACY_EVENT}', 'context.item.created', 1,
         '${ACTOR}', '${ACTOR}',
         now(), now(), '${randomUUID()}', '{"itemId":"${ITEM}"}'::jsonb,
         decode(repeat('ab', 32), 'hex'), 'internal', 1, 1, 1
       );`,
      { paths, env },
    );
    await runCoreMigrations(repoRoot, createUpgradeHelpers(upgradePort).migratorConfig, {
      mode: 'up',
    });
  }, 300_000);

  afterAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('applies the current schema version after the populated upgrade', async () => {
    const schema = await composeQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
      { paths, env },
    );
    expect(schema.stdout).toContain(SCHEMA_HEAD);
  }, 60_000);

  it('backfills resource objects with null workspace and preserves legacy events', async () => {
    const rows = await ownerQuery<{
      type_key: string;
      type_version: number;
      tenant_scoped: boolean;
      n: number;
    }>(
      `SELECT type_key, type_version, workspace_id IS NULL AS tenant_scoped, count(*)::int AS n
         FROM core.objects
        WHERE tenant_id = $1::uuid
          AND object_id = ANY($2::uuid[])
        GROUP BY type_key, type_version, tenant_scoped
        ORDER BY type_key`,
      [TENANT, [UPLOAD, ARTIFACT, ITEM, MANIFEST, SNAPSHOT]],
    );
    expect(rows).toEqual([
      { type_key: 'artifact', type_version: 1, tenant_scoped: true, n: 1 },
      { type_key: 'artifact_upload', type_version: 1, tenant_scoped: true, n: 1 },
      { type_key: 'compiled_context_snapshot', type_version: 1, tenant_scoped: true, n: 1 },
      { type_key: 'context_item', type_version: 1, tenant_scoped: true, n: 1 },
      { type_key: 'context_manifest', type_version: 1, tenant_scoped: true, n: 1 },
    ]);
    const legacy = await ownerQuery<{ n: number }>(
      `SELECT count(*)::int AS n FROM core.events WHERE event_id = $1::uuid`,
      [LEGACY_EVENT],
    );
    expect(legacy[0]?.n).toBe(1);
  }, 60_000);
});

describe('context event producers upgrade conflict', () => {
  const env = createStackEnv(upgradeConflictPort, 'conflict');
  const { ownerQuery, migrateUpTo, migratorConfig } = createUpgradeHelpers(upgradeConflictPort);

  beforeAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
    await composeUp({ paths, env });
    for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
    for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
    await migrateUpTo(TARGET_PRE);
    await composeQuery(
      `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle, version)
       VALUES ('${TENANT}', 'context-upgrade-conflict', 'Conflict', 'active', 1)
       ON CONFLICT (tenant_id) DO NOTHING;
       INSERT INTO core.artifact_uploads (
         tenant_id, upload_id, handle, sha256, byte_length, media_type, classification,
         classification_registry_version, generation, lifecycle, expires_at
       ) VALUES (
         '${TENANT}', '${UPLOAD}', 't/${TENANT}/u/${UPLOAD}/g/1', decode('${SHA}', 'hex'), 32,
         'application/octet-stream', 'internal', 1, 1, 'allocated', now() + interval '1 hour'
       );
       INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
       VALUES ('${TENANT}', '${UPLOAD}', 'case', 1, NULL);`,
      { paths, env },
    );
  }, 300_000);

  afterAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('fails migration with P0001 and leaves no partial backfill on object type conflict', async () => {
    const beforeObjects = Number(
      (
        await ownerQuery<{ n: number }>(
          `SELECT count(*)::int AS n FROM core.objects WHERE tenant_id = $1::uuid`,
          [TENANT],
        )
      )[0]?.n,
    );
    await expect(runCoreMigrations(repoRoot, migratorConfig, { mode: 'up' })).rejects.toThrow(
      /backfill conflict: artifact_upload/,
    );
    const afterObjects = Number(
      (
        await ownerQuery<{ n: number }>(
          `SELECT count(*)::int AS n FROM core.objects
            WHERE tenant_id = $1::uuid AND object_id = $2::uuid AND type_key = 'artifact_upload'`,
          [TENANT, UPLOAD],
        )
      )[0]?.n,
    );
    const totalObjects = Number(
      (
        await ownerQuery<{ n: number }>(
          `SELECT count(*)::int AS n FROM core.objects WHERE tenant_id = $1::uuid`,
          [TENANT],
        )
      )[0]?.n,
    );
    expect(afterObjects).toBe(0);
    expect(totalObjects).toBe(beforeObjects);
    const schema = await composeQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
      { paths, env },
    );
    expect(schema.stdout).toContain(TARGET_PRE);
    expect(schema.stdout).not.toContain(TARGET);
  }, 120_000);
});
