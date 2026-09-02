import { readFileSync } from 'node:fs';
import pg from 'pg';
import { discoverCoreMigrations, type DiscoveredMigration } from './discover.js';
import { MigrationInputError } from './errors.js';
import { acquireCoreMigrationLock, type LockSession } from './lock.js';

export const LEDGER_TABLE = 'core.schema_migrations';

export type AppliedMigration = {
  identity: string;
  sequence: number;
  digest: string;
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
  identity text PRIMARY KEY,
  sequence integer NOT NULL UNIQUE,
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE core.schema_migrations OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.schema_migrations FROM PUBLIC;
GRANT SELECT ON TABLE core.schema_migrations TO agentdb_api;
GRANT SELECT ON TABLE core.schema_migrations TO agentdb_coordinator;
CREATE OR REPLACE FUNCTION core.reject_schema_migration_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'core.schema_migrations is append-only';
END;
$function$;
ALTER FUNCTION core.reject_schema_migration_mutation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reject_schema_migration_mutation() FROM PUBLIC;
DROP TRIGGER IF EXISTS schema_migrations_append_only ON core.schema_migrations;
CREATE TRIGGER schema_migrations_append_only
  BEFORE UPDATE OR DELETE ON core.schema_migrations
  FOR EACH ROW EXECUTE FUNCTION core.reject_schema_migration_mutation();
`;

export async function withMigratorSession<T>(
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

export async function ensureLedger(client: pg.Client): Promise<void> {
  await client.query(ENSURE_LEDGER_SQL);
}

export async function loadApplied(client: pg.Client): Promise<AppliedMigration[]> {
  const result = await client.query(
    'SELECT identity, sequence, digest FROM core.schema_migrations ORDER BY sequence',
  );
  return result.rows.map((row) => ({
    identity: String(row.identity),
    sequence: Number(row.sequence),
    digest: String(row.digest),
  }));
}

export function verifyAppliedPrefix(
  discovered: DiscoveredMigration[],
  applied: AppliedMigration[],
): DiscoveredMigration[] {
  for (let i = 0; i < applied.length; i += 1) {
    const have = applied[i];
    const want = discovered[i];
    if (
      !have ||
      !want ||
      have.identity !== want.identity ||
      have.sequence !== want.sequence ||
      have.digest !== want.digest
    ) {
      throw new MigrationInputError(
        'CHECKSUM',
        `applied migration prefix diverged at ${have?.identity ?? 'missing'}`,
        {
          ...(have?.identity ? { identity: have.identity } : {}),
          ...(have?.digest ? { digest: have.digest } : {}),
        },
      );
    }
  }
  return discovered.slice(applied.length);
}

export async function applyPending(
  client: pg.Client,
  pending: DiscoveredMigration[],
): Promise<DiscoveredMigration[]> {
  const applied: DiscoveredMigration[] = [];
  for (const migration of pending) {
    const sql = readFileSync(migration.path, 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query(
        'INSERT INTO core.schema_migrations (identity, sequence, digest) VALUES ($1, $2, $3)',
        [migration.identity, migration.sequence, migration.digest],
      );
      await client.query('COMMIT');
      applied.push(migration);
    } catch (err) {
      await client.query('ROLLBACK');
      if (err instanceof MigrationInputError) {
        throw err;
      }
      throw new MigrationInputError(
        'UNEXPECTED',
        `migration ${migration.identity} failed and was rolled back`,
        { identity: migration.identity, digest: migration.digest },
      );
    }
  }
  return applied;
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
    const pending = verifyAppliedPrefix(discovered, applied);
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
