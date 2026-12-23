import { performance } from 'node:perf_hooks';
import pg from 'pg';
import { EXACT_ROLE_NAMES, waitForAdvisoryLock } from '@agentdb/db-core';

const SETUP_LOCK = [0x41444231, 2];
const SETUP_MARKER = 'AgentDB standalone installer v1';
const RESERVED_DATABASES = ['postgres', 'template0', 'template1'];

export interface DatabaseNameCheck {
  database: string;
  exact: boolean;
  similar: string[];
}

interface CatalogMatch {
  name: string;
  managed: boolean;
}

export async function withAdminClient<T>(
  config: pg.ClientConfig,
  run: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const client = new pg.Client({ connectionTimeoutMillis: 5_000, ...config });
  try {
    await client.connect();
    return await run(client);
  } finally {
    await client.end();
  }
}

function maintenanceConfig(config: pg.ClientConfig, database: string): pg.ClientConfig {
  if (!/^[a-z][a-z0-9_-]{0,62}$/.test(database) || RESERVED_DATABASES.includes(database)) {
    throw new Error(
      'POSTGRES_DB must be 1–63 lowercase letters, digits, underscores or hyphens, start with a letter, and use a non-system name',
    );
  }
  return { ...config, database: 'postgres' };
}

async function findMatches(client: pg.Client, database: string): Promise<CatalogMatch[]> {
  const result = await client.query<CatalogMatch>(
    `SELECT datname::text AS name, COALESCE(shobj_description(oid, 'pg_database') = $2, false) AS managed
     FROM pg_catalog.pg_database
     WHERE datname::text = $1 OR (
       NOT datistemplate AND datname <> 'postgres' AND (
         starts_with(lower(datname::text), $1) OR starts_with($1, lower(datname::text))
       )
     )
     ORDER BY datname`,
    [database, SETUP_MARKER],
  );
  return result.rows;
}

function describeMatches(database: string, matches: CatalogMatch[]): DatabaseNameCheck {
  return {
    database,
    exact: matches.some((match) => match.name === database),
    similar: matches.filter((match) => match.name !== database).map((match) => match.name),
  };
}

export async function checkDatabaseName(
  config: pg.ClientConfig,
  database: string,
): Promise<DatabaseNameCheck> {
  return withAdminClient(maintenanceConfig(config, database), async (client) =>
    describeMatches(database, await findMatches(client, database)),
  );
}

async function hasAgentDbLedger(config: pg.ClientConfig): Promise<boolean> {
  return withAdminClient(config, async (client) => {
    const result = await client.query<{ installed: boolean }>(`
      SELECT EXISTS (
        SELECT FROM pg_catalog.pg_class
        WHERE oid = to_regclass('core.schema_migrations')
          AND relkind = 'r' AND pg_get_userbyid(relowner) = 'agentdb_owner'
      ) AS installed`);
    return result.rows[0]?.installed === true;
  });
}

async function ensureDatabase(
  client: pg.Client,
  config: pg.ClientConfig,
  database: string,
  allowSimilar: boolean,
): Promise<void> {
  const matches = await findMatches(client, database);
  const exact = matches.find((match) => match.name === database);
  if (exact) {
    if (!exact.managed && !(await hasAgentDbLedger(config))) {
      throw new Error(
        `Database "${database}" already exists and has no AgentDB installation marker or migration ledger`,
      );
    }
    return;
  }
  const { similar } = describeMatches(database, matches);
  if (similar.length > 0 && !allowSimilar) {
    throw new Error(
      `Similar database names exist for "${database}": ${JSON.stringify(similar)}. Choose a different name or pass --allow-similar to agentdb start.`,
    );
  }
  const { rows } = await client.query<{ installed: boolean }>(
    `SELECT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = ANY($1::name[]))
       OR EXISTS (SELECT FROM pg_catalog.pg_database WHERE shobj_description(oid, 'pg_database') = $2)
       AS installed`,
    [EXACT_ROLE_NAMES, SETUP_MARKER],
  );
  if (rows[0]?.installed) {
    throw new Error(
      'An AgentDB database or roles already exist on this PostgreSQL server. Use a separate PostgreSQL instance for a new standalone database.',
    );
  }
  const identifier = pg.escapeIdentifier(database);
  await client.query(`CREATE DATABASE ${identifier}`);
  await client.query(`COMMENT ON DATABASE ${identifier} IS ${pg.escapeLiteral(SETUP_MARKER)}`);
}

export async function withStandaloneDatabase(
  config: pg.ClientConfig,
  database: string,
  allowSimilar: boolean,
  migrate: () => Promise<void>,
): Promise<void> {
  await withAdminClient(maintenanceConfig(config, database), async (client) => {
    // All standalone installers lock the same maintenance database. CREATE DATABASE needs autocommit.
    await waitForAdvisoryLock(
      client,
      'SELECT pg_try_advisory_lock($1, $2) AS locked',
      SETUP_LOCK,
      performance.now() + 120_000,
    );
    await ensureDatabase(client, config, database, allowSimilar);
    await migrate();
  });
}
