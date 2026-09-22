import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/integration/*.runtime.test.ts'],
    fileParallelism: false,
    testTimeout: 900_000,
  },
});
