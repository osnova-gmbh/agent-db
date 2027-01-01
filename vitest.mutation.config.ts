import { defineConfig } from 'vitest/config';

// Focused configuration for the Stryker mutation gate: only the property suites
// that target the mutated pure-logic modules, so each mutant runs in milliseconds.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/workspace/property-*.unit.test.ts'],
    testTimeout: 30_000,
  },
});
