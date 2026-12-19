export const RELEASE_MANIFEST = {
  core: {
    schema: 'core',
    minRequiredVersion: '20261218000900',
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
    ],
  },
  components: {
    product: '0.1.0',
    schema: '20261218000900__event_envelopes_signals_and_evolution',
    api: '0.1.0',
    queue: '12.27.0/37',
    openapi: '281dc919ffdf4555d004471b3e9d9aea2166c35acdd62150c23de78e145b9abd',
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
    typescript: '2ea9b276f02a5a2988fc00c015f01890af3cf7c8c191183a1dd7c2a9c121ecdc',
    python: '5b19bce948634dc2f712117f189d403078a7353bc454dff60adc5b2e6c8de817',
  },
} as const;
