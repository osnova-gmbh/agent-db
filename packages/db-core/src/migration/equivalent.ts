import type pg from 'pg';
import type { DiscoveredMigration } from './discover.js';
import { MigrationInputError } from './errors.js';

/**
 * Two released migrations that make the same change on parallel release lines.
 *
 * Both files stay in the corpus unchanged (the history is append-only), but an
 * installation executes only one of them: the runner records the other in the
 * ledger without executing it. `reconciledBy` is the later migration that brings
 * an installation which executed `released` to the state of `preferred`.
 *
 * The rule applies only to the exact files pinned here by identity and checksum;
 * any other file is executed as usual.
 */
export type EquivalentMigrations = {
  /** The older migration, released first on another line. */
  released: { identity: string; sha256: string };
  /** The migration this line executes when neither has run. */
  preferred: { identity: string; sha256: string };
  /** Required whenever `preferred` is recorded without being executed. */
  reconciledBy: { identity: string; sha256: string };
};

export const EQUIVALENT_MIGRATIONS: readonly EquivalentMigrations[] = [
  {
    // main hotfix: revokes the runtime roles' writes on the authority tables.
    released: {
      identity: '20261221000100__runtime_role_authority_writes',
      sha256: '5944051f7f4e65038929b5de32370e19cfc0b6c15d8ca861592fe480ecb845b7',
    },
    // staging: the same revocation, keeping module-scoped grant inserts behind a guard.
    preferred: {
      identity: '20261223001100__runtime_role_authority_writes',
      sha256: '01478989375a6c1b08a468c6a49674f91b8c4ac660d7becabd03179ddb9efa8f',
    },
    reconciledBy: {
      identity: '20261223002000__reconcile_runtime_role_authority_writes',
      sha256: '627ccf9fcd5987f4ee92c34c8afea6a1593e77a1931ec452702a81be353b1fc3',
    },
  },
];

/**
 * How applyPending treats one pending migration:
 *   - `record`: insert the ledger row without executing the SQL;
 *   - `defer`: skip it here; its ledger row goes into the transaction of the
 *     migration that lists it in `alsoRecord`;
 *   - `execute` with `alsoRecord`: execute, and record the listed equivalents in
 *     the same transaction, so a ledger row of an unexecuted migration never
 *     exists without the row of the migration that made its change.
 */
export type EquivalentStep =
  | { kind: 'record'; equivalentOf: string }
  | { kind: 'defer'; equivalentOf: string }
  | { kind: 'execute'; alsoRecord: DiscoveredMigration[] };

const matches = (migration: DiscoveredMigration | undefined, pin: { sha256: string }) =>
  migration !== undefined && migration.sha256 === pin.sha256;

const versionOf = (identity: string) => identity.slice(0, 14);

/**
 * Decides, for the pending batch, which pinned equivalent migrations are executed,
 * recorded or deferred. `appliedVersions` is the set of versions already in the ledger.
 */
export function planEquivalentMigrations(
  pending: readonly DiscoveredMigration[],
  appliedVersions: ReadonlySet<string>,
  rules: readonly EquivalentMigrations[] = EQUIVALENT_MIGRATIONS,
): Map<string, EquivalentStep> {
  const byIdentity = new Map(pending.map((migration) => [migration.identity, migration]));
  const plan = new Map<string, EquivalentStep>();
  for (const rule of rules) {
    const released = byIdentity.get(rule.released.identity);
    const preferred = byIdentity.get(rule.preferred.identity);
    const releasedPending = matches(released, rule.released);
    const preferredPending = matches(preferred, rule.preferred);
    const releasedApplied = appliedVersions.has(versionOf(rule.released.identity));
    const preferredApplied = appliedVersions.has(versionOf(rule.preferred.identity));

    if (releasedPending && preferredPending) {
      // Neither has run: execute the preferred one and record the released one with it.
      plan.set(rule.released.identity, { kind: 'defer', equivalentOf: rule.preferred.identity });
      plan.set(rule.preferred.identity, { kind: 'execute', alsoRecord: [released!] });
    } else if (releasedPending && preferredApplied) {
      plan.set(rule.released.identity, { kind: 'record', equivalentOf: rule.preferred.identity });
    } else if (preferredPending && releasedApplied) {
      const reconciled =
        appliedVersions.has(versionOf(rule.reconciledBy.identity)) ||
        matches(byIdentity.get(rule.reconciledBy.identity), rule.reconciledBy);
      if (!reconciled) {
        throw new MigrationInputError(
          'SEQUENCE',
          `migration ${rule.preferred.identity} needs ${rule.reconciledBy.identity}`,
          { identity: rule.preferred.identity, digest: rule.preferred.sha256 },
        );
      }
      plan.set(rule.preferred.identity, { kind: 'record', equivalentOf: rule.released.identity });
    }
  }
  return plan;
}

export async function loadAppliedVersions(client: pg.Client): Promise<Set<string>> {
  const result = await client.query('SELECT version FROM core.schema_migrations');
  return new Set(result.rows.map((row) => String(row.version)));
}
