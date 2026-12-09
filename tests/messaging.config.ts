import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'tests/workspace/messaging.postgres.test.ts',
      'tests/workspace/message-host.unit.test.ts',
    ],
    fileParallelism: false,
    maxWorkers: 1,
    hookTimeout: 600_000,
    testTimeout: 30_000,
    provide: { agentdbFixtureTimings: true },
  },
});
