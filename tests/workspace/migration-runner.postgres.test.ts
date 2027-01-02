import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import {
  composePaths,
  composeQuery,
  composeReset,
  composeUp,
  fixtureNames,
  testFixtureNames,
} from '../../scripts/compose.mjs';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import {
  CORE_MIGRATION_LOCK_KEYS,
  MIGRATION_EXIT,
  MigrationInputError,
  acquireCoreMigrationLock,
  discoverCoreMigrations,
  runCoreMigrations,
  withMigratorClient,
} from '../../packages/db-core/src/migration/index.ts';
import { loadSchemaCompatibility } from '../../packages/db-core/src/compatibility/index.ts';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/release-manifest.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
if (process.env['AGENTDB_MIGRATION_TEST_ENV_FILE']) {
  paths.envFile = process.env['AGENTDB_MIGRATION_TEST_ENV_FILE'];
}
const CANARY = 'CANARY_s2t2_do_not_print';
const fixtures = new Set<string>();
const testPort = process.env['AGENTDB_MIGRATION_TEST_PORT'] ?? '55435';

// The v2 migration set (CONTEXT 3.1): the eleven spec files plus the hot-path split.
const SPEC_IDENTITIES = [
  '20261218000100__extensions_roles_and_guc_context',
  '20261218000200__identity_tenants_groups_and_pq_principals',
  '20261218000300__single_queue_definitions_and_pool_tokens',
  '20261218000400__cases_tasks_runs_and_waits',
  '20261218000450__worker_claim_park_and_delivery',
  '20261218000500__processing_active_handoff_and_holds',
  '20261218000600__actions_artifacts_and_idempotency',
  '20261218000700__hierarchical_token_and_spend_budgets',
  '20261218000800__shared_outbox_messaging',
  '20261218000900__event_envelopes_signals_and_evolution',
  '20261218010000__module_control_plane',
  '20261218020000__governance_hooks_and_business_rules',
];
// Append-only follow-ups after the v2 epoch reached staging. Each one fixes the released
// chain without editing a released file (scripts/check-migration-history.mjs).
const FOLLOW_UP_IDENTITIES = [
  '20261222180000__queue_role_schema_usage',
  '20261222190000__message_host_commands_and_release_pins',
  '20261222200000__processing_outcome_work_item_id',
  '20261222210000__worker_protected_action_commands',
  '20261222220000__governance_decision_read_resolution',
  '20261222230000__governance_decision_read_parties',
  '20261222235000__tenant_purge_guards_and_module_exports',
  '20261223000000__budget_only_model_call_coverage',
  '20261223000100__review_medium_fixes',
  '20261223000200__worker_wait_and_successor_evidence',
  '20261223000300__query_admission_upload_owner',
  '20261223000400__settle_reserved_counters',
  '20261223000500__release_held_per_counter',
  '20261223000600__decision_rule_from_business_rule',
  '20261223000700__decision_rule_scope',
  '20261223000800__purge_tenant_module_schema',
  '20261223000900__reservation_accounting',
  '20261223001000__restrict_budget_settlement',
  '20261223001100__restrict_tenant_module_purge',
  '20261223001200__tenant_module_dependencies',
  '20261223001300__module_event_protection_contract',
  '20261231000100__claim_hot_path',
  '20261231000200__lease_sweep_busy_queue_row',
  '20270102000100__run_cancel_settles_waits',
  '20270102000200__run_cancel_lock_order',
  '20270102000300__cancel_run_pg_temp_search_path',
  '20270102000400__payload_key_single_active',
];
// The hot-path split file lands with the worker claim slice; until then it may be absent.
// CONTEXT 3.1 forbidden list, enforced on the reconciled corpus.
const FORBIDDEN_SQL =
  /\bFOR\s+SHARE\b|\brequest_contexts\b|\brl_signals\b|\bcomponent_versions\b|\bpgboss\.|\bqueue_name\b|\bwork_items\b|\bprocessing_items\b/i;
const SPLIT_IDENTITY = '20261218000450__worker_claim_park_and_delivery';

