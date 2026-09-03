import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'tests/workspace/lockfile.test.ts',
      'tests/workspace/m1-contracts.test.ts',
      'tests/workspace/m2-contracts.test.ts',
      'tests/workspace/m3-contracts.test.ts',
      'tests/workspace/m4-contracts.test.ts',
      'tests/workspace/m5-contracts.test.ts',
      'tests/workspace/sprint-014-contract-generation.test.ts',
      'tests/workspace/schema-registry.test.ts',
      'tests/workspace/migration-input.test.ts',
      'tests/workspace/role-contract.test.ts',
      'tests/workspace/security-audit.test.ts',
      'tests/workspace/toolchain-versions.test.ts',
    ],
    environment: 'node',
    fileParallelism: false,
    maxWorkers: 1,
  },
});
