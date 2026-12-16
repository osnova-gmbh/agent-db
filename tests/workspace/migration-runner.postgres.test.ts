import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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
} from '../../packages/db-core/src/migration/index.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
if (process.env['AGENTDB_MIGRATION_TEST_ENV_FILE']) {
  paths.envFile = process.env['AGENTDB_MIGRATION_TEST_ENV_FILE'];
}
const CANARY = 'CANARY_s2t2_do_not_print';
const fixtures = new Set<string>();
const testPort = process.env['AGENTDB_MIGRATION_TEST_PORT'] ?? '55435';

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

function migratorConfig() {
  return {
    host: '127.0.0.1',
    port: Number(testPort),
    connectionTimeoutMillis: 5_000,
    user: 'agentdb_migrator',
    password: CANARY,
    database: 'agentdb',
  };
}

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

describe('core migration runner', () => {
  it('protects the committed sparse ledger and keeps compatibility state independent', async () => {
    const env = isolatedEnv();
    await composeReset({ paths, env }).catch(() => undefined);
    try {
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) {
        await composeQuery(sql, { paths, env });
      }
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });

      // Exercise the real upgrade boundary, not just a fresh database at HEAD.
      const baselineFiles: Record<string, string> = {};
      for (const migration of discoverCoreMigrations(repoRoot)) {
        if (migration.sequence <= 225) {
          baselineFiles[`${migration.identity}.sql`] = await readFile(migration.path, 'utf8');
        }
      }
      const baselineRoot = await fixtureRoot(baselineFiles);
      const first = await runCoreMigrations(baselineRoot, migratorConfig(), { mode: 'up' });
      expect(first.applied.map((row) => row.identity)).toEqual([
        '000001__core_hardening',
        '000002__core_bootstrap_tables',
        '000005__schema_migrations_immutability',
        '000006__component_versions_compatibility',
        '000007__release_component_versions',
        '000008__identity_and_context',
        '000009__begin_request',
        '000010__object_model',
        '000011__event_model',
        '000012__event_hashes',
        '000013__reliability_and_rls',
        '000014__command_helpers',
        '000015__identity_commands',
        '000016__object_event_commands',
        '000017__m1_schema_version',
        '000018__artifacts',
        '000019__publication',
        '000020__routing',
        '000021__runs_and_work',
        '000022__m2_events_and_rls',
        '000023__m2_helpers',
        '000024__publication_commands',
        '000025__routing_commands',
        '000026__query_commands',
        '000027__run_commands',
        '000028__worker_claim_commands',
        '000029__worker_settle_commands',
        '000030__outbox_queue_commands',
        '000031__m2_schema_version',
        '000032__cases',
        '000033__tasks',
        '000034__waits_attention_timers',
        '000035__work_parent_shapes',
        '000036__m3_clock',
        '000037__m3_events_and_rls',
        '000038__m3_helpers',
        '000039__case_commands',
        '000040__case_lifecycle_commands',
        '000041__participant_task_commands',
        '000042__task_relate_commands',
        '000043__wait_attention_commands',
        '000044__checkpoint_park_commands',
        '000045__resume_and_query',
        '000046__query_and_claim_m3',
        '000047__claim_execution_m3',
        '000048__m3_schema_version',
        '000049__classification_and_types',
        '000050__artifact_uploads',
        '000051__context',
        '000052__actions',
        '000053__m4_events_and_rls',
        '000054__m4_helpers',
        '000055__artifact_commands',
        '000056__context_commands',
        '000057__action_prepare_commands',
        '000058__action_lifecycle_commands',
        '000059__action_dispatch_commands',
        '000060__m4_resume_and_recovery',
        '000061__m4_schema_version',
        '000062__m5_recovery_and_schema_version',
        '000063__m5_unfreeze_and_reconcile',
        '000064__m5_schema_version',
        '000065__authentication_context_lookup',
        '000066__attempt_credential_lookup',
        '000067__coordinator_scheduler_commands',
        '000068__scheduler_security_hardening',
        '000069__event_multi_attribution',
        '000070__signal_types',
        '000071__case_intake_storage',
        '000072__artifact_finalize_required',
        '000073__compiled_context_exact',
        '000074__work_lineage_settlement_kind',
        '000075__claim_materialization',
        '000076__case_task_event_producers',
        '000077__worker_event_producers',
        '000078__context_event_producers',
        '000082__intake_acceptance_commands',
        '000083__event_timeline_projection',
        '000084__projection_rebuild',
        '000085__triage_admission',
        '000086__resolution_candidates',
        '000094__attach_or_create_resolution',
        '000095__case_start_templates',
        '000096__case_graph_queries',
        '000101__claim_replay',
        '000102__task_settlement',
        '000103__task_dependency_conditions',
        '000104__cancellation_propagation',
        '000105__checkpoint_format_v2',
        '000106__signal_ingestion',
        '000107__park_checkpoint_settlement',
        '000108__exhausted_work_attention',
        '000109__queue_projection',
        '000110__dead_work_redrive',
        '000111__worker_artifact_transfer',
        '000112__worker_binary_artifacts',
        '000113__durable_processing',
        '000114__provider_dispatch_authority',
        '000115__pgboss_delivery_admission',
        '000116__pgboss_attempt_authority',
        '000117__pgboss_legacy_scheduler_fence',
        '000118__pgboss_publication_fence',
        '000119__pgboss_run_cancellation',
        '000120__queue_transaction_capture',
        '000121__queue_business_identity',
        '000122__claim_release_schema_head',
        '000123__claim_release_readiness',
        '000124__queued_action_intents',
        '000125__fetched_action_authority',
        '000126__exact_action_delivery',
        '000127__provider_queue_guard',
        '000128__queued_action_settlement',
        '000129__action_queue_review_state',
        '000130__action_review_resolution',
        '000131__queue_cutover_readiness',
        '000132__action_review_delivery',
        '000133__action_review_cancellation',
        '000134__action_review_origin_guard',
        '000135__mailbox_queue_sources',
        '000136__mailbox_queue_delivery',
        '000137__mailbox_release_readiness',
        '000138__mailbox_fenced_processing_admission',
        '000139__fetched_timer_delivery',
        '000140__cutover_attempt_budget',
        '000141__retire_legacy_timer_claim',
        '000142__queue_recovery_fence',
        '000143__worker_queue_freeze_guards',
        '000144__queue_terminal_projection',
        '000145__provider_consume_freeze_guard',
        '000146__reconciliation_tenant_boundary',
        '000147__agent_settings_contracts',
        '000148__agent_settings_commands',
        '000149__policy_catalog',
        '000150__governance_snapshots',
        '000151__policy_evaluation',
        '000152__governed_processing_and_actions',
        '000153__mailbox_settings_activation',
        '000154__mailbox_poll_intervals',
        '000155__tenant_domain_specializations',
        '000156__invoice_domain_module',
        '000157__specialization_commands',
        '000158__invoice_projection_commands',
        '000159__invoice_booking_projection',
        '000160__invoice_domain_queries',
        '000161__invoice_booking_material',
        '000162__invoice_booking_proof_binding',
        '000163__processing_stage_events',
        '000164__discovery_checkpoint_events',
        '000165__mailbox_delivery_events',
        '000166__discovery_event_visibility',
        '000167__invoice_database_governance_release',
        '000168__optional_module_registry',
        '000169__module_dispatch_context',
        '000170__module_policy_contexts',
        '000171__module_run_pins',
        '000172__module_export_dispatch',
        '000173__module_resource_facade',
        '000174__module_lifecycle_events',
        '000175__module_settings',
        '000176__module_legacy_hooks',
        '000177__module_object_events',
        '000178__optional_database_modules_release',
        '000179__module_resource_projection',
        '000180__module_command_exact_replay',
        '000181__module_object_type_conflict',
        '000182__module_capability_scope',
        '000183__claim_invocation_permissions',
        '000184__module_semantic_catalog',
        '000185__retained_cohort_eligibility',
        '000186__retained_cohort_readiness',
        '000187__checkpoint_bound_park',
        '000188__resume_parent_cancellation',
        '000189__human_decision_waits',
        '000190__model_spend',
        '000191__runtime_audit_events',
        '000192__checkpoint_publication_recovery',
        '000193__recovery_artifact_reads',
        '000194__managed_decision_recovery',
        '000195__active_mailbox_settings_route',
        '000196__publication_artifact_reuse',
        '000197__worker_pool_claim_scope',
        '000198__settled_action_evidence_projection',
        '000199__settled_dispatch_queue_guard',
        '000200__processing_batch_read',
        '000201__module_policy_pinned_version',
        '000202__runtime_journal_artifact_reads',
        '000203__cohort_lifecycle_api',
        '000204__event_timeline_utc_timestamp',
        '000205__internal_error_contract',
        '000206__universal_policy_catalogue',
        '000207__universal_policy_evidence_and_identity',
        '000208__universal_policy_action_gate',
        '000209__durable_wait_continuations',
        '000210__automatic_wait_rechecks',
        '000211__universal_policy_release',
        '000212__policy_authority_deadlines_and_retry_wakes',
        '000213__managed_policy_review_continuation',
        '000214__capability_administration',
        '000215__effect_capability_issuance',
        '000216__review_checkpoint_requeue',
        '000217__operator_bootstrap',
        '000218__worker_failure_retry_hint',
        '000219__message_bindings',
        '000220__message_outbound',
        '000221__external_message_bindings',
        '000222__message_retention',
        '000223__message_recipient_admission',
        '000224__message_commands',
        '000225__message_cancellation_audit',
      ]);
      const prefixSql = `SELECT identity, sequence, digest, applied_at
        FROM core.schema_migrations WHERE sequence <= 225 ORDER BY sequence;`;
      const prefixBefore = await composeQuery(prefixSql, { paths, env });
      const upgrade = await runCoreMigrations(repoRoot, migratorConfig(), { mode: 'up' });
      expect(upgrade.applied.map((row) => row.identity)).toEqual([
        '000226__messaging_client_release',
        '000227__messaging_query_contract',
        '000228__message_destination_pin',
        '000229__message_trace_context',
        '000230__module_platform_contract',
        '000240__message_spend_budgets',
        '000250__message_rls_per_statement',
        '000260__message_batch_commands',
        '000270__dead_action_attempt_release',
        '000280__message_batch_contention',
        '000290__request_context_plpgsql',
        '000291__request_context_cleanup_by_key',
        '000292__resolve_request_principal',
        '000293__message_spend_queue_reader',
        '000300__request_context_single_tenant',
        '000310__tenant_purge',
        '000320__worker_attempt_tenant_context',
        '000321__tenant_fair_dispatch',
        '000322__fair_priority_aging',
        '000340__message_admission_cost',
        '000341__message_backlog_row_triggers',
        '000350__tenant_purge_domain_schemas',
        '000351__tenant_purge_resume',
        '000360__action_dispatch_contention_budget',
        '000361__retained_module_settings_snapshot',
        '000362__disabled_module_settings_snapshot_null',
        '000363__events_source_identity_lookup',
        '000364__mailbox_predecessor_attachment_completion',
        '000365__processing_committed_model_retry',
        '000366__processing_retry_response',
        '000367__processing_superseded_closure',
        '000368__superseded_inactive_attempt_closure',
        '000369__notification_action_authority',
        '000370__operational_attention_facts',
        '000371__operational_attention_events',
        '000372__notification_artifact_scope',
        '000373__operational_attention_contract',
        '000374__notification_provider_evidence_digest',
        '000375__attention_business_context',
        '000376__attention_business_events',
        '000377__attention_business_contract',
        '000378__attention_processing_source_fence',
        '000379__invoice_review_authority',
        '000380__invoice_review_commands',
        '000381__invoice_review_contract',
        '000382__invoice_review_offers',
        '000383__invoice_review_queue',
        '000384__invoice_review_queue_contract',
        '000385__never_dispatched_notification_recovery',
        '000386__orphaned_processing_review_hold',
        '000387__nonblocking_request_context_cleanup',
        '000388__local_invoice_review',
        '000390__reconcile_invoice_review_authority',
        '000391__invoice_review_release',
      ]);
      expect(upgrade.pending).toEqual([]);
      const prefixAfter = await composeQuery(prefixSql, { paths, env });
      expect(prefixAfter.stdout).toBe(prefixBefore.stdout);
      const claimCompatibility = await composeQuery(
        `SELECT core.claim_release_compatibility()->>'sdkSurface' AS sdk_surface;`,
        { paths, env },
      );
      expect(claimCompatibility.stdout).toMatch(/1\/0\.1\.12/);
      const before = await composeQuery(
        `SELECT identity, sequence, digest, applied_at FROM core.schema_migrations ORDER BY sequence;`,
        { paths, env },
      );
      expect(before.stdout).toMatch(
        /000001__core_hardening[\s\S]*000005__schema_migrations_immutability/,
      );
      expect(before.stdout).toMatch(/[0-9a-f]{64}/);

      const seededComponents = await composeQuery(
        `SELECT component || '=' || version
           FROM core.component_versions
          ORDER BY component;`,
        { paths, env },
      );
      for (const expected of [
        'api=0.1.0',
        'openapi=4427075b4b8247b0d49ce66937d6d143a0f3f0140892dec87e89448f104aacbb',
        'product=0.1.0',
        'queue=12.27.0/37',
        'schema=000217__operator_bootstrap',
        'sdk=1/0.1.12',
      ]) {
        expect(seededComponents.stdout).toContain(expected);
      }
      expect(seededComponents.stdout).toMatch(/\(6 rows\)/);
      const replay = await runCoreMigrations(repoRoot, migratorConfig(), { mode: 'up' });
      expect(replay.applied).toEqual([]);
      const after = await composeQuery(
        `SELECT identity, sequence, digest, applied_at FROM core.schema_migrations ORDER BY sequence;`,
        { paths, env },
      );
      expect(after.stdout).toBe(before.stdout);
      const component = await composeQuery(
        `UPDATE core.component_versions SET version = 'opaque/value+2', metadata = '{"channel":"test"}'
          WHERE component = 'product';
         SELECT component, version, metadata FROM core.component_versions ORDER BY component;`,
        { paths, env },
      );
      expect(component.stdout).toMatch(/product[\s\S]*opaque\/value\+2[\s\S]*channel/);
      const afterComponentUpdate = await composeQuery(
        `SELECT identity, sequence, digest, applied_at FROM core.schema_migrations ORDER BY sequence;`,
        { paths, env },
      );
      expect(afterComponentUpdate.stdout).toBe(before.stdout);

      await expect(
        composeQuery(
          `INSERT INTO core.component_versions(component, version) VALUES ('release', '1');`,
          { paths, env },
        ),
      ).rejects.toThrow(/component_versions_component_check/);
      await expect(
        composeQuery(
          `INSERT INTO core.component_versions(component, version) VALUES ('sdk', '   ');`,
          { paths, env },
        ),
      ).rejects.toThrow(/component_versions_version_check/);
      await expect(
        composeQuery(
          `INSERT INTO core.component_versions(component, version) VALUES ('product', 'duplicate');`,
          { paths, env },
        ),
      ).rejects.toThrow(/component_versions_pkey/);

      const componentContract = await composeQuery(
        `SELECT c.relowner = (SELECT oid FROM pg_roles WHERE rolname = 'agentdb_owner') AS owner_ok,
                NOT EXISTS (SELECT 1 FROM aclexplode(c.relacl) acl WHERE acl.grantee = 0) AS no_public,
                has_table_privilege('agentdb_api', 'core.component_versions', 'SELECT') AS api_read,
                NOT has_table_privilege('agentdb_api', 'core.component_versions', 'INSERT,UPDATE,DELETE') AS api_no_write,
                has_table_privilege('agentdb_coordinator', 'core.component_versions', 'SELECT') AS coordinator_read,
                NOT has_table_privilege('agentdb_coordinator', 'core.component_versions', 'INSERT,UPDATE,DELETE') AS coordinator_no_write,
                NOT has_table_privilege('agentdb_queue_api', 'core.component_versions', 'SELECT,INSERT,UPDATE,DELETE') AS queue_api_none,
                NOT has_table_privilege('agentdb_queue_coordinator', 'core.component_versions', 'SELECT,INSERT,UPDATE,DELETE') AS queue_coordinator_none
           FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'core' AND c.relname = 'component_versions';`,
        { paths, env },
      );
      expect(componentContract.stdout).toMatch(
        /t\s*\|\s*t\s*\|\s*t\s*\|\s*t\s*\|\s*t\s*\|\s*t\s*\|\s*t\s*\|\s*t/,
      );

      await expect(
        composeQuery(`UPDATE core.schema_migrations SET applied_at = now();`, { paths, env }),
      ).rejects.toThrow(/schema_migrations is immutable/);
      await expect(
        composeQuery(`DELETE FROM core.schema_migrations;`, { paths, env }),
      ).rejects.toThrow(/schema_migrations is immutable/);

      const contract = await composeQuery(
        `SELECT c.relowner = (SELECT oid FROM pg_roles WHERE rolname = 'agentdb_owner') AS owner_ok,
                c.relacl IS NULL OR NOT EXISTS (
                  SELECT 1 FROM aclexplode(c.relacl) a
                  WHERE a.grantee = 0
                ) AS no_public,
                EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = c.oid AND contype = 'p') AS has_pk,
                EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = c.oid AND contype = 'u') AS has_unique,
                EXISTS (
                  SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'core' AND table_name = 'schema_migrations'
                    AND column_name = 'sequence' AND data_type = 'integer' AND is_nullable = 'NO'
                ) AS sequence_ok,
                EXISTS (
                  SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'core' AND table_name = 'schema_migrations'
                    AND column_name = 'applied_at' AND data_type = 'timestamp with time zone'
                    AND is_nullable = 'NO'
                ) AS applied_at_ok
           FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'core' AND c.relname = 'schema_migrations';`,
        { paths, env },
      );
      expect(contract.stdout).toMatch(/t\s*\|\s*t\s*\|\s*t\s*\|\s*t\s*\|\s*t\s*\|\s*t/);
      const invalidDigest = 'A'.repeat(64);
      await expect(
        composeQuery(
          `INSERT INTO core.schema_migrations(identity, sequence, digest) VALUES ('999999__invalid', 999999, '${invalidDigest}');`,
          { paths, env },
        ),
      ).rejects.toThrow(/schema_migrations_digest_check/);
    } finally {
      await composeReset({ paths, env }).catch(() => undefined);
    }
  }, 180_000);

  it('applies once, no-ops, rolls back, rejects tamper, and exits typed CLI codes', async () => {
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
      const after = await composeQuery(
        `SELECT COUNT(*) FROM pg_locks WHERE locktype = 'advisory' AND classid = ${CORE_MIGRATION_LOCK_KEYS[0]} AND objid = ${CORE_MIGRATION_LOCK_KEYS[1]};`,
        { paths, env },
      );
      expect(after.stdout).toMatch(/\b0\b/);

      const root = await fixtureRoot({
        '000001__ok.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n',
      });
      const first = await runCoreMigrations(root, migratorConfig(), { mode: 'up' });
      expect(first.applied.map((row) => row.identity)).toEqual(['000001__ok']);
      const second = await runCoreMigrations(root, migratorConfig(), { mode: 'up' });
      expect(second.applied).toEqual([]);
      const owner = await composeQuery(
        `SELECT tableowner FROM pg_tables WHERE schemaname = 'core' AND tablename = 'schema_migrations';`,
        { paths, env },
      );
      expect(owner.stdout).toMatch(/agentdb_owner/);

      const failRoot = await fixtureRoot({
        '000001__ok.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n',
        '000002__boom.sql': 'THIS IS NOT SQL;\n',
      });
      await expect(
        runCoreMigrations(failRoot, migratorConfig(), { mode: 'up' }),
      ).rejects.toBeInstanceOf(MigrationInputError);
      const leftover = await composeQuery(
        `SELECT COUNT(*) FROM core.schema_migrations WHERE identity = '000002__boom';`,
        { paths, env },
      );
      expect(leftover.stdout).toMatch(/\b0\b/);

      const tamper = await fixtureRoot({
        '000001__ok.sql': 'CREATE TABLE core.runner_ok (id int PRIMARY KEY);\n-- changed\n',
        '000005__later.sql': 'CREATE TABLE core.must_not_apply (id int PRIMARY KEY);\n',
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

      const held = await acquireCoreMigrationLock(migratorConfig());
      try {
        await expect(
          acquireCoreMigrationLock(migratorConfig(), { timeoutMs: 1000 }),
        ).rejects.toMatchObject({ code: 'LOCK' });
      } finally {
        await held.release();
      }

      const cliEnv = {
        ...env,
        AGENTDB_PG_HOST: '127.0.0.1',
        POSTGRES_HOST_PORT: testPort,
        AGENTDB_PASSWORD_agentdb_migrator: CANARY,
        POSTGRES_DB: 'agentdb',
      };
      const noop = await runCli(['up'], cliEnv, root);
      expect(noop.code).toBe(MIGRATION_EXIT.success);
      expect(noop.stdout).toMatch(/applied 0/);
      const status = await runCli(['status'], cliEnv, root);
      expect(status.code).toBe(MIGRATION_EXIT.success);
      expect(status.stdout).toMatch(/verified 1; pending 0/);
      const tamperCli = await runCli(['up'], cliEnv, tamper);
      expect(tamperCli.code).toBe(MIGRATION_EXIT.CHECKSUM);
      expect(tamperCli.stderr).not.toMatch(/CANARY/);
      const contendedLock = await acquireCoreMigrationLock(migratorConfig());
      try {
        const contended = await runCli(['up'], cliEnv, root);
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
