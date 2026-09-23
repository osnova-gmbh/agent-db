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
  acceptRunQuery,
  claimDispatch,
  paths,
  repoRoot,
  upgradePort,
  upgradeVerifyPort,
} from './worker-event-producers.helpers.ts';
import { RESULT_SHA } from './artifact-finalize-required.helpers.ts';
import { startWorkLineageStack } from './work-lineage-settlement-kind.helpers.ts';

const TARGET_PRE = '000076__case_task_event_producers';
const TARGET = '000077__worker_event_producers';
const SCHEMA_HEAD = '000138__mailbox_fenced_processing_admission';
const TENANT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WORKSPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const RUN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const WORK_ITEM = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ATTEMPT = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const EXECUTION = '11111111-1111-4111-8111-111111111111';
const TENANT_AUDIT = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const DISPATCH = '22222222-2222-4222-8222-222222222222';
const WORKER = '33333333-3333-4333-8333-333333333333';
const POOL = '44444444-4444-4444-8444-444444444444';
const INSTALL = '55555555-5555-4555-8555-555555555555';
const DEF = '66666666-6666-4666-8666-666666666666';
const VER = '77777777-7777-4777-8777-777777777777';
const DEP = '88888888-8888-4888-8888-888888888888';
const PUB = '99999999-9999-4999-8999-999999999999';
const LEGACY_EVENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01';
const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: UPGRADE_CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-ws1-worker-event-producers-upgrade',
  POSTGRES_HOST_PORT: String(upgradePort),
  AGENTDB_PG_VOLUME: 'agentdb_ws1_worker_event_producers_upgrade_pg',
  AGENTDB_PG_NETWORK: 'agentdb_ws1_worker_event_producers_upgrade_net',
};
const port = upgradePort;

