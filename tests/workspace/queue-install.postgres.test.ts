import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  ROLE_CANARY_ENV,
  assertSecurityInvariants,
  databaseHardenStatements,
  normalizeSecuritySnapshot,
  provisionRoleStatements,
  runCoreMigrations,
  type SecuritySnapshot,
} from '../../packages/db-core/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const CANARY = 'CANARY_s2t5_do_not_print';
const PORT = 55437;

function isolatedEnv() {
  return {
    ...process.env,
    [ROLE_CANARY_ENV]: CANARY,
    AGENTDB_COMPOSE_PROJECT: 'agentdb-s2-queue',
    POSTGRES_HOST_PORT: String(PORT),
    AGENTDB_PG_VOLUME: 'agentdb_s2_queue_pg',
    AGENTDB_PG_NETWORK: 'agentdb_s2_queue_net',
  };
}

async function asRole(name: string, sql: string) {
  const client = new pg.Client({
    host: '127.0.0.1',
    port: PORT,
    user: name,
    password: CANARY,
    database: 'agentdb',
  });
  await client.connect();
  try {
    return await client.query(sql);
  } finally {
    await client.end();
  }
}

describe('production queue install and catalog audit', () => {
  it('installs pgboss as queue owner and proves bidirectional isolation', async () => {
    const env = isolatedEnv();
    await composeReset({ paths, env }).catch(() => undefined);
    try {
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) {
        await composeQuery(sql, { paths, env });
      }
      for (const sql of databaseHardenStatements()) {
        await composeQuery(sql, { paths, env });
      }
      const first = await runCoreMigrations(
        repoRoot,
        {
          host: '127.0.0.1',
          port: PORT,
          user: 'agentdb_migrator',
          password: CANARY,
          database: 'agentdb',
        },
        { mode: 'up' },
      );
      expect(first.applied.map((row) => row.identity)).toEqual([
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
        '20261223002000__reconcile_runtime_role_authority_writes',
      ]);
      const second = await runCoreMigrations(
        repoRoot,
        {
          host: '127.0.0.1',
          port: PORT,
          user: 'agentdb_migrator',
          password: CANARY,
          database: 'agentdb',
        },
        { mode: 'up' },
      );
      expect(second.applied).toEqual([]);

      for (const sql of queueInstallPreludeStatements()) {
        await composeQuery(sql, { paths, env });
      }
      const installed = await installQueueSchema({
        host: '127.0.0.1',
        port: PORT,
        user: 'agentdb_queue_migrator',
        password: CANARY,
        database: 'agentdb',
      });
      expect(installed.schemaVersion).toBe(37);
      for (const sql of queueOwnershipAndGrantStatements()) {
        await composeQuery(sql, { paths, env });
      }

      const schemaOwner = await composeQuery(
        `SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = 'pgboss';`,
        { paths, env },
      );
      expect(schemaOwner.stdout).toMatch(/agentdb_queue_owner/);
      const tableOwners = await composeQuery(
        `SELECT COUNT(*) FROM pg_tables WHERE schemaname = 'pgboss' AND tableowner <> 'agentdb_queue_owner';`,
        { paths, env },
      );
      expect(tableOwners.stdout).toMatch(/\b0\b/);

      await asRole('agentdb_queue_api', 'SELECT 1 FROM pgboss.job');
      try {
        await asRole('agentdb_api', 'SELECT 1 FROM pgboss.job');
        throw new Error('core api read pgboss');
      } catch (err) {
        expect(['42501', '3F000']).toContain((err as { code?: string }).code);
      }
      try {
        await asRole('agentdb_queue_api', 'SELECT 1 FROM core.schema_migrations');
        throw new Error('queue read core');
      } catch (err) {
        expect((err as { code?: string }).code).toBe('42501');
      }
      try {
        await asRole('agentdb_queue_api', 'CREATE TABLE pgboss.runtime_ddl (id int)');
        throw new Error('runtime ddl');
      } catch (err) {
        expect((err as { code?: string }).code).toBe('42501');
      }

      const snapshot: SecuritySnapshot = {
        roles: [],
        memberships: [],
        owners: [
          { kind: 'schema', schema: 'core', name: 'core', owner: 'agentdb_owner' },
          { kind: 'schema', schema: 'pgboss', name: 'pgboss', owner: 'agentdb_queue_owner' },
        ],
        privileges: [],
        defaultPrivileges: [],
      };
      assertSecurityInvariants(normalizeSecuritySnapshot(snapshot));
      expect(schemaOwner.stdout).not.toMatch(/CANARY/);
    } finally {
      await composeReset({ paths, env }).catch(() => undefined);
    }
  }, 180_000);
});
