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
  pgboss: {
    package: '12.27.0',
    schema: 37,
  },
  contracts: {
    version: '1.0.0',
    openapiVersion: '1.0.0',
    artifacts: {
      'packages/contracts/generated/schemas.json':
        '33d91961741cb51c21e2d2da925dc77bd8caa78192eb67d7855fcabd2b9261c8',
      'packages/contracts/generated/openapi.json':
        'eb6b5ba4bd2d8044e69593ed8431553e8c2e341d3044560650b388979e49aecd',
      'packages/contracts/fixtures/smallest-valid.json':
        'dce1e727cd43d18752e910d2258a90f6d26b03af80bc137302c22a7be732be42',
    },
  },
} as const;
