import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';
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

const BASELINE_IDENTITIES = [
  '20261218000100__extensions_roles_and_guc_context',
  '20261218000200__identity_tenants_groups_and_pq_principals',
  '20261218000300__single_queue_definitions_and_pool_tokens',
  '20261218000400__cases_tasks_runs_and_waits',
  '20261218000500__processing_active_handoff_and_holds',
  '20261218000600__actions_artifacts_and_idempotency',
  '20261218000700__hierarchical_token_and_spend_budgets',
  '20261218000800__shared_outbox_messaging',
  '20261218000900__event_envelopes_signals_and_evolution',
  '20261218010000__module_control_plane',
  '20261218020000__governance_hooks_and_business_rules',
  '20261219000000__identity_and_artifact_commands',
  '20261220000100__publication_commands',
  '20261220000200__worker_and_module_control',
  '20261220000300__query_admission_and_claim_payload',
  '20261220000400__recover_expired_delivery',
  '20261220000500__approved_module_dispatch',
  '20261220000600__parented_model_spend',
  '20261220000700__worker_delivery',
  '20261220000800__crash_redelivery',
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
  '20261223001510__action_queue_delivery',
];

// Fix migrations from the security review of the restored functions.
const SECURITY_FIX_IDENTITIES = [
  '20261223001100__runtime_role_authority_writes',
  '20261223001200__action_approval_governance_gate',
  '20261223001300__human_decision_redrive_guard',
];

afterEach(async () => {
  for (const dir of fixtures) {
    await rm(dir, { recursive: true, force: true });
  }
  fixtures.clear();
});

