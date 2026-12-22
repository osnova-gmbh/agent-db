export const RELEASE_MANIFEST = {
  core: {
    schema: 'core',
    minRequiredVersion: '20261223001500',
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
      '20261223001500__action_approver_unscoped_grant',
    ],
  },
  components: {
    product: '0.1.0',
    schema: '20261223001500__action_approver_unscoped_grant',
    api: '0.1.0',
    queue: '12.27.0/37',
    openapi: '7246e13795969176c61ef4e050ea98471bc2ba0e1eb7887aa7dc482095506541',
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
    typescript: '5cfde27a7b0265d99d2bc17cdcdf9b049060eb8667775adb0a51fba9282f0f20',
    python: 'b81dbf5cb3f8bcdbcc3c9055f3d686651f00e9d30d6f28296d1a2ea7b35d58e8',
  },
} as const;
