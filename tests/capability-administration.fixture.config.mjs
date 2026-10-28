import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/workspace/capability-administration.fixture.ts'],
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 2_040_000,
  },
});
