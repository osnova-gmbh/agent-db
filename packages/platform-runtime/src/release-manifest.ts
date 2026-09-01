export const RELEASE_MANIFEST = {
  core: {
    schema: 'core',
    migrations: [
      '000001__core_hardening',
      '000002__core_bootstrap_tables',
      '000005__schema_migrations',
    ],
  },
  api: {
    package: '@agentdb/api',
    version: '0.0.0',
  },
  postgres: {
    major: 17,
  },
  pgboss: {
    package: '12.27.0',
    schema: 37,
  },
} as const;
