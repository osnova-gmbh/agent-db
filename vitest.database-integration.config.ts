import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'tests/workspace/compose-postgres.test.ts',
      'tests/workspace/migration-runner.test.ts',
      'tests/workspace/pgboss-spike.test.ts',
      'tests/workspace/queue-install.test.ts',
      'tests/workspace/m1-admin-http.test.ts',
      'tests/workspace/m1-identity-events.test.ts',
      'tests/workspace/m2-publication-runs.test.ts',
      'tests/workspace/m3-cases.test.ts',
      'tests/workspace/m3-waits-resume.test.ts',
      'tests/workspace/m4-context-artifacts.test.ts',
      'tests/workspace/m4-actions.test.ts',
      'tests/workspace/m5-tenant-role-matrix.test.ts',
      'tests/workspace/m5-restart-recovery.test.ts',
      'tests/workspace/m5-recovery-freeze.test.ts',
      'tests/workspace/coordinator-safety.test.ts',
      'tests/workspace/coordinator-scheduler-security.test.ts',
      'tests/workspace/roles-provision.test.ts',
      'tests/workspace/runtime-pools-pg17.test.ts',
      'tests/workspace/principal-directory.integration.test.ts',
    ],
    environment: 'node',
    fileParallelism: false,
    maxWorkers: 1,
  },
});
