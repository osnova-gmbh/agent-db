import { randomUUID } from 'node:crypto';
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
const port = 55490;
const CANARY = 'CANARY_work_lineage_upgrade_do_not_print';
const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-ws3-work-lineage-upgrade',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_ws3_work_lineage_upgrade_pg',
  AGENTDB_PG_NETWORK: 'agentdb_ws3_work_lineage_upgrade_net',
};
const TARGET_PRE = '000073__compiled_context_exact';
const TARGET = '000074__work_lineage_settlement_kind';
const TENANT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WORK = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const RUN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const DISPATCH = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ATTEMPT = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const GEN = '11111111-1111-4111-8111-111111111111';
const S1 = '22222222-2222-4222-8222-222222222222';
const S2 = '33333333-3333-4333-8333-333333333333';
const UNREL = '44444444-4444-4444-8444-444444444444';
const CASE = '55555555-5555-4555-8555-555555555555';
const TASK = '66666666-6666-4666-8666-666666666666';
const POOL = '77777777-7777-4777-8777-777777777777';
const CP_G = '88888888-8888-4888-8888-888888888888';
const CP_S1 = '99999999-9999-4999-8999-999999999999';
const ATT_G = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const ATT_S1 = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
const EXEC_G = 'cccccccc-dddd-4eee-8fff-000000000001';
const EXEC_S1 = 'dddddddd-eeee-4fff-8000-000000000002';
const DISP_G = 'eeeeeeee-ffff-4000-8000-000000000003';
const DISP_S1 = 'ffffffff-0000-4111-8111-000000000004';
const DISP_S2 = '00000000-1111-4222-8222-000000000005';
const PRINCIPAL = '33333333-3333-4333-8333-333333333333';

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

async function seedPre074SettledWork() {
  await composeQuery(
    `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle)
     VALUES ('${TENANT}', 'upgrade-a', 'Upgrade A', 'active') ON CONFLICT DO NOTHING;
     INSERT INTO core.workspaces (tenant_id, workspace_id, slug, display_name, lifecycle, is_default)
     VALUES ('${TENANT}', '${TENANT}', 'default', 'Default', 'active', true) ON CONFLICT DO NOTHING;
     INSERT INTO core.principals (principal_id, kind, status, display_name)
     VALUES ('${PRINCIPAL}', 'service', 'active', 'Upgrade Worker') ON CONFLICT DO NOTHING;
     INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
     VALUES ('${TENANT}', '${CASE}', 'case', 1, '${TENANT}') ON CONFLICT DO NOTHING;
     INSERT INTO core.cases (tenant_id, case_id, workspace_id, lifecycle, title)
     VALUES ('${TENANT}', '${CASE}', '${TENANT}', 'open', 'Upgrade Case') ON CONFLICT DO NOTHING;
     INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
     VALUES ('${TENANT}', '${TASK}', 'task', 1, '${TENANT}') ON CONFLICT DO NOTHING;
     INSERT INTO core.tasks (tenant_id, task_id, case_id, lifecycle, title)
     VALUES ('${TENANT}', '${TASK}', '${CASE}', 'ready', 'Upgrade Task') ON CONFLICT DO NOTHING;
     INSERT INTO core.work_items (
       tenant_id, work_item_id, parent_shape, case_id, task_id, pool_id, lifecycle, generation
     ) VALUES ('${TENANT}', '${WORK}', 'task', '${CASE}', '${TASK}', '${POOL}', 'settled', 1)
     ON CONFLICT DO NOTHING;
     INSERT INTO core.queue_dispatches (
       tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle
     ) VALUES (
       '${TENANT}', '${DISPATCH}', '${WORK}', 'agentdb.work', 'agentdb-dispatch-${DISPATCH}', 1, 'settled'
     ) ON CONFLICT DO NOTHING;
     INSERT INTO core.work_attempts (
       tenant_id, attempt_id, work_item_id, dispatch_id, worker_principal_id,
       generation, token_hash, lease_expires_at, lifecycle
     ) VALUES (
       '${TENANT}', '${ATTEMPT}', '${WORK}', '${DISPATCH}', '${PRINCIPAL}',
       1, decode('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', 'hex'), now() + interval '1 hour', 'succeeded'
     ) ON CONFLICT DO NOTHING;`,
    { paths, env },
  );
}

