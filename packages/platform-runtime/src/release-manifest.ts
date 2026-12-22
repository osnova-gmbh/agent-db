export const RELEASE_MANIFEST = {
  core: {
    schema: 'core',
    minRequiredVersion: '20261222200000',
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
      '20261222200000__worker_protected_action_commands',
    ],
  },
  components: {
    product: '0.1.0',
    schema: '20261222200000__worker_protected_action_commands',
    api: '0.1.0',
    queue: '12.27.0/37',
    openapi: '4784a9a34c1cf911a403ffa5e1eaf7543d6bc3f53056694116c867701c87e799',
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
    typescript: '2f0cb7d0fd4468179bdf03a4da4373202756f9a58edf2b33c8a420ca3ae5a702',
    python: '67b4f2b7288420bab514c61c68fea28e1ee61c89f8d0f39e0614c991ad920609',
  },
} as const;
