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
import { EVIDENCE_SHA } from './artifact-finalize-required.helpers.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const port = 55493;
const CANARY = 'CANARY_claim_materialization_upgrade_do_not_print';
const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-ws3-claim-materialization-upgrade',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_ws3_claim_materialization_upgrade_pg',
  AGENTDB_PG_NETWORK: 'agentdb_ws3_claim_materialization_upgrade_net',
};
const TARGET_PRE = '000074__work_lineage_settlement_kind';
const TARGET = '000075__claim_materialization';
const TENANT = '11111111-1111-4111-8111-111111111111';
const WORK = '22222222-2222-4222-8222-222222222222';
const RUN = '33333333-3333-4333-8333-333333333333';
const DISPATCH = '44444444-4444-4444-8444-444444444444';
const ARTIFACT = '55555555-5555-4555-8555-555555555555';
const UPLOAD = '66666666-6666-4666-8666-666666666666';
const PUB = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const POOL = '77777777-7777-4777-8777-777777777777';
const WORKER = '77777777-7777-4777-8777-777777777778';
const INSTALL = '88888888-8888-4888-8888-888888888888';
const DEF = '99999999-9999-4999-8999-999999999999';
const VER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DEP = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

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

async function seedQueuedRunWork() {
  const handle = `t/${TENANT}/u/${UPLOAD}/g/1`;
  const execSha = 'a'.repeat(64);
  const manifestSha = 'b'.repeat(64);
  await composeQuery(
    `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle)
     VALUES ('${TENANT}', 'upgrade-claim', 'Upgrade Claim', 'active') ON CONFLICT DO NOTHING;
     INSERT INTO core.workspaces (tenant_id, workspace_id, slug, display_name, lifecycle, is_default)
     VALUES ('${TENANT}', '${TENANT}', 'default', 'Default', 'active', true) ON CONFLICT DO NOTHING;
     INSERT INTO core.principals (principal_id, kind, display_name, status)
     VALUES ('${WORKER}', 'service', 'Worker', 'active') ON CONFLICT DO NOTHING;
     INSERT INTO core.publishers (publisher_id, slug, display_name, status)
     VALUES ('${PUB}', 'osnova', 'Osnova', 'active') ON CONFLICT DO NOTHING;
     INSERT INTO core.agent_definitions (definition_id, publisher_id, stable_key, display_name, status)
     VALUES ('${DEF}', '${PUB}', 'researcher', 'Researcher', 'active') ON CONFLICT DO NOTHING;
     INSERT INTO core.agent_versions (
       version_id, definition_id, version_label, executable_sha256, manifest_sha256, status
     ) VALUES (
       '${VER}', '${DEF}', '1.0.0', decode('${execSha}', 'hex'), decode('${manifestSha}', 'hex'), 'published'
     ) ON CONFLICT DO NOTHING;
     INSERT INTO core.deployment_pools (
       pool_id, definition_id, version_id, name, executable_sha256, manifest_sha256, status
     ) VALUES (
       '${POOL}', '${DEF}', '${VER}', 'default', decode('${execSha}', 'hex'), decode('${manifestSha}', 'hex'), 'active'
     ) ON CONFLICT DO NOTHING;
     INSERT INTO core.pool_workers (pool_id, worker_id, principal_id, status)
     VALUES ('${POOL}', '${WORKER}', '${WORKER}', 'active') ON CONFLICT DO NOTHING;
     INSERT INTO core.agent_installations (
       tenant_id, installation_id, definition_id, version_id, agent_principal_id,
       executable_sha256, manifest_sha256, status
     ) VALUES (
       '${TENANT}', '${INSTALL}', '${DEF}', '${VER}', '${WORKER}',
       decode('${execSha}', 'hex'), decode('${manifestSha}', 'hex'), 'active'
     ) ON CONFLICT DO NOTHING;
     INSERT INTO core.agent_deployments (
       tenant_id, deployment_id, installation_id, pool_id, definition_id, version_id, status
     ) VALUES (
       '${TENANT}', '${DEP}', '${INSTALL}', '${POOL}', '${DEF}', '${VER}', 'active'
     ) ON CONFLICT DO NOTHING;
     INSERT INTO core.artifacts (
       tenant_id, artifact_id, sha256, byte_length, media_type, classification,
       storage_uri, classification_registry_version
     ) VALUES (
       '${TENANT}', '${ARTIFACT}', decode('${EVIDENCE_SHA}', 'hex'), 32,
       'application/octet-stream', 'internal', '${handle}', 1
     ) ON CONFLICT DO NOTHING;
     INSERT INTO core.artifact_uploads (
       tenant_id, upload_id, artifact_id, handle, sha256, byte_length, media_type,
       classification, classification_registry_version, generation, lifecycle,
       expires_at, finalized_at
     ) VALUES (
       '${TENANT}', '${UPLOAD}', '${ARTIFACT}', '${handle}', decode('${EVIDENCE_SHA}', 'hex'),
       32, 'application/octet-stream', 'internal', 1, 1, 'finalized',
       clock_timestamp() + interval '15 minutes', clock_timestamp()
     ) ON CONFLICT DO NOTHING;
     INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
     VALUES ('${TENANT}', '${RUN}', 'run', 1, '${TENANT}') ON CONFLICT DO NOTHING;
     INSERT INTO core.runs (
       tenant_id, run_id, workspace_id, installation_id, definition_id, version_id,
       deployment_id, pool_id, lifecycle, input_artifact_id
     ) VALUES (
       '${TENANT}', '${RUN}', '${TENANT}', '${INSTALL}', '${DEF}', '${VER}',
       '${DEP}', '${POOL}', 'queued', '${ARTIFACT}'
     ) ON CONFLICT DO NOTHING;
     SELECT core.create_work_with_dispatch(
       '${TENANT}'::uuid, '${WORK}'::uuid, '${DISPATCH}'::uuid, 'run', '${RUN}'::uuid,
       NULL, NULL, '${POOL}'::uuid, 1, '${WORK}'::uuid,
       NULL, NULL, NULL, NULL, '{}'::jsonb, NULL
     );`,
    { paths, env },
  );
}

describe('claim materialization populated upgrade (WS3-T02)', () => {
  beforeAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
    await composeUp({ paths, env });
    for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
    for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
    await migrateUpTo(TARGET_PRE);
    await seedQueuedRunWork();
    await migrateUpTo(TARGET);
  }, 240_000);

  afterAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('installs claim materialization helpers and assembles authorized resources post-upgrade', async () => {
    const schema = await composeQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
      { paths, env },
    );
    expect(schema.stdout).toContain(TARGET);
    const fn = await composeQuery(
      `SELECT proname FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'core' AND proname = 'claim_assemble_resource';`,
      { paths, env },
    );
    expect(fn.stdout).toContain('claim_assemble_resource');
    const assembled = await composeQuery(
      `SELECT core.claim_assemble_resource(
         w.tenant_id, w, d, gen_random_uuid(), w.generation,
         repeat('ab', 32), core.now() + interval '15 minutes'
       ) ->> 'contractVersion' AS contract_version
         FROM core.work_items w
         JOIN core.queue_dispatches d ON d.work_item_id = w.work_item_id
        WHERE w.work_item_id = '${WORK}'::uuid;`,
      { paths, env },
    );
    expect(assembled.stdout).toContain('agentdb.claim-resource.v2');
    const release = await composeQuery(
      `SELECT core.claim_release_compatibility() ->> 'claimPayloadVersion' AS v;`,
      { paths, env },
    );
    expect(release.stdout).toContain('2');
  });
});
