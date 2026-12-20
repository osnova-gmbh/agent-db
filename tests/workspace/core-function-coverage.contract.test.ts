import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM script without declarations
import {
  inventory,
  trackedCoreNames,
  TRACKED_DOC,
} from '../../scripts/core-function-inventory.mjs';

/**
 * Regression guard for the PG17 baseline rewrite (#397): the API called command functions
 * no migration defined (core.cmd_create_tenant, core.cmd_create_publisher,
 * core.get_module_readiness, ...) and failed with HTTP 500 at runtime. Every
 * `core.<name>(...)` the TypeScript code calls must be defined by migrations/core or be an
 * open, tracked gap in docs/db/missing-core-functions.md.
 */
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

type Inventory = {
  called: Map<string, Set<string>>;
  defined: Set<string>;
  missing: Map<string, Set<string>>;
};

describe('core function coverage', () => {
  const { called, defined, missing } = inventory(repoRoot) as Inventory;
  const tracked = trackedCoreNames(repoRoot) as Set<string>;

  it('finds the calls and definitions it checks', () => {
    expect(called.size).toBeGreaterThan(100);
    for (const name of ['cmd_create_tenant', 'cmd_create_publisher', 'get_module_readiness']) {
      expect(called.has(name), name).toBe(true);
      expect(defined.has(name), name).toBe(true);
    }
  });

  it('defines every called function except the tracked open gaps', () => {
    const untracked = [...missing]
      .filter(([name]) => !tracked.has(name))
      .map(([name, files]) => `core.${name} <- ${[...files].join(', ')}`);
    expect(
      untracked,
      `define these in a new migration (or, for a pre-existing gap, run node scripts/core-function-inventory.mjs --write to track it in ${TRACKED_DOC})`,
    ).toEqual([]);
  });

  it('keeps the tracked list honest', () => {
    const closed = [...tracked].filter((name) => defined.has(name));
    expect(closed, `now defined: remove from ${TRACKED_DOC}`).toEqual([]);
    const stale = [...tracked].filter((name) => !called.has(name));
    expect(stale, `no longer called: remove from ${TRACKED_DOC}`).toEqual([]);
  });
});