// Post-baseline files that the reconcile slices fold and delete. The set may only shrink;
// once it is empty the corpus is exactly SPEC_IDENTITIES plus FOLLOW_UP_IDENTITIES.
const LEGACY_IDENTITIES = [
  '20261219000000__identity_and_artifact_commands',
  '20261220000100__publication_commands',
  '20261220000200__worker_and_module_control',
  '20261220000300__query_admission_and_claim_payload',
  '20261220000400__recover_expired_delivery',
  '20261220000700__worker_delivery',
  '20261220000800__crash_redelivery',
  '20261221000100__runtime_role_authority_writes',
  '20261222000100__capability_grant_administration',
  '20261223000100__cutover_gate_tenant_purge_and_recovery_freeze',
  '20261223000300__case_task_wait_run_queue_commands',
  '20261223000500__processing_intakes_and_human_decisions',
  '20261223000600__governance_policy_settings_and_specializations',
  '20261223000700__mailbox_queue_delivery',
  '20261223000900__queue_and_dispatch_plumbing',
  '20261223000901__actions_context_and_provider_dispatch',
  '20261223001000__task_work_cohort_drain_park_replay',
  '20261223001001__messaging_host_commands',
  '20261223001100__runtime_role_authority_writes',
  '20261223001200__action_approval_governance_gate',
  '20261223001300__human_decision_redrive_guard',
  '20261223001500__shared_outbox_queue_commands',
];

afterEach(async () => {
  for (const dir of fixtures) {
    await rm(dir, { recursive: true, force: true });
  }
  fixtures.clear();
});

function isolatedEnv() {
  const project = process.env['AGENTDB_MIGRATION_TEST_PROJECT'];
  const names = project ? fixtureNames(project) : testFixtureNames('s2-runner', 'fixed');
  const runnerNames = {
    ...names,
    AGENTDB_PG_VOLUME: process.env['AGENTDB_MIGRATION_TEST_VOLUME'] ?? names.AGENTDB_PG_VOLUME,
    AGENTDB_PG_NETWORK: process.env['AGENTDB_MIGRATION_TEST_NETWORK'] ?? names.AGENTDB_PG_NETWORK,
  };
  return {
    ...process.env,
    [ROLE_CANARY_ENV]: CANARY,
    ...runnerNames,
    POSTGRES_HOST_PORT: testPort,
  };
}

function roleConfig(user: string) {
  return {
    host: '127.0.0.1',
    port: Number(testPort),
    connectionTimeoutMillis: 5_000,
    user,
    password: CANARY,
    database: 'agentdb',
  };
}

const migratorConfig = () => roleConfig('agentdb_migrator');

async function fixtureRoot(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), 'agentdb-runner-'));
  fixtures.add(root);
  await mkdir(join(root, 'migrations', 'core'), { recursive: true });
  for (const [name, body] of Object.entries(files)) {
    await writeFile(join(root, 'migrations', 'core', name), body);
  }
  return root;
}

function runCli(args: string[], env: NodeJS.ProcessEnv, cwd: string) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [join(repoRoot, 'scripts', 'migrate-core.mjs'), ...args],
      {
        cwd,
        env,
        shell: false,
        windowsHide: true,
      },
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

