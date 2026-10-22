import { defineConfig } from 'vitest/config';

// Opt-in cross-repository proof: all three approved bundle paths are required.
export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 60_000,
    include: ['tests/workspace/invoice-current-release.cross-repo.test.ts'],
  },
});
