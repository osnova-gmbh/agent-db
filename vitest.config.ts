import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'packages/*/src/**/*.test.ts', 'services/*/src/**/*.test.ts'],
    exclude: [
      'node_modules/**',
      'dist/**',
      'tests/workspace/core-bootstrap.test.ts',
      'tests/workspace/capability-types.test.ts',
    ],
    environment: 'node',
    fileParallelism: false,
    maxWorkers: 1,
  },
});
