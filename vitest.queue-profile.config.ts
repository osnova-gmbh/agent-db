import { defineConfig } from 'vitest/config';

// Cross-repository integration requires the real immutable invoice bundle.
// Missing input fails explicitly; no tests are silently skipped by the default suites.
export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 30_000,
    include: ['tests/workspace/invoice-queue-page.cross-repo.test.ts'],
  },
});
