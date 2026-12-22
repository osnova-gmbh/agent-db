export const RELEASE_MANIFEST = {
  core: {
    schema: 'core',
    minRequiredVersion: '20261223000100',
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
    ],
  },
  components: {
    product: '0.1.0',
    schema: '20261223000100__review_medium_fixes',
    api: '0.1.0',
    queue: '12.27.0/37',
    openapi: '9d745a0102de85446e41a7273f055820ff23c35a26dfe4c0bf0281e5438dfbeb',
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
    typescript: '95f925b58087be7c0690dab4b97b0880c2257c414dd94696b69ff2588297bef0',
    python: '5fa43405fcbc5016d0f6d0a5bdbd8244559083c9c217b820253264be1f4782d3',
  },
} as const;
