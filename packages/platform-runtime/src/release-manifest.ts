export const RELEASE_MANIFEST = {
  core: {
    schema: 'core',
    minRequiredVersion: '20261231000100',
    migrations: [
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
      '20261231000100__lease_sweep_busy_queue_row',
    ],
  },
  components: {
    product: '0.1.0',
    schema: '20261231000100__lease_sweep_busy_queue_row',
    api: '0.1.0',
    queue: '12.27.0/37',
    openapi: '937279bb286aa8b577bad4ab9a2770335030f64aa6ee08b79c8e499d5e564b59',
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
    typescript: '55cb7b8eb6bdb45469b1c05d01e575c3ef2c095a53603cb062d584887e1eb5b2',
    python: '4aa82c2a6e7108b79411fa043ac286581ce1446387988734facd1a15404b0a58',
  },
} as const;
