export const RELEASE_MANIFEST = {
  core: { schema: 'core', migrations: ['000001__core_hardening', '000002__core_bootstrap_tables'] },
  api: { package: '@agentdb/api', version: '0.0.0' },
  contracts: { package: '@agentdb/contracts', version: '1.0.0' },
  openapi: { version: '1.0.0' },
  artifacts: {
    'packages/contracts/generated/schemas/AgentDbId.schema.json':
      '1c55e3508c78cf1db515b38b220119e4074c6084ad4620a4342adbb2371d25c4',
    'packages/contracts/generated/fixtures/AgentDbId.json':
      '2ce0fd74e4557f8675e55fd4b75f50bc4b50badde34dee0143543e2eb97117db',
    'packages/contracts/generated/schemas/IsoTimestamp.schema.json':
      'cb7b7618c8076f265c617efd360e09edb7a36fa44f844600690a0859a51ba3c6',
    'packages/contracts/generated/fixtures/IsoTimestamp.json':
      '45ea478549699f3965168f41615d8e698ab16ab81868099188ca9d68a2e45835',
    'packages/contracts/generated/schemas/RequestIdentity.schema.json':
      'db2262f671d9104a65c02824b83e66f3fb90f9e6887620430c261b51fb1fbd75',
    'packages/contracts/generated/fixtures/RequestIdentity.json':
      '8a346345d6ec42c00b5da22cdde71ef818004e04bad4517375079da552127564',
    'packages/contracts/generated/schemas/AgentDbError.schema.json':
      '413114ec475e37d547bfb58a0a0010fab65cbd708e99d43dccd79a161f84a446',
    'packages/contracts/generated/fixtures/AgentDbError.json':
      '50135bcc0fa74f98d0d6739684ebc2ca6d3d1696f6a1e17a335043e6b3ebc496',
    'packages/contracts/generated/schemas/EventEnvelope.schema.json':
      '6a8900839d72878e2eb65ade3fd7f1f479d9b8458da8efb1c651fdf7a132ea2e',
    'packages/contracts/generated/fixtures/EventEnvelope.json':
      'a66a11c0a50df182fc045260a0ca993b09f5faa940de6d3e359b4d38d154e05b',
    'packages/contracts/generated/schemas/ArtifactDescriptor.schema.json':
      '849ea3bd69f8e37f5e92f64978a43cbee2e6fbd05c9ae6d67db9d45a20b00604',
    'packages/contracts/generated/fixtures/ArtifactDescriptor.json':
      '43dbc41ba38b40b97f22bd3e1e56b1250085d0489712021b85845183ad9c26af',
    'packages/contracts/generated/openapi.json':
      '20a61bf898522e487de6707d8085483c8a9e8ce8478ced2131464c30e2755ea4',
  },
  postgres: { major: 17 },
  pgboss: { package: '12.27.0', schema: 37 },
} as const;
