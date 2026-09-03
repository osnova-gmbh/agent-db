import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'tests/workspace/gate-slice-a-pg17.test.ts',
      'tests/workspace/gate-slice-014-abe.test.ts',
      'tests/workspace/gate-slice-014-h.test.ts',
    ],
    environment: 'node',
    fileParallelism: false,
    maxWorkers: 1,
  },
});
