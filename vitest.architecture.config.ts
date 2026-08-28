import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'tests/workspace/architecture-boundaries.test.ts',
      'tests/workspace/architecture-checks.test.ts',
    ],
    environment: 'node',
    fileParallelism: false,
    maxWorkers: 1,
  },
});