function isolatedEnv() {
  return {
    ...process.env,
    [ROLE_CANARY_ENV]: CANARY,
    AGENTDB_COMPOSE_PROJECT: process.env['AGENTDB_MIGRATION_TEST_PROJECT'] ?? 'agentdb-s2-runner',
    POSTGRES_HOST_PORT: testPort,
    AGENTDB_PG_VOLUME: process.env['AGENTDB_MIGRATION_TEST_VOLUME'] ?? 'agentdb_s2_runner_pg',
    AGENTDB_PG_NETWORK: process.env['AGENTDB_MIGRATION_TEST_NETWORK'] ?? 'agentdb_s2_runner_net',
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
      expect(discovered.map((row) => row.identity)).toEqual(BASELINE_IDENTITIES);

      let predecessorLoc = 0;
      let approvedModuleLoc = 0;
      let spendLoc = 0;
      let deliveryLoc = 0;
      let actionQueueLoc = 0;
      let actionContextLoc = 0;
      let capabilityLoc = 0;
      let restoredCommandLoc = 0;
      let caseCommandLoc = 0;
      let processingLoc = 0;
      let governanceLoc = 0;
      let mailboxLoc = 0;
      let queuePlumbingLoc = 0;
      let restoredWorkLoc = 0;
      let securityFixLoc = 0;
      let messagingLoc = 0;
      let outboxLoc = 0;
      for (const migration of discovered) {
        const sql = await readFile(migration.path, 'utf8');
        const lines = sql.split(/\r?\n/).length;
        if (SECURITY_FIX_IDENTITIES.includes(migration.identity)) {
          securityFixLoc += lines;
        } else if (migration.identity === '20261223001000__task_work_cohort_drain_park_replay') {
          restoredWorkLoc += lines;
        } else if (migration.identity === '20261223000900__queue_and_dispatch_plumbing') {
          queuePlumbingLoc += lines;
        } else if (migration.identity === '20261223000300__case_task_wait_run_queue_commands') {
          caseCommandLoc += lines;
        } else if (migration.identity === '20261220000500__approved_module_dispatch') {
          approvedModuleLoc += lines;
        } else if (migration.identity === '20261220000600__parented_model_spend') {
          spendLoc += lines;
        } else if (
          ['20261220000700__worker_delivery', '20261220000800__crash_redelivery'].includes(
            migration.identity,
          )
        ) {
          deliveryLoc += lines;
        } else if (migration.identity === '20261222000100__capability_grant_administration') {
          capabilityLoc += lines;
        } else if (
          migration.identity === '20261223000100__cutover_gate_tenant_purge_and_recovery_freeze'
        ) {
          restoredCommandLoc += lines;
        } else if (
          migration.identity === '20261223000500__processing_intakes_and_human_decisions'
        ) {
          processingLoc += lines;
        } else if (
          migration.identity === '20261223000600__governance_policy_settings_and_specializations'
        ) {
          governanceLoc += lines;
        } else if (migration.identity === '20261223000700__mailbox_queue_delivery') {
          mailboxLoc += lines;
        } else if (migration.identity === '20261223000901__actions_context_and_provider_dispatch') {
          actionContextLoc += lines;
        } else if (migration.identity === '20261223001001__messaging_host_commands') {
          messagingLoc += lines;
        } else if (migration.identity === '20261223001500__shared_outbox_queue_commands') {
          outboxLoc += lines;
        } else if (migration.identity === '20261223001510__action_queue_delivery') {
          actionQueueLoc += lines;
        } else {
          predecessorLoc += lines;
        }
        expect(sql).not.toMatch(/pg_catalog\.(nullif|coalesce)\s*\(/i);
        expect(sql).not.toMatch(/\brl_signals\b/i);
      }
      // Preserve both previous limits and bound the forward ledger separately.
      expect(predecessorLoc).toBeLessThan(6_500);
      expect(approvedModuleLoc).toBeLessThan(300);
      expect(spendLoc).toBeLessThan(900);
      expect(predecessorLoc + approvedModuleLoc + spendLoc + deliveryLoc).toBeLessThanOrEqual(8000);
      // The action queue producer and delivery restoration has its own bound.
      expect(actionQueueLoc).toBeLessThan(900);
      // The action, context manifest and provider dispatch restoration has its own bound.
      expect(actionContextLoc).toBeLessThan(1_100);
      // The restored capability administration is bounded on its own.
      expect(capabilityLoc).toBeLessThan(350);
      // Commands restored from the numbered schema (start gate, tenant purge, recovery freeze).
      expect(restoredCommandLoc).toBeLessThan(1_400);
      // The case, task, wait, run access and queue command restoration has its own bound.
      expect(caseCommandLoc).toBeLessThan(1_200);
      // The restored intake, processing and human decision commands likewise.
      expect(processingLoc).toBeLessThan(2_000);
      // The restored governance, policy and settings functions are bounded on their own.
      expect(governanceLoc).toBeLessThan(550);
      // The restored mailbox queue delivery ledger and commands.
      expect(mailboxLoc).toBeLessThan(600);

      // The queue and dispatch plumbing restoration has its own bound.
      expect(queuePlumbingLoc).toBeLessThan(1_100);
      // Task-only work, retained-cohort draining, park replay and the checkpoint bound.
      expect(restoredWorkLoc).toBeLessThan(700);
      // Fixes from the security review of the restored functions.
      expect(securityFixLoc).toBeLessThan(400);
      // The restored message host admission, cancellation, retention and spend commands.
      expect(messagingLoc).toBeLessThan(600);
      // The shared outbox commands of the message host.
      expect(outboxLoc).toBeLessThan(300);

      // Apply migrations 1..7 first, then upgrade through 8..9.
      const partialFiles: Record<string, string> = {};
      for (const migration of discovered) {
        if (migration.version <= '20261218000700') {
          partialFiles[migration.filename] = await readFile(migration.path, 'utf8');
        }
      }
      const partialRoot = await fixtureRoot(partialFiles);
      const first = await runCoreMigrations(partialRoot, migratorConfig(), { mode: 'up' });
      expect(first.applied).toHaveLength(7);

      const beforeUpgradeCompat = await withMigratorClient(migratorConfig(), (client) =>
        loadSchemaCompatibility(client, RELEASE_MANIFEST.core.minRequiredVersion),
      );
      expect(beforeUpgradeCompat.compatible).toBe(false);

      const upgrade = await runCoreMigrations(repoRoot, migratorConfig(), { mode: 'up' });
      expect(upgrade.applied.map((row) => row.identity)).toEqual(BASELINE_IDENTITIES.slice(7));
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
        currentVersion: '20261223001510',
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
          await seedClient.query('COMMIT');
        } finally {
          await seedClient.end();
        }

        await apiClient.query('BEGIN');
        await apiClient.query("SELECT set_config('agentdb.scope', 'platform', true)");

        await apiClient.query(
          `INSERT INTO core.agent_groups (tenant_id, group_id, slug, display_name) VALUES ($1, $2, 'ops-group', 'Ops Group')`,
          [tenantA, groupA],
        );
        await apiClient.query(
          `INSERT INTO core.publishers (tenant_id, publisher_id, slug, display_name) VALUES ($1, $2, 'osnova', 'Osnova')`,
          [tenantA, publisherA],
        );
        await apiClient.query(
          `INSERT INTO core.agent_definitions (tenant_id, definition_id, publisher_id, slug, display_name, queue_name)
           VALUES ($1, $2, $4, 'worker-v1', 'Worker V1', 'svc.worker.v1'),
                  ($1, $3, $4, 'worker-v2', 'Worker V2', 'svc.worker.v2')`,
          [tenantA, defA, defA2, publisherA],
        );
        await apiClient.query(
          `INSERT INTO core.agent_versions (tenant_id, version_id, definition_id, semantic_version)
           VALUES ($1, $2, $4, '1.0.0'), ($1, $3, $5, '2.0.0')`,
          [tenantA, verA, verA2, defA, defA2],
        );
        await apiClient.query(
          `INSERT INTO core.agent_installations (tenant_id, installation_id, definition_id, version_id, principal_id)
           VALUES ($1, $2, $4, $6, $8), ($1, $3, $5, $7, $8)`,
          [tenantA, instA, instA2, defA, defA2, verA, verA2, principalA],
        );
        await apiClient.query(
          `INSERT INTO core.deployment_pools (tenant_id, pool_id, slug, display_name) VALUES ($1, $2, 'default-pool', 'Default Pool')`,
          [tenantA, poolA],
        );
        const workerTokenHash = createHash('sha256').update('worker-secret-token').digest();
        await apiClient.query(
          `INSERT INTO core.pool_workers (tenant_id, pool_id, principal_id, worker_name, token_sha256)
           VALUES ($1, $2, $3, 'w-1', $4)`,
          [tenantA, poolA, principalA, workerTokenHash],
        );
        await apiClient.query(
          `INSERT INTO core.agent_deployments (tenant_id, definition_id, installation_id, pool_id, queue_name)
           VALUES ($1, $2, $4, $6, 'svc.worker.v1'), ($1, $3, $5, $6, 'svc.worker.v2')`,
          [tenantA, defA, defA2, instA, instA2, poolA],
        );
        await apiClient.query(
          `INSERT INTO core.processing_items (tenant_id, processing_id, definition_id, installation_id, queue_name, external_key)
           VALUES ($1, $2, $3, $4, 'stale.queue', 'ext-1')`,
          [tenantA, procA, defA, instA],
        );
        await apiClient.query('COMMIT');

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

        // Active-queue handoff resolves live queue 'svc.worker.v2', not stale 'stale.queue'.
        const handed = await apiClient.query<{ res: { queueName: string; state: string } }>(
          'SELECT core.cmd_handoff_processing_item($1, $2, $3) AS res',
          [tenantA, procA, defA2],
        );
        expect(handed.rows[0]?.res).toMatchObject({ queueName: 'svc.worker.v2', state: 'queued' });

        // Per-item hold & release.
        const held = await apiClient.query<{ res: { state: string; holdReason: string } }>(
          'SELECT core.cmd_hold_processing_item($1, $2, $3) AS res',
          [tenantA, procA, 'manual verification'],
        );
        expect(held.rows[0]?.res).toMatchObject({
          state: 'held',
          holdReason: 'manual verification',
        });
        const released = await apiClient.query<{ res: { state: string; queueName: string } }>(
          'SELECT core.cmd_release_processing_item($1, $2) AS res',
          [tenantA, procA],
        );
        expect(released.rows[0]?.res).toMatchObject({
          state: 'queued',
          queueName: 'svc.worker.v2',
        });

        // Hierarchical O(1) budget counter reserve, pacing watermark, and hard budget_exceeded cutoff.
        const winStart = '2026-12-18T00:00:00Z';
        const winEnd = '2026-12-19T00:00:00Z';
        await apiClient.query(
          `INSERT INTO core.usage_budget_counters
             (scope_type, tenant_id, scope_id, window_kind, window_start, window_end, currency, token_limit, cost_limit_micros)
           VALUES ('agent', $1, $2, 'daily', $3, $4, 'EUR', 1000, 500000)`,
          [tenantA, instA, winStart, winEnd],
        );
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
