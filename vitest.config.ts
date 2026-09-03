import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 30_000,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: [
            'tests/workspace/**/*.unit.test.ts',
            'tests/workspace/**/*.static.test.ts',
            'tests/workspace/**/*.meta.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'contract',
          include: ['tests/workspace/**/*.contract.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'architecture',
          include: ['tests/workspace/**/*.arch.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'postgres',
          include: ['tests/workspace/**/*.postgres.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'object-store',
          include: ['tests/workspace/**/*.object-store.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'stack',
          include: ['tests/workspace/**/*.stack.test.ts'],
        },
      },
    ],
  },
});
