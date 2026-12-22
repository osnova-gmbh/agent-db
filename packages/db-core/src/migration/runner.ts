import { readFileSync } from 'node:fs';
import pg from 'pg';
import { discoverCoreMigrations, type DiscoveredMigration } from './discover.js';
import { loadAppliedVersions, planEquivalentMigrations } from './equivalent.js';
import { MigrationInputError } from './errors.js';
import { acquireCoreMigrationLock, type LockSession } from './lock.js';

export const LEDGER_TABLE = 'core.schema_migrations';

export type AppliedMigration = {
  version: string;
  slug: string;
  sha256: string;
  identity: string;
  digest: string;
  appliedAt?: Date;
};

export type RunnerResult = {
  applied: DiscoveredMigration[];
  verified: AppliedMigration[];
  pending: DiscoveredMigration[];
};

export type RunCoreMigrationsOptions = {
  mode?: 'up' | 'status' | 'verify';
  /**
   * Invoked once the session advisory lock is held, before any ledger or
   * migration work. Lets a CLI register signal handlers that release the lock
   * so a SIGINT/SIGTERM cannot leave the mutation section half-open.
   */
  onLock?: (lock: LockSession) => void | Promise<void>;
};

const ENSURE_LEDGER_SQL = `
CREATE SCHEMA IF NOT EXISTS core AUTHORIZATION agentdb_owner;
CREATE TABLE IF NOT EXISTS core.schema_migrations (
  version text PRIMARY KEY CHECK (version ~ '^[0-9]{14}$'),
  slug text NOT NULL CHECK (slug ~ '^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$'),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE core.schema_migrations OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.schema_migrations FROM PUBLIC;
`;

export async function withMigratorClient<T>(
  config: pg.ClientConfig,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const client = new pg.Client(config);
  await client.connect();
  try {
    await client.query('SET ROLE agentdb_owner');
    return await fn(client);
  } finally {
    await client.end();
  }
}

export const withMigratorSession = withMigratorClient;

export async function ensureLedger(client: pg.Client): Promise<void> {
  await client.query(ENSURE_LEDGER_SQL);
}

export async function loadApplied(client: pg.Client): Promise<AppliedMigration[]> {
  const result = await client.query(
    'SELECT version, slug, sha256, applied_at FROM core.schema_migrations ORDER BY version',
  );
  return result.rows.map((row) => {
    const version = String(row.version);
    const slug = String(row.slug);
    const sha256 = String(row.sha256);
    return {
      version,
      slug,
      sha256,
      identity: `${version}__${slug}`,
      digest: sha256,
      ...(row.applied_at instanceof Date ? { appliedAt: row.applied_at } : {}),
    };
  });
}

/**
 * Set-based (version, sha256) verification:
 * Every applied (version, slug, sha256) row in core.schema_migrations must
 * match a discovered migration file. Unapplied discovered versions are
 * returned in ascending UTC timestamp order regardless of merge interleaving.
 */
export function verifyAppliedSet(
  discovered: DiscoveredMigration[],
  applied: AppliedMigration[],
): DiscoveredMigration[] {
  const byVersion = new Map<string, DiscoveredMigration>();
  for (const migration of discovered) {
    byVersion.set(migration.version, migration);
  }

  const appliedVersions = new Set<string>();
  for (const have of applied) {
    const want = byVersion.get(have.version);
    if (!want || want.slug !== have.slug || want.sha256 !== have.sha256) {
      throw new MigrationInputError(
        'CHECKSUM',
        `applied migration mismatch at ${have.version}__${have.slug}`,
        {
          identity: `${have.version}__${have.slug}`,
          digest: have.sha256,
        },
      );
    }
    appliedVersions.add(have.version);
  }

  return discovered
    .filter((migration) => !appliedVersions.has(migration.version))
    .sort((a, b) => a.version.localeCompare(b.version) || a.filename.localeCompare(b.filename));
}

export const verifyAppliedPrefix = verifyAppliedSet;

const RECORD_SQL = 'INSERT INTO core.schema_migrations (version, slug, sha256) VALUES ($1, $2, $3)';

/**
 * Applies the pending migrations in order, one transaction each. A pinned pair of
 * equivalent migrations (equivalent.ts) executes once: the other member is recorded
 * in the ledger without executing its SQL.
 */
export async function applyPending(
  client: pg.Client,
  pending: DiscoveredMigration[],
): Promise<DiscoveredMigration[]> {
  const plan = planEquivalentMigrations(pending, await loadAppliedVersions(client));
  const applied: DiscoveredMigration[] = [];
  for (const migration of pending) {
    const step = plan.get(migration.identity);
    if (step?.kind === 'defer') continue;
    const recorded = step?.kind === 'execute' ? step.alsoRecord : [];
    await client.query('BEGIN');
    try {
      if (step?.kind !== 'record') {
        await client.query(readFileSync(migration.path, 'utf8'));
      }
      for (const row of [migration, ...recorded]) {
        await client.query(RECORD_SQL, [row.version, row.slug, row.sha256]);
      }
      await client.query('COMMIT');
      applied.push(migration, ...recorded);
    } catch (err) {
      await client.query('ROLLBACK');
      if (err instanceof MigrationInputError) {
        throw err;
      }
      throw new MigrationInputError(
        'UNEXPECTED',
        `migration ${migration.identity} failed and was rolled back: ${
          err instanceof Error ? err.message : String(err)
        }`,
        { identity: migration.identity, digest: migration.sha256 },
      );
    }
  }
  // A deferred equivalent is recorded with a later migration; report in version order.
  return applied.sort((a, b) => a.version.localeCompare(b.version));
}

export async function runCoreMigrations(
  root: string,
  config: pg.ClientConfig,
  options: RunCoreMigrationsOptions = {},
): Promise<RunnerResult> {
  const mode = options.mode ?? 'up';
  const discovered = discoverCoreMigrations(root);
  let lock: LockSession | undefined;
  try {
    lock = await acquireCoreMigrationLock(config);
    if (options.onLock) {
      await options.onLock(lock);
    }
    await ensureLedger(lock.client);
    const applied = await loadApplied(lock.client);
    const pending = verifyAppliedSet(discovered, applied);
    if (mode === 'up') {
      const newly = await applyPending(lock.client, pending);
      return { applied: newly, verified: applied, pending: pending.slice(newly.length) };
    }
    return { applied: [], verified: applied, pending };
  } finally {
    if (lock) {
      await lock.release();
    }
  }
}
