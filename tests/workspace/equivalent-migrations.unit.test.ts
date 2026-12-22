import { describe, expect, it } from 'vitest';
import {
  EQUIVALENT_MIGRATIONS,
  MigrationInputError,
  planEquivalentMigrations,
  type DiscoveredMigration,
} from '../../packages/db-core/src/migration/index.ts';

const [rule] = EQUIVALENT_MIGRATIONS;
const pin = (p: { identity: string; sha256: string }): DiscoveredMigration => ({
  version: p.identity.slice(0, 14),
  slug: p.identity.slice(16),
  identity: p.identity,
  filename: `${p.identity}.sql`,
  path: `/migrations/core/${p.identity}.sql`,
  sha256: p.sha256,
  digest: p.sha256,
});
const released = pin(rule!.released);
const preferred = pin(rule!.preferred);
const reconciled = pin(rule!.reconciledBy);
const v = (m: DiscoveredMigration) => m.version;

describe('equivalent migration plan', () => {
  it('executes the preferred migration on a fresh installation and records the released one with it', () => {
    const plan = planEquivalentMigrations([released, preferred, reconciled], new Set());
    expect(plan.get(released.identity)).toEqual({
      kind: 'defer',
      equivalentOf: preferred.identity,
    });
    expect(plan.get(preferred.identity)).toEqual({ kind: 'execute', alsoRecord: [released] });
    expect(plan.has(reconciled.identity)).toBe(false);
  });

  it('records the preferred migration when the released one already ran', () => {
    const plan = planEquivalentMigrations([preferred, reconciled], new Set([v(released)]));
    expect(plan.get(preferred.identity)).toEqual({
      kind: 'record',
      equivalentOf: released.identity,
    });
  });

  it('refuses to record the preferred migration without the reconciliation', () => {
    expect(() => planEquivalentMigrations([preferred], new Set([v(released)]))).toThrow(
      MigrationInputError,
    );
    expect(
      planEquivalentMigrations([preferred], new Set([v(released), v(reconciled)])).get(
        preferred.identity,
      ),
    ).toEqual({ kind: 'record', equivalentOf: released.identity });
  });

  it('records the released migration when the preferred one already ran', () => {
    const plan = planEquivalentMigrations([released, reconciled], new Set([v(preferred)]));
    expect(plan.get(released.identity)).toEqual({
      kind: 'record',
      equivalentOf: preferred.identity,
    });
  });

  it('executes either member normally when the other is absent', () => {
    expect(planEquivalentMigrations([released], new Set()).size).toBe(0);
    expect(planEquivalentMigrations([preferred], new Set()).size).toBe(0);
  });

  it('ignores files whose checksum differs from the pin', () => {
    const edited = { ...released, sha256: '0'.repeat(64) };
    expect(planEquivalentMigrations([edited, preferred], new Set()).size).toBe(0);
    expect(planEquivalentMigrations([edited], new Set([v(preferred)])).size).toBe(0);
  });
});
