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
  },
  extensions: {
    system: ['plpgsql'],
    baseline: [
      { name: 'pgcrypto', version: '1.3' },
      { name: 'citext', version: '1.6' },
      { name: 'pg_trgm', version: '1.6' },
      { name: 'btree_gist', version: '1.7' },
      { name: 'pg_stat_statements', version: '1.11' },
    ],
    profiles: {
      compliance: [{ name: 'pgaudit', version: '1.7' }],
      'derived/context-search': [{ name: 'vector', version: '0.8.1' }],
    },
    prohibitedByDefault: [
      { class: 'timer-scheduler', names: ['pg_cron'] },
      { class: 'untrusted-procedural-languages', namePattern: '^pl.*u$' },
      { class: 'arbitrary-foreign-data-wrappers', namePattern: '_fdw$' },
      { class: 'routine-runtime-superuser-authority' },
    ],
  },
  pgboss: {
    package: '12.27.0',
    schema: 37,
  },
} as const;
