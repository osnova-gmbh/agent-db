import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'tests/workspace/gate-slice-a-pg17.test.ts',
      'tests/workspace/packaged-runtime.test.ts',
      'tests/workspace/backup-restore.test.ts',
    ],
    environment: 'node',
    fileParallelism: false,
    maxWorkers: 1,
  },
});