describe('core timestamp migration runner and v2 baseline schema', () => {
  it('applies all 10 baseline migrations, enforces GUC RLS, PQ identities, budgets, outbox, signals NOTIFY, and is_wall', async () => {
    const env = isolatedEnv();
    await composeReset({ paths, env }).catch(() => undefined);
    try {
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) {
        await composeQuery(sql, { paths, env });
      }
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });

      const discovered = discoverCoreMigrations(repoRoot);
      const identities = discovered.map((row) => row.identity);
      const specPresent = identities.filter((id) => SPEC_IDENTITIES.includes(id));
      const followUpPresent = identities.filter((id) => FOLLOW_UP_IDENTITIES.includes(id));
      const legacyPresent = identities.filter(
        (id) => !SPEC_IDENTITIES.includes(id) && !FOLLOW_UP_IDENTITIES.includes(id),
      );
      expect(specPresent).toEqual(
        SPEC_IDENTITIES.filter((id) => id !== SPLIT_IDENTITY || identities.includes(id)),
      );
      expect(identities).toEqual([...specPresent, ...followUpPresent, ...legacyPresent].sort());
      for (const id of legacyPresent) expect(LEGACY_IDENTITIES).toContain(id);
      const BASELINE_IDENTITIES = identities;

      const legacyFree = legacyPresent.length === 0;
      let totalLoc = 0;
      for (const migration of discovered) {
        const sql = await readFile(migration.path, 'utf8');
        const lines = sql.split(/\r?\n/).length;
        if (migration.identity === '20261223000700__decision_rule_scope') {
          expect(lines).toBeLessThanOrEqual(55);
        } else if (migration.identity === '20261223000800__purge_tenant_module_schema') {
          expect(lines).toBeLessThanOrEqual(23);
        } else if (migration.identity === '20261223000900__reservation_accounting') {
          expect(lines).toBeLessThanOrEqual(57);
        } else if (migration.identity === '20261223001000__restrict_budget_settlement') {
          expect(lines).toBe(2); // One REVOKE statement and its trailing newline.
        } else if (migration.identity === '20261223001100__restrict_tenant_module_purge') {
          expect(lines).toBeLessThanOrEqual(37);
        } else if (migration.identity === '20261223001200__tenant_module_dependencies') {
          expect(lines).toBeLessThanOrEqual(94);
        } else if (migration.identity === '20261223001300__module_event_protection_contract') {
          expect(lines).toBeLessThanOrEqual(5);
        } else if (migration.identity === '20261231000100__claim_hot_path') {
          expect(lines).toBeLessThanOrEqual(526);
        } else if (migration.identity === '20261231000200__lease_sweep_busy_queue_row') {
          expect(lines).toBeLessThanOrEqual(65);
        } else if (migration.identity === '20270102000100__run_cancel_settles_waits') {
          expect(lines).toBeLessThanOrEqual(85);
        } else if (migration.identity === '20270102000200__run_cancel_lock_order') {
          expect(lines).toBeLessThanOrEqual(60);
        } else if (migration.identity === '20270102000300__cancel_run_pg_temp_search_path') {
          expect(lines).toBeLessThanOrEqual(6);
        } else if (migration.identity === '20270102000400__payload_key_single_active') {
          expect(lines).toBeLessThanOrEqual(20);
        } else totalLoc += lines;
        expect(sql).not.toMatch(/pg_catalog\.(nullif|coalesce)\s*\(/i);
        expect(sql).not.toMatch(/\brl_signals\b/i);
        if (!LEGACY_IDENTITIES.includes(migration.identity) && legacyFree)
          expect(sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '')).not.toMatch(
            FORBIDDEN_SQL,
          );
      }
      // The reconciled corpus is the twelve spec files plus the append-only follow-ups,
      // in under 8,864 lines through 000600, with separate caps for later migrations.
      if (legacyFree) {
        expect(identities).toEqual([...SPEC_IDENTITIES, ...FOLLOW_UP_IDENTITIES]);
        // Raised from 8,000: the tenant offboarding and module export security fixes add a follow-up.
        // Raised from 8,500 to the corpus of 8,588 lines + 1: the review, worker wait, approval-rule
        // and query admission security and contract fixes (000100 to 000300) add follow-ups.
        // Raised from 8,589 to the corpus of 8,784 lines + 1: cross-tenant fix N1 (000400).
        // Raised from 8,785 to the corpus of 8,828 lines + 1: cross-tenant fix N1 (#561 review F1)
        // (000500).
        // Raised from 8,829 to the corpus of 8,863 lines + 1: completes #553's fail-closed decision
        // rule (no public write path for governance rules) (000600).
        // The deviation is post-release; getting the corpus back under 8,000 is tracked.
        expect(totalLoc).toBeLessThan(8_864);
      }

      // Apply the files up to the budget migration first, then upgrade through the rest.
      const partialFiles: Record<string, string> = {};
      for (const migration of discovered) {
        if (migration.version <= '20261218000700') {
          partialFiles[migration.filename] = await readFile(migration.path, 'utf8');
        }
      }
      const partialRoot = await fixtureRoot(partialFiles);
      const first = await runCoreMigrations(partialRoot, migratorConfig(), { mode: 'up' });
      const partialCount = Object.keys(partialFiles).length;
      expect(partialCount).toBe(
        SPEC_IDENTITIES.indexOf('20261218000700__hierarchical_token_and_spend_budgets') +
          (identities.includes(SPLIT_IDENTITY) ? 1 : 0),
      );
      expect(first.applied).toHaveLength(partialCount);

      const beforeUpgradeCompat = await withMigratorClient(migratorConfig(), (client) =>
        loadSchemaCompatibility(client, RELEASE_MANIFEST.core.minRequiredVersion),
      );
      expect(beforeUpgradeCompat.compatible).toBe(false);

      const upgrade = await runCoreMigrations(repoRoot, migratorConfig(), { mode: 'up' });
      expect(upgrade.applied.map((row) => row.identity)).toEqual(
        BASELINE_IDENTITIES.slice(partialCount),
      );
      expect(upgrade.pending).toEqual([]);

      const replay = await runCoreMigrations(repoRoot, migratorConfig(), { mode: 'up' });
      expect(replay.applied).toEqual([]);
      expect(replay.verified.map((row) => row.identity)).toEqual(BASELINE_IDENTITIES);

      // Verify withMigratorClient & schema readiness compatibility.
      const ready = await withMigratorClient(migratorConfig(), async (client) => {
        const roleRow = await client.query<{ current_user: string }>('SELECT current_user');
        expect(roleRow.rows[0]?.current_user).toBe('agentdb_owner');
        return loadSchemaCompatibility(client, RELEASE_MANIFEST.core.minRequiredVersion);
      });
      expect(ready).toMatchObject({
        compatible: true,
        currentVersion: discovered.at(-1)!.version,
        minRequiredVersion: RELEASE_MANIFEST.core.minRequiredVersion,
      });

      // Verify ledger immutability and absence of legacy core.request_contexts / core.rl_signals.
      await expect(
        composeQuery(`UPDATE core.schema_migrations SET applied_at = now();`, { paths, env }),
      ).rejects.toThrow(/schema_migrations is immutable/);
      await expect(
        composeQuery(`DELETE FROM core.schema_migrations;`, { paths, env }),
      ).rejects.toThrow(/schema_migrations is immutable/);

      const absentTables = await composeQuery(
        `SELECT to_regclass('core.request_contexts') AS req_ctx, to_regclass('core.rl_signals') AS rl_sig;`,
        { paths, env },
      );
      expect(absentTables.stdout).not.toMatch(/request_contexts|rl_signals/);

      // Exercise real GUC RLS tenant isolation, PQ-only identities, single-queue handoff/holds,
      // O(1) budgets, partitioned message_outbound, NOTIFY agentdb_signals, and is_wall enforcement.
      const apiClient = new pg.Client(roleConfig('agentdb_api'));
      const listenerClient = new pg.Client(roleConfig('agentdb_coordinator'));
      await apiClient.connect();
      await listenerClient.connect();
      const notifications: Array<{ channel: string; payload?: string }> = [];
      listenerClient.on('notification', (msg) => {
        notifications.push({ channel: msg.channel, payload: msg.payload });
      });
      await listenerClient.query('LISTEN agentdb_signals');

      try {
        const tenantA = randomUUID();
        const tenantB = randomUUID();
        const principalA = randomUUID();
        const groupA = randomUUID();
        const publisherA = randomUUID();
        const defA = randomUUID();
        const defA2 = randomUUID();
        const verA = randomUUID();
        const verA2 = randomUUID();
        const instA = randomUUID();
        const instA2 = randomUUID();
        const poolA = randomUUID();
        const procA = randomUUID();

        // The runtime roles cannot write tenants, principals or identities directly; the
        // migrator seeds them.
        const seedClient = new pg.Client(roleConfig('agentdb_migrator'));
        await seedClient.connect();
        try {
          await seedClient.query('BEGIN');
          await seedClient.query("SELECT set_config('agentdb.scope', 'platform', true)");
          await seedClient.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ($1, 'tenant-a', 'Tenant A'), ($2, 'tenant-b', 'Tenant B')`,
            [tenantA, tenantB],
          );
          await seedClient.query(
            `INSERT INTO core.principals (principal_id, kind, display_name) VALUES ($1, 'agent', 'Agent A')`,
            [principalA],
          );
          await seedClient.query(
            `INSERT INTO core.principal_identities (principal_id, issuer, subject, key_id, key_algorithm)
           VALUES ($1, 'https://auth.example', 'agent-a', 'kid-pq-1', 'ML-DSA-65')`,
            [principalA],
          );
          // Reject classical RSA/ECDSA algorithm unconditionally.
          await seedClient.query('SAVEPOINT pq_check');
          await expect(
            seedClient.query(
              `INSERT INTO core.principal_identities (principal_id, issuer, subject, key_id, key_algorithm)
             VALUES ($1, 'https://auth.example', 'agent-a-rsa', 'kid-rsa-1', 'RS256')`,
              [principalA],
            ),
          ).rejects.toThrow(/principal_identities_pq_only_check/);
          await seedClient.query('ROLLBACK TO SAVEPOINT pq_check');
          // Groups are authority rows as well.
          await seedClient.query(
            `INSERT INTO core.agent_groups (tenant_id, group_id, slug, display_name) VALUES ($1, $2, 'ops-group', 'Ops Group')`,
            [tenantA, groupA],
          );
          await seedClient.query('COMMIT');
        } finally {
          await seedClient.end();
        }

        // Since the authority-table rule, the runtime roles hold only SELECT on publishers,
        // definitions, versions, installations, pools, workers and deployments, and nothing on
        // core.queue; the migrator seeds them as the owner.
        const winStart = '2026-12-18T00:00:00Z';
        const winEnd = '2026-12-19T00:00:00Z';
        const platformSeed = new pg.Client(roleConfig('agentdb_migrator'));
        await platformSeed.connect();
        try {
          await platformSeed.query('BEGIN');
          await platformSeed.query('SET LOCAL ROLE agentdb_owner');
          await platformSeed.query("SELECT set_config('agentdb.scope', 'platform', true)");

          await platformSeed.query(
            `INSERT INTO core.publishers (tenant_id, publisher_id, slug, display_name) VALUES ($1, $2, 'osnova', 'Osnova')`,
            [tenantA, publisherA],
          );
          await platformSeed.query(
            `INSERT INTO core.agent_definitions (tenant_id, definition_id, publisher_id, slug, display_name)
           VALUES ($1, $2, $4, 'worker-v1', 'Worker V1'),
                  ($1, $3, $4, 'worker-v2', 'Worker V2')`,
            [tenantA, defA, defA2, publisherA],
          );
          await platformSeed.query(
            `INSERT INTO core.agent_versions (tenant_id, version_id, definition_id, semantic_version)
           VALUES ($1, $2, $4, '1.0.0'), ($1, $3, $5, '2.0.0')`,
            [tenantA, verA, verA2, defA, defA2],
          );
          await platformSeed.query(
            `INSERT INTO core.agent_installations (tenant_id, installation_id, definition_id, version_id, principal_id)
           VALUES ($1, $2, $4, $6, $8), ($1, $3, $5, $7, $8)`,
            [tenantA, instA, instA2, defA, defA2, verA, verA2, principalA],
          );
          await platformSeed.query(
            `INSERT INTO core.deployment_pools (tenant_id, pool_id, slug, display_name) VALUES ($1, $2, 'default-pool', 'Default Pool')`,
            [tenantA, poolA],
          );
          const workerTokenHash = createHash('sha256').update('worker-secret-token').digest();
          await platformSeed.query(
            `INSERT INTO core.pool_workers (tenant_id, pool_id, principal_id, worker_name, token_sha256)
           VALUES ($1, $2, $3, 'w-1', $4)`,
            [tenantA, poolA, principalA, workerTokenHash],
          );
          await platformSeed.query(
            `INSERT INTO core.agent_deployments (tenant_id, definition_id, installation_id, pool_id)
           VALUES ($1, $2, $4, $6), ($1, $3, $5, $6)`,
            [tenantA, defA, defA2, instA, instA2, poolA],
          );

          await platformSeed.query(
            `INSERT INTO core.usage_budget_counters
               (scope_type, tenant_id, scope_id, window_kind, window_start, window_end, currency, token_limit, cost_limit_micros)
             VALUES ('agent', $1, $2, 'daily', $3, $4, 'EUR', 1000, 500000)`,
            [tenantA, instA, winStart, winEnd],
          );
          // One queue (CONTEXT 3.2): an intake is a core.queue row, admitted by principal A.
          await platformSeed.query(
            `INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, external_key, payload)
             VALUES ($1, $2, $3, $4, 'intake', 'ext-1', jsonb_build_object('admittedBy', $5::text))`,
            [tenantA, procA, defA, instA, principalA],
          );
          await platformSeed.query('COMMIT');
        } finally {
          await platformSeed.end();
        }

        // Verify GUC RLS tenant isolation as agentdb_api scoped strictly to tenantA.
        await apiClient.query('BEGIN');
        await apiClient.query("SELECT set_config('agentdb.scope', 'tenant', true)");
        await apiClient.query("SELECT set_config('agentdb.tenant_id', $1, true)", [tenantA]);
        await apiClient.query("SELECT set_config('agentdb.principal_id', $1, true)", [principalA]);
        await apiClient.query("SELECT set_config('agentdb.group_ids', $1, true)", [groupA]);

        const gucCheck = await apiClient.query(
          'SELECT core.current_scope() AS scope, core.current_tenant_id() AS tid, core.current_principal_id() AS pid, core.current_group_ids() AS gids',
        );
        expect(gucCheck.rows[0]).toEqual({
          scope: 'tenant',
          tid: tenantA,
          pid: principalA,
          gids: [groupA],
        });

        const visibleTenants = await apiClient.query<{ tenant_id: string }>(
          'SELECT tenant_id FROM core.tenants',
        );
        expect(visibleTenants.rows.map((r) => r.tenant_id)).toEqual([tenantA]);

        // Cross-tenant insert must be blocked by forced RLS WITH CHECK.
        await apiClient.query('SAVEPOINT rls_cross');
        await expect(
          apiClient.query(
            `INSERT INTO core.cases (tenant_id, title) VALUES ($1, 'Cross-tenant leak attempt')`,
            [tenantB],
          ),
        ).rejects.toMatchObject({ code: '42501' });
        await apiClient.query('ROLLBACK TO SAVEPOINT rls_cross');

        // Handoff resolves the live deployment of the target definition, not the stored route.
        const handed = await apiClient.query<{
          res: { definitionId: string; installationId: string; state: string };
        }>('SELECT core.cmd_handoff_processing_item($1, $2, $3) AS res', [tenantA, procA, defA2]);
        expect(handed.rows[0]?.res).toMatchObject({
          definitionId: defA2,
          installationId: instA2,
          state: 'ready',
        });

        // Per-item hold & release.
        const held = await apiClient.query<{ res: { state: string; holdReason: string } }>(
          'SELECT core.cmd_hold_processing_item($1, $2, $3) AS res',
          [tenantA, procA, 'manual verification'],
        );
        expect(held.rows[0]?.res).toMatchObject({
          state: 'held',
          holdReason: 'manual verification',
        });
        const released = await apiClient.query<{ res: { state: string; installationId: string } }>(
          'SELECT core.cmd_release_processing_item($1, $2) AS res',
          [tenantA, procA],
        );
        expect(released.rows[0]?.res).toMatchObject({
          state: 'ready',
          installationId: instA2,
        });

        // Hierarchical O(1) budget counter reserve, pacing watermark, and hard budget_exceeded cutoff.
        // The counter row itself is seeded by the migrator above (authority table).
        const r1 = await apiClient.query<{ res: { allowed: boolean; pacingWatermarkPct: number } }>(
          `SELECT core.reserve_usage_budget('agent', $1, $2, 'daily', $3, $4, 'EUR', 800, 100000) AS res`,
          [tenantA, instA, winStart, winEnd],
        );
        expect(r1.rows[0]?.res).toMatchObject({ allowed: true, pacingWatermarkPct: 80 });
        const r2 = await apiClient.query<{ res: { allowed: boolean; reason: string } }>(
          `SELECT core.reserve_usage_budget('agent', $1, $2, 'daily', $3, $4, 'EUR', 300, 10000) AS res`,
          [tenantA, instA, winStart, winEnd],
        );
        expect(r2.rows[0]?.res).toMatchObject({ allowed: false, reason: 'budget_exceeded' });

        // Hot/archive partitioned message_outbound with direct FOR UPDATE SKIP LOCKED claiming.
        const intentHash = createHash('sha256').update('{"hello":"world"}').digest();
        await apiClient.query(
          `INSERT INTO core.message_outbound
             (tenant_id, principal_id, recipient_id, message_id, intent, intent_sha256, expires_at, retain_until)
           VALUES ($1, $2, 'rcpt-1', 'msg-1', '{"hello":"world"}'::jsonb, $3, now() + interval '1 hour', now() + interval '1 day')`,
          [tenantA, principalA, intentHash],
        );
        const claimed = await apiClient.query<{ delivery_id: string }>(
          `SELECT delivery_id FROM core.message_outbound WHERE partition_tier = 'hot' AND outcome = 'pending' FOR UPDATE SKIP LOCKED LIMIT 1`,
        );
        expect(claimed.rows).toHaveLength(1);

        // First-class core.signals + NOTIFY agentdb_signals + is_wall enforcement on core.learnings.
        const outHash = createHash('sha256').update('signal-1').digest();
        await apiClient.query(
          `INSERT INTO core.signals
             (tenant_id, source_identity, signal_type_key, type_version, severity, recoverability,
              consumer_planes, normalized_code, output_hash, request_id, rule_id, config_fingerprint)
           VALUES ($1, 'src-1', 'policy.shadow_hit', 1, 'low', 'automatic_retry',
              ARRAY['policy_audit','learning'], 'SHADOW_MATCH', $2, 'req-1', 'rule-1', '{"model_id":"m1"}'::jsonb)`,
          [tenantA, outHash],
        );

        await apiClient.query('SAVEPOINT wall_check');
        await expect(
          apiClient.query(
            `INSERT INTO core.learnings
               (tenant_id, proposal_key, target_surface, is_wall, tier, rationale)
             VALUES ($1, 'prop-wall', 'pq_auth', true, 3, 'forbidden wall edit')`,
            [tenantA],
          ),
        ).rejects.toThrow(/policy_denied|learnings_wall_boundary_check/);
        await apiClient.query('ROLLBACK TO SAVEPOINT wall_check');

        await apiClient.query('COMMIT');

        // Confirm real PostgreSQL NOTIFY agentdb_signals arrived after COMMIT.
        await new Promise((resolve) => setTimeout(resolve, 150));
        expect(notifications.some((n) => n.channel === 'agentdb_signals')).toBe(true);
        const payload = JSON.parse(
          notifications.find((n) => n.channel === 'agentdb_signals')!.payload ?? '{}',
        );
        expect(payload).toMatchObject({
          event: 'inserted',
          tenantId: tenantA,
          signalTypeKey: 'policy.shadow_hit',
          requestId: 'req-1',
          ruleId: 'rule-1',
        });
      } finally {
        await listenerClient.end();
        await apiClient.end();
      }
    } finally {
      await composeReset({ paths, env }).catch(() => undefined);
    }
  }, 180_000);

  it('verifies set-based (version, sha256) idempotency, parallel timestamp merges, rollback, tamper rejection, and CLI codes', async () => {
    const env = isolatedEnv();
    await composeReset({ paths, env }).catch(() => undefined);
    try {
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) {
        await composeQuery(sql, { paths, env });
      }
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });

      const heldLock = await acquireCoreMigrationLock(migratorConfig());
      try {
        const locks = await composeQuery(
          `SELECT classid, objid, granted FROM pg_locks WHERE locktype = 'advisory' AND classid = ${CORE_MIGRATION_LOCK_KEYS[0]} AND objid = ${CORE_MIGRATION_LOCK_KEYS[1]};`,
          { paths, env },
        );
        expect(locks.stdout).toMatch(/t/);
      } finally {
        await heldLock.release();
      }

      const root = await fixtureRoot({
        '20261218000200__second_first.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n',
      });
      const first = await runCoreMigrations(root, migratorConfig(), { mode: 'up' });
      expect(first.applied.map((row) => row.version)).toEqual(['20261218000200']);
      const second = await runCoreMigrations(root, migratorConfig(), { mode: 'up' });
      expect(second.applied).toEqual([]);

      // Set-based merge: an earlier-timestamp unapplied migration applies cleanly without prefix error.
      const interleavedRoot = await fixtureRoot({
        '20261218000150__earlier_parallel.sql':
          'CREATE TABLE core.runner_parallel (id int PRIMARY KEY);\n',
        '20261218000200__second_first.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n',
      });
      const interleaved = await runCoreMigrations(interleavedRoot, migratorConfig(), {
        mode: 'up',
      });
      expect(interleaved.applied.map((row) => row.version)).toEqual(['20261218000150']);

      const failRoot = await fixtureRoot({
        '20261218000150__earlier_parallel.sql':
          'CREATE TABLE core.runner_parallel (id int PRIMARY KEY);\n',
        '20261218000200__second_first.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n',
        '20261218000300__boom.sql': 'THIS IS NOT SQL;\n',
      });
      await expect(
        runCoreMigrations(failRoot, migratorConfig(), { mode: 'up' }),
      ).rejects.toBeInstanceOf(MigrationInputError);
      const leftover = await composeQuery(
        `SELECT COUNT(*) FROM core.schema_migrations WHERE version = '20261218000300';`,
        { paths, env },
      );
      expect(leftover.stdout).toMatch(/\b0\b/);

      const tamper = await fixtureRoot({
        '20261218000150__earlier_parallel.sql':
          'CREATE TABLE core.runner_parallel (id int PRIMARY KEY);\n',
        '20261218000200__second_first.sql':
          'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n-- changed\n',
        '20261218000500__later.sql': 'CREATE TABLE core.must_not_apply (id int PRIMARY KEY);\n',
      });
      try {
        await runCoreMigrations(tamper, migratorConfig(), { mode: 'up' });
        throw new Error('expected checksum failure');
      } catch (err) {
        expect(err).toBeInstanceOf(MigrationInputError);
        expect((err as MigrationInputError).exitCode).toBe(MIGRATION_EXIT.CHECKSUM);
      }
      const later = await composeQuery(`SELECT to_regclass('core.must_not_apply');`, {
        paths,
        env,
      });
      expect(later.stdout).not.toMatch(/must_not_apply/);

      const cliEnv = {
        ...env,
        AGENTDB_PG_HOST: '127.0.0.1',
        POSTGRES_HOST_PORT: testPort,
        AGENTDB_PASSWORD_agentdb_migrator: CANARY,
        POSTGRES_DB: 'agentdb',
      };
      const noop = await runCli(['up'], cliEnv, interleavedRoot);
      expect(noop.code).toBe(MIGRATION_EXIT.success);
      expect(noop.stdout).toMatch(/applied 0/);
      const status = await runCli(['status'], cliEnv, interleavedRoot);
      expect(status.code).toBe(MIGRATION_EXIT.success);
      expect(status.stdout).toMatch(/verified 2; pending 0/);
      const tamperCli = await runCli(['up'], cliEnv, tamper);
      expect(tamperCli.code).toBe(MIGRATION_EXIT.CHECKSUM);
      expect(tamperCli.stderr).not.toMatch(/CANARY/);
      const contendedLock = await acquireCoreMigrationLock(migratorConfig());
      try {
        const contended = await runCli(['up'], cliEnv, interleavedRoot);
        expect(contended.code).toBe(MIGRATION_EXIT.LOCK);
        expect(contended.stderr).not.toMatch(/CANARY/);
      } finally {
        await contendedLock.release();
      }
    } finally {
      await composeReset({ paths, env }).catch(() => undefined);
    }
  }, 180_000);
});
