import { defineConfig } from 'vitest/config';
import {
  POSTGRES_FIXTURE_PROOFS,
  REUSABLE_POSTGRES_FILES,
} from './tests/postgres-fixture-files.ts';
import { fixtureWorkers } from './tests/postgres-fixture-workers.ts';

const mode = process.env['AGENTDB_FIXTURE_PILOT_MODE'] ?? 'reuse';
if (mode !== 'cold' && mode !== 'reuse')
  throw new Error('AGENTDB_FIXTURE_PILOT_MODE must be cold or reuse');
const reuse = mode === 'reuse';
const workers = fixtureWorkers(process.env['AGENTDB_POSTGRES_WORKERS']);

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: reuse && workers > 1,
    maxWorkers: reuse ? workers : 1,
    pool: 'forks',
    isolate: true,
    testTimeout: 30_000,
    provide: { agentdbFixtureTimings: true },
    globalSetup: reuse ? ['./tests/workspace/postgres-baseline.setup.ts'] : [],
    include: [...REUSABLE_POSTGRES_FILES, ...(reuse ? [POSTGRES_FIXTURE_PROOFS] : [])],
  },
});