async function seedPre074ResumeChain() {
  await composeQuery(
    `INSERT INTO core.work_items (
       tenant_id, work_item_id, parent_shape, case_id, task_id, pool_id, lifecycle, generation
     ) VALUES ('${TENANT}', '${GEN}', 'task', '${CASE}', '${TASK}', '${POOL}', 'settled', 1);
     INSERT INTO core.queue_dispatches (
       tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle
     ) VALUES ('${TENANT}', '${DISP_G}', '${GEN}', 'agentdb.work', 'agentdb-dispatch-${DISP_G}', 1, 'settled');
     INSERT INTO core.work_attempts (
       tenant_id, attempt_id, work_item_id, dispatch_id, worker_principal_id,
       generation, token_hash, lease_expires_at, lifecycle
     ) VALUES (
       '${TENANT}', '${ATT_G}', '${GEN}', '${DISP_G}', '${PRINCIPAL}',
       1, decode('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', 'hex'),
       now() + interval '1 hour', 'succeeded'
     );
     INSERT INTO core.checkpoints (
       tenant_id, checkpoint_id, attempt_id, execution_id, payload, format_version
     ) VALUES (
       '${TENANT}', '${CP_G}', '${ATT_G}', '${EXEC_G}',
       '{"format":"agentdb.checkpoint.v1"}'::jsonb, 1
     );
     INSERT INTO core.work_items (
       tenant_id, work_item_id, parent_shape, case_id, task_id, pool_id, lifecycle, generation,
       resume_checkpoint_id
     ) VALUES (
       '${TENANT}', '${S1}', 'task', '${CASE}', '${TASK}', '${POOL}', 'parked', 2, '${CP_G}'
     );
     INSERT INTO core.queue_dispatches (
       tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle
     ) VALUES ('${TENANT}', '${DISP_S1}', '${S1}', 'agentdb.work', 'agentdb-dispatch-${DISP_S1}', 2, 'settled');
     INSERT INTO core.work_attempts (
       tenant_id, attempt_id, work_item_id, dispatch_id, worker_principal_id,
       generation, token_hash, lease_expires_at, lifecycle
     ) VALUES (
       '${TENANT}', '${ATT_S1}', '${S1}', '${DISP_S1}', '${PRINCIPAL}',
       2, decode('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', 'hex'),
       now() + interval '1 hour', 'parked'
     );
     INSERT INTO core.checkpoints (
       tenant_id, checkpoint_id, attempt_id, execution_id, payload, format_version
     ) VALUES (
       '${TENANT}', '${CP_S1}', '${ATT_S1}', '${EXEC_S1}',
       '{"format":"agentdb.checkpoint.v1"}'::jsonb, 1
     );
     INSERT INTO core.work_items (
       tenant_id, work_item_id, parent_shape, case_id, task_id, pool_id, lifecycle, generation,
       resume_checkpoint_id
     ) VALUES (
       '${TENANT}', '${S2}', 'task', '${CASE}', '${TASK}', '${POOL}', 'queued', 3, '${CP_S1}'
     );
     INSERT INTO core.queue_dispatches (
       tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle
     ) VALUES ('${TENANT}', '${DISP_S2}', '${S2}', 'agentdb.work', 'agentdb-dispatch-${DISP_S2}', 3, 'pending');
     INSERT INTO core.work_items (
       tenant_id, work_item_id, parent_shape, case_id, task_id, pool_id, lifecycle, generation
     ) VALUES ('${TENANT}', '${UNREL}', 'task', '${CASE}', '${TASK}', '${POOL}', 'queued', 1);`,
    { paths, env },
  );
}

describe('work lineage populated upgrade (WS3-T04)', () => {
  beforeAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
    await composeUp({ paths, env });
    for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
    for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
    await migrateUpTo(TARGET_PRE);
    await seedPre074SettledWork();
    await seedPre074ResumeChain();
    await migrateUpTo(TARGET);
  }, 240_000);

  afterAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('backfills genesis root=self and infers succeeded settlement from terminal attempt', async () => {
    const schema = await composeQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
      { paths, env },
    );
    expect(schema.stdout).toContain(TARGET);
    const row = await composeQuery(
      `SELECT root_work_item_id::text, supersedes_work_item_id::text, settlement_kind, lifecycle
         FROM core.work_items WHERE work_item_id = '${WORK}'::uuid;`,
      { paths, env },
    );
    expect(row.stdout).toContain(WORK);
    expect(row.stdout).toContain('succeeded');
    expect(row.stdout).toContain('settled');
    expect(row.stdout).not.toMatch(/\|[ \t]+[0-9a-f-]{36}/i);
  });

  it('reconstructs G→S1→S2 resume chain with shared root and exact supersedes', async () => {
    const genRow = await composeQuery(
      `SELECT root_work_item_id::text, supersedes_work_item_id::text
         FROM core.work_items WHERE work_item_id = '${GEN}'::uuid;`,
      { paths, env },
    );
    expect(genRow.stdout).toContain(GEN);
    const s1Row = await composeQuery(
      `SELECT root_work_item_id::text, supersedes_work_item_id::text
         FROM core.work_items WHERE work_item_id = '${S1}'::uuid;`,
      { paths, env },
    );
    expect(s1Row.stdout).toContain(GEN);
    const s2Row = await composeQuery(
      `SELECT root_work_item_id::text, supersedes_work_item_id::text
         FROM core.work_items WHERE work_item_id = '${S2}'::uuid;`,
      { paths, env },
    );
    expect(s2Row.stdout).toContain(GEN);
    expect(s2Row.stdout).toContain(S1);
    const unrelated = await composeQuery(
      `SELECT root_work_item_id::text, supersedes_work_item_id::text
         FROM core.work_items WHERE work_item_id = '${UNREL}'::uuid;`,
      { paths, env },
    );
    expect(unrelated.stdout).toContain(UNREL);
    expect(unrelated.stdout).not.toContain(GEN);
  });
});

