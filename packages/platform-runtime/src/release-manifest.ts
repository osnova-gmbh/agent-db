export const RELEASE_MANIFEST = {
  core: {
    schema: 'core',
    minRequiredVersion: '20261223001400',
    migrations: [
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
      '20261223001400__processing_item_hold_authority',
    ],
  },
  components: {
    product: '0.1.0',
    schema: '20261223001400__processing_item_hold_authority',
    api: '0.1.0',
    queue: '12.27.0/37',
    openapi: 'e67af9239ebc400dd859ddda48c547b0792a48397f4cbb66434d17de39e5e2c0',
    sdk: '1/0.1.12',
  },
  api: {
    package: '@agentdb/api',
    version: '0.1.0',
  },
  postgres: {
    major: 17,
    extensions: {
      required: [
        {
          name: 'pgcrypto',
          version: '1.3',
        },
        {
          name: 'citext',
          version: '1.6',
        },
        {
          name: 'pg_trgm',
          version: '1.6',
        },
        {
          name: 'btree_gist',
          version: '1.7',
        },
        {
          name: 'pg_stat_statements',
          version: '1.11',
        },
      ],
      optional: [
        {
          name: 'pgaudit',
          version: '17.1',
          profile: 'compliance',
        },
        {
          name: 'vector',
          version: '0.8.0',
          profile: 'derived/context-search',
        },
      ],
      prohibited: {
        names: ['pg_cron'],
        categories: [
          'untrusted-procedural-languages',
          'arbitrary-foreign-data-wrappers',
          'routine-runtime-superuser-authority',
        ],
      },
    },
  },
  pgboss: {
    package: '12.27.0',
    schema: 37,
  },
  generatedClients: {
    typescript: 'df4d4c546e487678ed615e7c55c005e0fbe374e8494eab7b0290d55b0a0d5b00',
    python: '081a4020d7fd12f3f4d11c7a69139e55898563f9f0ff5da9eb4d3d210a4f3175',
  },
} as const;
