export const RELEASE_MANIFEST = {
  core: {
    schema: 'core',
    migrations: ['000001__core_hardening', '000002__core_bootstrap_tables'],
  },
  api: {
    package: '@agentdb/api',
    version: '0.0.0',
  },
  contracts: {
    jsonSchema: {
      version: '1.0.0',
      sha256: 'bcaf207efdaf6fb4dc4391e4c553906732e43b8c79b20d7eee9f9ce44e577ed0',
    },
    openapi: {
      version: '1.0.0',
      sha256: 'e724483391a9bacbc28b53b16d896b5627f9d9d6f92ac603d2066b618d00e142',
    },
    fixtures: {
      version: '1.0.0',
      sha256: '8f68955218649e467c4f66d11c398211675d97f83dc7dc4d3d6b50a67121fd0e',
    },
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