describe('work lineage upgrade rejects ambiguous settled rows', () => {
  const rejectPort = 55491;
  const rejectEnv = {
    ...env,
    AGENTDB_COMPOSE_PROJECT: 'agentdb-ws3-work-lineage-upgrade-reject',
    POSTGRES_HOST_PORT: String(rejectPort),
    AGENTDB_PG_VOLUME: 'agentdb_ws3_work_lineage_upgrade_reject_pg',
    AGENTDB_PG_NETWORK: 'agentdb_ws3_work_lineage_upgrade_reject_net',
  };
  const ambiguousWork = randomUUID();

  beforeAll(async () => {
    await composeReset({ paths, env: rejectEnv }).catch(() => undefined);
    await composeUp({ paths, env: rejectEnv });
    for (const sql of provisionRoleStatements(rejectEnv)) {
      await composeQuery(sql, { paths, env: rejectEnv });
    }
    for (const sql of databaseHardenStatements())
      await composeQuery(sql, { paths, env: rejectEnv });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', {
      paths,
      env: rejectEnv,
    });
    const config = {
      host: '127.0.0.1',
      port: rejectPort,
      user: 'agentdb_migrator',
      password: CANARY,
      database: 'agentdb',
    };
    const lock = await acquireCoreMigrationLock(config);
    try {
      await ensureLedger(lock.client);
      const discovered = discoverCoreMigrations(repoRoot);
      const preIdx = discovered.findIndex((m) => m.identity === TARGET_PRE);
      const applied = await loadApplied(lock.client);
      await applyPending(lock.client, discovered.slice(0, preIdx + 1).slice(applied.length));
    } finally {
      await lock.release();
    }
    await composeQuery(
      `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle)
       VALUES ('${TENANT}', 'upgrade-reject', 'Reject', 'active') ON CONFLICT DO NOTHING;
       INSERT INTO core.workspaces (tenant_id, workspace_id, slug, display_name, lifecycle, is_default)
       VALUES ('${TENANT}', '${TENANT}', 'default', 'Default', 'active', true) ON CONFLICT DO NOTHING;
       INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
       VALUES ('${TENANT}', '${RUN}', 'case', 1, '${TENANT}') ON CONFLICT DO NOTHING;
       INSERT INTO core.cases (tenant_id, case_id, workspace_id, lifecycle, title)
       VALUES ('${TENANT}', '${RUN}', '${TENANT}', 'open', 'Reject Case') ON CONFLICT DO NOTHING;
       INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
       VALUES ('${TENANT}', '${DISPATCH}', 'task', 1, '${TENANT}') ON CONFLICT DO NOTHING;
       INSERT INTO core.tasks (tenant_id, task_id, case_id, lifecycle, title)
       VALUES ('${TENANT}', '${DISPATCH}', '${RUN}', 'ready', 'Reject Task') ON CONFLICT DO NOTHING;
       INSERT INTO core.work_items (
         tenant_id, work_item_id, parent_shape, case_id, task_id, lifecycle, generation
       ) VALUES ('${TENANT}', '${ambiguousWork}', 'task', '${RUN}', '${DISPATCH}', 'settled', 1);`,
      { paths, env: rejectEnv },
    );
  }, 240_000);

  afterAll(async () => {
    await composeReset({ paths, env: rejectEnv }).catch(() => undefined);
  }, 120_000);

  it('fails migration when settled rows lack inferrable settlement_kind', async () => {
    const config = {
      host: '127.0.0.1',
      port: rejectPort,
      user: 'agentdb_migrator',
      password: CANARY,
      database: 'agentdb',
    };
    const lock = await acquireCoreMigrationLock(config);
    try {
      await ensureLedger(lock.client);
      const discovered = discoverCoreMigrations(repoRoot);
      const targetIdx = discovered.findIndex((m) => m.identity === TARGET);
      const applied = await loadApplied(lock.client);
      await expect(
        applyPending(lock.client, discovered.slice(0, targetIdx + 1).slice(applied.length)),
      ).rejects.toThrow(/lack inferrable settlement_kind/);
    } finally {
      await lock.release();
    }
  });
});
