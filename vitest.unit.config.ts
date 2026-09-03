import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'tests/workspace/antisuppression.test.ts',
      'tests/workspace/component-compatibility.test.ts',
      'tests/workspace/compose-host-ports.test.ts',
      'tests/workspace/gate-manifest.test.ts',
      'tests/workspace/import-smoke.test.ts',
      'tests/workspace/m1-event-hashes.test.ts',
      'tests/workspace/extension-manifest.test.ts',
      'tests/workspace/literate-readme.test.ts',
      'tests/workspace/pristine-gates.test.ts',
      'tests/workspace/probes.test.ts',
      'tests/workspace/runtime-pools.test.ts',
      'tests/workspace/shell-lifecycle.test.ts',
      'tests/workspace/sprint-014-release-gaps.test.ts',
      'tests/workspace/deployment-config.test.ts',
      'tests/workspace/docker-naming.test.ts',
      'tests/workspace/static-gates.test.ts',
      'tests/workspace/verify-worktree.test.ts',
      'tests/workspace/workspace-layout.test.ts',
      'tests/workspace/m5-metrics.test.ts',
      'tests/workspace/artifact-store-s3.unit.test.ts',
      'tests/workspace/artifact-store-minio.integration.test.ts',
      'tests/workspace/observability-foundation.test.ts',
    ],
    environment: 'node',
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 30_000,
  },
});
