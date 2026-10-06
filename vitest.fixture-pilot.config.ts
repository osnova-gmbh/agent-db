import { defineConfig } from 'vitest/config';

const mode = process.env['AGENTDB_FIXTURE_PILOT_MODE'] ?? 'reuse';
if (mode !== 'cold' && mode !== 'reuse') {
  throw new Error('AGENTDB_FIXTURE_PILOT_MODE must be cold or reuse');
}
const reuse = mode === 'reuse';

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 30_000,
    provide: { agentdbFixtureTimings: true },
    globalSetup: reuse ? ['./tests/workspace/postgres-baseline.setup.ts'] : [],
    include: [
      'tests/workspace/claim-materialization.concurrency.postgres.test.ts',
      'tests/workspace/principal-directory.postgres.test.ts',
      'tests/workspace/compiled-context-exact.storage.postgres.test.ts',
      ...(reuse ? ['tests/workspace/postgres-baseline.postgres.test.ts'] : []),
    ],
  },
});
