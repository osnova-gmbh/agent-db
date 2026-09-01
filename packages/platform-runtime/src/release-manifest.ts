export const RELEASE_MANIFEST = {
  core: {
    schema: 'core',
    migrations: ['000001__core_hardening', '000002__core_bootstrap_tables'],
  },
  api: {
    package: '@agentdb/api',
    version: '0.0.0',
  },
  postgres: {
    major: 17,
    extensions: {
      baseline: [
        { name: 'pgcrypto', version: '1.3' },
        { name: 'citext', version: '1.6' },
        { name: 'pg_trgm', version: '1.6' },
        { name: 'btree_gist', version: '1.7' },
        { name: 'pg_stat_statements', version: '1.11' },
      ],
      optionalProfiles: {
        compliance: [{ name: 'pgaudit', version: '1.7.0' }],
        'context-search': [{ name: 'vector', version: '0.8.0' }],
      },
      prohibitedByDefault: {
        names: ['pg_cron'],
        categories: [
          'untrusted-procedural-language',
          'arbitrary-foreign-data-wrapper',
          'routine-runtime-superuser',
        ],
      },
    },
  },
  pgboss: {
    package: '12.27.0',
    schema: 37,
  },
} as const;