async function migrateUpTo(targetIdentity: string) {
  const config = {
    host: '127.0.0.1',
    port,
    user: 'agentdb_migrator',
    password: UPGRADE_CANARY,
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

describe('worker event producers populated upgrade', () => {
  beforeAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
    await composeUp({ paths, env });
    for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
    for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
    await migrateUpTo(TARGET_PRE);
    await composeQuery(
      `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle, version)
       VALUES ('${TENANT}', 'worker-upgrade', 'Worker Upgrade', 'active', 1)
       ON CONFLICT (tenant_id) DO NOTHING;
       INSERT INTO core.workspaces (tenant_id, workspace_id, slug, display_name, is_default, lifecycle)
       VALUES ('${TENANT}', '${WORKSPACE}', 'default', 'Default', true, 'active')
       ON CONFLICT (tenant_id, workspace_id) DO NOTHING;
       INSERT INTO core.principals (principal_id, kind, status, display_name)
       VALUES ('${WORKER}', 'service', 'active', 'Upgrade Worker')
       ON CONFLICT (principal_id) DO NOTHING;
       INSERT INTO core.publishers (publisher_id, slug, display_name, status)
       VALUES ('${PUB}', 'upgrade-pub', 'Upgrade Pub', 'active')
       ON CONFLICT (publisher_id) DO NOTHING;
       INSERT INTO core.agent_definitions (definition_id, publisher_id, stable_key, display_name, status)
       VALUES ('${DEF}', '${PUB}', 'upgrade-agent', 'Upgrade Agent', 'active')
       ON CONFLICT (definition_id) DO NOTHING;
       INSERT INTO core.agent_versions (
         version_id, definition_id, version_label, executable_sha256, manifest_sha256, status
       ) VALUES (
         '${VER}', '${DEF}', '1.0.0', decode(repeat('ab', 32), 'hex'), decode(repeat('cd', 32), 'hex'), 'published'
       ) ON CONFLICT (version_id) DO NOTHING;
       INSERT INTO core.deployment_pools (
         pool_id, definition_id, version_id, name, status, executable_sha256, manifest_sha256
       ) VALUES (
         '${POOL}', '${DEF}', '${VER}', 'upgrade-pool', 'active',
         decode(repeat('ab', 32), 'hex'), decode(repeat('cd', 32), 'hex')
       ) ON CONFLICT (pool_id) DO NOTHING;
       INSERT INTO core.agent_installations (
         tenant_id, installation_id, definition_id, version_id, agent_principal_id, status,
         executable_sha256, manifest_sha256
       ) VALUES (
         '${TENANT}', '${INSTALL}', '${DEF}', '${VER}', '${WORKER}', 'active',
         decode(repeat('ab', 32), 'hex'), decode(repeat('cd', 32), 'hex')
       ) ON CONFLICT (tenant_id, installation_id) DO NOTHING;
       INSERT INTO core.agent_deployments (
         tenant_id, deployment_id, installation_id, definition_id, version_id, pool_id, status
       ) VALUES (
         '${TENANT}', '${DEP}', '${INSTALL}', '${DEF}', '${VER}',
         '${POOL}', 'active'
       ) ON CONFLICT (tenant_id, deployment_id) DO NOTHING;
       INSERT INTO core.pool_workers (pool_id, worker_id, principal_id, status)
       VALUES ('${POOL}', '${WORKER}', '${WORKER}', 'active')
       ON CONFLICT DO NOTHING;
       INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
       VALUES ('${TENANT}', '${TENANT_AUDIT}', 'tenant-audit', 0, decode(repeat('00', 32), 'hex'))
       ON CONFLICT (stream_id) DO NOTHING;
       INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
       VALUES ('${TENANT}', '${RUN}', 'run', 1, '${WORKSPACE}');
       INSERT INTO core.runs (
         tenant_id, run_id, workspace_id, installation_id, definition_id, version_id,
         deployment_id, pool_id, lifecycle, version
       ) VALUES (
         '${TENANT}', '${RUN}', '${WORKSPACE}', '${INSTALL}', '${DEF}', '${VER}',
         '${DEP}', '${POOL}', 'running', 1
       );
       INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
       VALUES ('${TENANT}', '${RUN}', 'run:${RUN}', 0, decode(repeat('00', 32), 'hex'));
       INSERT INTO core.work_items (
         tenant_id, work_item_id, parent_shape, run_id, lifecycle, generation,
         root_work_item_id, current_attempt_id
       ) VALUES (
         '${TENANT}', '${WORK_ITEM}', 'run', '${RUN}', 'claimed', 1,
         '${WORK_ITEM}', '${ATTEMPT}'
       );
       INSERT INTO core.queue_dispatches (
         tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle
       ) VALUES (
         '${TENANT}', '${DISPATCH}', '${WORK_ITEM}', 'agentdb.work',
         'agentdb-dispatch-${DISPATCH}', 1, 'published'
       );
       INSERT INTO core.work_attempts (
         tenant_id, attempt_id, work_item_id, dispatch_id, worker_principal_id,
         generation, token_hash, lease_expires_at, lifecycle
       ) VALUES (
         '${TENANT}', '${ATTEMPT}', '${WORK_ITEM}', '${DISPATCH}', '${WORKER}', 1,
         decode(repeat('ee', 32), 'hex'), clock_timestamp() + interval '1 hour', 'active'
       );
       INSERT INTO core.executions (
         tenant_id, execution_id, attempt_id, work_item_id, run_id, lifecycle
       ) VALUES ('${TENANT}', '${EXECUTION}', '${ATTEMPT}', '${WORK_ITEM}', '${RUN}', 'running');
       INSERT INTO core.events (
         tenant_id, event_id, type_key, type_version, actor_principal_id, effective_principal_id,
         occurred_at, accepted_at, correlation_id, payload, record_hash,
         classification, classification_registry_version, retention_registry_version,
         retention_profile_version
       ) VALUES (
         '${TENANT}', '${LEGACY_EVENT}', 'execution.started', 1,
         '${WORKER}', '${WORKER}', clock_timestamp(), clock_timestamp(),
         '${LEGACY_EVENT}',
         jsonb_build_object('executionId', '${EXECUTION}', 'legacy', true),
         decode(repeat('55', 32), 'hex'), 'internal', 1, 1, 1
       );`,
      { paths, env },
    );
    const streamBefore = await composeQuery(
      `SELECT count(*)::int AS n FROM core.event_streams WHERE stream_id = '${EXECUTION}';`,
      { paths, env },
    );
    expect(streamBefore.stdout).toMatch(/\b0\b/);
    await runCoreMigrations(
      repoRoot,
      {
        host: '127.0.0.1',
        port,
        user: 'agentdb_migrator',
        password: UPGRADE_CANARY,
        database: 'agentdb',
      },
      { mode: 'up' },
    );
  }, 300_000);

  afterAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('applies through 000077 over populated data and lands at schema head', async () => {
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
        WHERE tenant_id = '${TENANT}' AND type_key = 'execution.started'
          AND payload ->> 'executionId' = '${EXECUTION}';`,
      { paths, env },
    );
    expect(legacy.stdout).toMatch(/\b1\b/);
  }, 60_000);

  it('backfills execution streams at position zero during upgrade', async () => {
    const row = await composeQuery(
      `SELECT stream_key, current_position::int
         FROM core.event_streams
        WHERE tenant_id = '${TENANT}' AND stream_id = '${EXECUTION}';`,
      { paths, env },
    );
    expect(row.stdout).toContain(`execution:${EXECUTION}`);
    expect(row.stdout).toMatch(/\b0\b/);
  }, 60_000);

  it('writes execution.finished to the backfilled execution stream after upgrade', async () => {
    const client = new pg.Client({
      host: '127.0.0.1',
      port,
      user: 'agentdb_api',
      password: UPGRADE_CANARY,
      database: 'agentdb',
    });
    await client.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT core.begin_request('worker', NULL, $1::uuid, $2::uuid, $3::uuid)`,
        [WORKER, randomUUID(), randomUUID()],
      );
      await client.query(`SELECT core.cmd_finish_execution($1::uuid, 1, 'succeeded')`, [EXECUTION]);
      await client.query('COMMIT');
    } finally {
      await client.end();
    }
    const stream = await composeQuery(
      `SELECT stream_key, current_position::int
         FROM core.event_streams
        WHERE tenant_id = '${TENANT}' AND stream_id = '${EXECUTION}';`,
      { paths, env },
    );
    expect(stream.stdout).toContain(`execution:${EXECUTION}`);
    expect(stream.stdout).toMatch(/\b1\b/);
    const finished = await composeQuery(
      `SELECT e.type_key, se.position::int
         FROM core.events e
         JOIN core.event_stream_entries se
           ON se.tenant_id = e.tenant_id AND se.event_id = e.event_id
         JOIN core.event_streams es ON es.stream_id = se.stream_id
        WHERE e.tenant_id = '${TENANT}'
          AND e.type_key = 'execution.finished'
          AND e.payload ->> 'executionId' = '${EXECUTION}'
          AND es.stream_key = 'execution:${EXECUTION}';`,
      { paths, env },
    );
    expect(finished.stdout).toContain('execution.finished');
    expect(finished.stdout).toMatch(/\b1\b/);
    const links = await composeQuery(
      `SELECT role_name, object_id::text
         FROM core.event_objects eo
         JOIN core.events e ON e.event_id = eo.event_id
        WHERE e.tenant_id = '${TENANT}'
          AND e.type_key = 'execution.finished'
          AND e.payload ->> 'executionId' = '${EXECUTION}'
        ORDER BY role_name;`,
      { paths, env },
    );
    expect(links.stdout).toContain('subject');
    expect(links.stdout).toContain(RUN);
    const streams = await composeQuery(
      `SELECT es.stream_key
         FROM core.events e
         JOIN core.event_stream_entries se
           ON se.tenant_id = e.tenant_id AND se.event_id = e.event_id
         JOIN core.event_streams es ON es.stream_id = se.stream_id
        WHERE e.tenant_id = '${TENANT}'
          AND e.type_key = 'execution.finished'
          AND e.payload ->> 'executionId' = '${EXECUTION}'
        ORDER BY es.stream_key;`,
      { paths, env },
    );
    expect(streams.stdout).toContain('tenant-audit');
    expect(streams.stdout).toContain(`run:${RUN}`);
    expect(streams.stdout).toContain(`execution:${EXECUTION}`);
    const legacy = await composeQuery(
      `SELECT count(*)::int AS n FROM core.events
        WHERE tenant_id = '${TENANT}' AND type_key = 'execution.started'
          AND payload ->> 'executionId' = '${EXECUTION}';`,
      { paths, env },
    );
    expect(legacy.stdout).toMatch(/\b1\b/);
  }, 60_000);

  it('creates execution streams transactionally for new executions after upgrade', async () => {
    const stack = await startWorkLineageStack({
      project: 'agentdb-ws1-worker-event-producers-upgrade-verify',
      port: upgradeVerifyPort,
      adminPort: 18161,
    });
    try {
      const accepted = await acceptRunQuery(stack, 'post-upgrade-exec');
      expect(accepted.status).toBe(202);
      await stack.publishPending();
      const claim = await claimDispatch(
        stack,
        String(accepted.body['dispatchId']),
        'post-upgrade-claim',
      );
      expect(claim.status).toBe(201);
      const exec = await stack.post(
        `/v1/worker/attempts/${claim.body['attemptId']}/executions`,
        { generation: claim.body['generation'] },
        stack.workerAttempt(String(claim.body['token']), 'post-upgrade-start'),
      );
      expect(exec.status).toBe(201);
      const executionId = String(exec.body['executionId']);
      const stream = await stack.ownerQuery(
        `SELECT stream_key, current_position::int
           FROM core.event_streams
          WHERE stream_id = $1::uuid`,
        [executionId],
      );
      expect(String(stream.rows[0]?.['stream_key'])).toBe(`execution:${executionId}`);
      expect(Number(stream.rows[0]?.['current_position'])).toBe(1);
      await stack.post(
        `/v1/worker/executions/${executionId}/evidence`,
        { sha256: RESULT_SHA, generation: claim.body['generation'] },
        stack.workerAttempt(String(claim.body['token']), 'post-upgrade-evidence'),
      );
    } finally {
      await stack.stop().catch(() => undefined);
    }
  }, 120_000);
});
