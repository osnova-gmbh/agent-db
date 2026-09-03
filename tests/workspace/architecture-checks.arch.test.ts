import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { validateDependencies } from '../../scripts/check-dependencies.mjs';
import { validateSourceBoundaries } from '../../scripts/check-source-boundaries.mjs';
import { runArchitectureFixtures } from '../../scripts/run-architecture-fixtures.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));

describe('dedicated architecture checks', () => {
  it('accepts the repository dependency graph and source boundaries', async () => {
    await expect(validateDependencies(root)).resolves.toEqual([]);
    await expect(validateSourceBoundaries(root)).resolves.toEqual([]);
  });

  it('rejects each isolated forbidden fixture with its owning diagnostic', async () => {
    await expect(runArchitectureFixtures(root)).resolves.toEqual([]);
  }, 120_000);
});
