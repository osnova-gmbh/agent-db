export const RELEASE_MANIFEST = {
  core: {
    schema: 'core',
    migrations: [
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
    ],
  },
  components: {
    product: '0.0.0',
    schema: '000017__m1_schema_version',
    api: '0.0.0',
    queue: '12.27.0/37',
    openapi: '0.0.0',
    sdk: '0.0.0',
  },
  api: {
    package: '@agentdb/api',
    version: '0.0.0',
  },
  postgres: {
    major: 17,
    extensions: {
      required: [
        { name: 'pgcrypto', version: '1.3' },
        { name: 'citext', version: '1.6' },
        { name: 'pg_trgm', version: '1.6' },
        { name: 'btree_gist', version: '1.7' },
        { name: 'pg_stat_statements', version: '1.11' },
      ],
      optional: [
        { name: 'pgaudit', version: '17.1', profile: 'compliance' },
        { name: 'vector', version: '0.8.0', profile: 'derived/context-search' },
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
} as const;
