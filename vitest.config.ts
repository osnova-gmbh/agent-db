import { defineConfig } from 'vitest/config';
import {
  POSTGRES_FIXTURE_PROOFS,
  REUSABLE_POSTGRES_FILES,
} from './tests/postgres-fixture-files.ts';
import { fixtureWorkers } from './tests/postgres-fixture-workers.ts';

const postgresWorkers = fixtureWorkers(process.env['AGENTDB_POSTGRES_WORKERS']);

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
          exclude: [...REUSABLE_POSTGRES_FILES, POSTGRES_FIXTURE_PROOFS],
        },
      },
      {
        extends: true,
        test: {
          name: 'postgres-reuse',
          include: [...REUSABLE_POSTGRES_FILES, POSTGRES_FIXTURE_PROOFS],
          fileParallelism: postgresWorkers > 1,
          maxWorkers: postgresWorkers,
          pool: 'forks',
          isolate: true,
          sequence: { groupOrder: 1 },
          provide: { agentdbFixtureTimings: true },
          globalSetup: ['./tests/workspace/postgres-baseline.setup.ts'],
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
