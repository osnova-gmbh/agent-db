import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';
import { GATES, safeDiagnostic } from '../../scripts/validate-foundation.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const port = 55440;
const loginRoles = [
  'agentdb_migrator',
  'agentdb_queue_migrator',
  'agentdb_health',
  'agentdb_api',
  'agentdb_queue_api',
  'agentdb_coordinator',
  'agentdb_queue_coordinator',
] as const;
const rolePasswords = Object.fromEntries(
  loginRoles.map((role) => [role, `slice-a-${role}-canary-do-not-print`]),
) as Record<(typeof loginRoles)[number], string>;

function runGate(env: NodeJS.ProcessEnv) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/validate-foundation.mjs'], {
      cwd: repoRoot,
      env,
      shell: false,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

describe('foundation bootstrap on PostgreSQL 17', () => {
  it('passes all gates without health memberships and diagnoses a PUBLIC violation', async () => {
    const env = {
      ...process.env,
      AGENTDB_COMPOSE_PROJECT: 'agentdb-slice-a-gate',
      AGENTDB_PG_VOLUME: 'agentdb_slice_a_gate_pg',
      AGENTDB_PG_NETWORK: 'agentdb_slice_a_gate_net',
      AGENTDB_PG_HOST: '127.0.0.1',
      POSTGRES_HOST_PORT: String(port),
      POSTGRES_DB: 'agentdb',
      AGENTDB_API_PROBE_PORT: '15511',
      AGENTDB_COORDINATOR_PROBE_PORT: '15512',
      [ROLE_CANARY_ENV]: 'slice-a-unused-fallback-canary-do-not-print',
      ...Object.fromEntries(
        loginRoles.map((role) => [`AGENTDB_PASSWORD_${role}`, rolePasswords[role]]),
      ),
    };
    const expectedSecrets = [...Object.values(rolePasswords), env[ROLE_CANARY_ENV]];
    expect(new Set(Object.values(rolePasswords)).size).toBe(loginRoles.length);
    await composeReset({ paths, env });
    try {
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
      for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
      const migration = await runCoreMigrations(repoRoot, {
        host: '127.0.0.1',
        port,
        database: 'agentdb',
        user: 'agentdb_migrator',
        password: rolePasswords.agentdb_migrator,
      });
      expect(migration.applied.map((row) => row.identity)).toEqual([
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
      for (const sql of queueInstallPreludeStatements()) await composeQuery(sql, { paths, env });
      await installQueueSchema({
        host: '127.0.0.1',
        port,
        database: 'agentdb',
        user: 'agentdb_queue_migrator',
        password: rolePasswords.agentdb_queue_migrator,
      });
      for (const sql of queueOwnershipAndGrantStatements()) await composeQuery(sql, { paths, env });

      const memberships = await composeQuery(
        "SELECT count(*) FROM pg_auth_members am JOIN pg_roles r ON r.oid = am.member WHERE r.rolname = 'agentdb_health';",
        { paths, env },
      );
      expect(memberships.stdout).toMatch(/\b0\b/);
      const passing = await runGate(env);
      expect(passing.code, `${passing.stdout}\n${passing.stderr}`).toBe(0);
      const records = passing.stdout
        .trim()
        .split(/\r?\n/)
        .map((line) => JSON.parse(line));
      expect(records.filter((row) => row.status === 'PASS').map((row) => row.gate)).toEqual(GATES);
      expect(records.at(-1)).toMatchObject({ passed: 8, total: 8, summary: '8/8 passed' });
      for (const secret of expectedSecrets) {
        expect(`${passing.stdout}${passing.stderr}`).not.toContain(secret);
        expect(safeDiagnostic(new Error(`credential=${secret}`), env)).not.toContain(secret);
      }

      await composeQuery('GRANT CREATE ON SCHEMA public TO PUBLIC;', { paths, env });
      const failing = await runGate(env);
      expect(failing.code).not.toBe(0);
      expect(failing.stdout).toContain('public-not-writable');
      expect(failing.stdout).toContain('PUBLIC can CREATE in schema public');
      for (const secret of expectedSecrets) {
        expect(`${failing.stdout}${failing.stderr}`).not.toContain(secret);
      }
    } finally {
      await composeReset({ paths, env });
    }
  }, 240_000);
});
