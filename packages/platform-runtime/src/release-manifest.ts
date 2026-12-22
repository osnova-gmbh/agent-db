export const RELEASE_MANIFEST = {
  core: {
    schema: 'core',
    minRequiredVersion: '20261223000500',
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
    ],
  },
  components: {
    product: '0.1.0',
    schema: '20261223000500__processing_intakes_and_human_decisions',
    api: '0.1.0',
    queue: '12.27.0/37',
    openapi: '9bd6c5b28c800cbf221f4c28f800dd675bb8e9cfe5d380ec819d6f799127fee5',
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
    typescript: 'b9e17e743bf2941da327622d0553a0e34dcd7e67124dd7dc4ffb1af8ca869cee',
    python: '00e8a141b97ee904a2c14d978d8f1b0744b52bb037be61d4a60817ff91ec5bb2',
  },
} as const;
