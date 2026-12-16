import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { expect, it } from 'vitest';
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
import { composeUp } from '../../scripts/compose.mjs';
import { createProofContext, closeProofContext } from '../../scripts/pgboss-proof/context.mjs';

it('upgrades populated schema-145 reconciliation records without modifying prior migrations', async () => {
  const ctx = await createProofContext();
  const admin = new pg.Client({
    ...ctx.connection('agentdb_local'),
    password: ctx.env.POSTGRES_PASSWORD,
  });
  const root = fileURLToPath(new URL('../..', import.meta.url));
  try {
    await composeUp({ paths: ctx.paths, env: ctx.env });
    await admin.connect();
    for (const sql of provisionRoleStatements(ctx.env)) await admin.query(sql);
    for (const sql of databaseHardenStatements()) await admin.query(sql);
    await admin.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
    const lock = await acquireCoreMigrationLock(ctx.connection('agentdb_migrator'));
    try {
      await ensureLedger(lock.client);
      const before = discoverCoreMigrations(root).filter((migration) => migration.sequence <= 145);
      await applyPending(lock.client, before.slice((await loadApplied(lock.client)).length));
    } finally {
      await lock.release();
    }
    const marker = randomUUID();
    await admin.query(
      `INSERT INTO core.action_reconciliation_dispositions
      (tenant_id,action_id,disposition) VALUES ($1,$2,'applied'),($3,$2,'unknown')`,
      [randomUUID(), marker, randomUUID()],
    );
    const prior = (
      await admin.query('SELECT identity,digest FROM core.schema_migrations ORDER BY sequence')
    ).rows;
    const result = await runCoreMigrations(root, ctx.connection('agentdb_migrator'), {
      mode: 'up',
    });
    expect(result.applied.map((migration) => migration.identity)).toEqual([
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
    expect(
      (
        await admin.query(
          'SELECT identity,digest FROM core.schema_migrations WHERE sequence <=145 ORDER BY sequence',
        )
      ).rows,
    ).toEqual(prior);
    expect(
      (
        await admin.query(
          'SELECT disposition FROM core.action_reconciliation_dispositions WHERE action_id=$1 ORDER BY disposition',
          [marker],
        )
      ).rows,
    ).toEqual([{ disposition: 'applied' }, { disposition: 'unknown' }]);
    expect(
      (
        await admin.query(`SELECT relrowsecurity,relforcerowsecurity FROM pg_class
      WHERE oid='core.action_reconciliation_dispositions'::regclass`)
      ).rows[0],
    ).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
    for (const role of ['agentdb_api', 'agentdb_coordinator']) {
      const client = new pg.Client(ctx.connection(role));
      await client.connect();
      try {
        expect(
          (await client.query('SELECT * FROM core.action_reconciliation_dispositions')).rows,
        ).toEqual([]);
        await expect(
          client.query(
            `UPDATE core.action_reconciliation_dispositions SET disposition='reconciled'`,
          ),
        ).rejects.toMatchObject({ code: '42501' });
      } finally {
        await client.end();
      }
    }
  } finally {
    await admin.end().catch(() => undefined);
    await closeProofContext(ctx);
  }
}, 240_000);
