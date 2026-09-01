import { readFile } from 'node:fs/promises';
import { discoverCoreMigrations } from '@agentdb/db-core';
import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';
import { PG_BOSS_SCHEMA_VERSION } from '@agentdb/queue-boundary';
import pg from 'pg';
import { databaseConfig, migrationsRoot, releaseManifestPath } from './runtime-config.js';

type LedgerRow = { identity: string; digest: string };

function assertEqual(actual: unknown, expected: unknown, label: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${label} mismatch`);
}

/** Checks packaged and database release state without creating or changing database objects. */
export async function runVerification(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const packaged = JSON.parse(await readFile(releaseManifestPath(env), 'utf8')) as unknown;
  assertEqual(packaged, RELEASE_MANIFEST, 'packaged release metadata');

  const discovered = discoverCoreMigrations(migrationsRoot(env));
  assertEqual(
    discovered.map(({ identity }) => identity),
    RELEASE_MANIFEST.core.migrations,
    'packaged core migrations',
  );

  const client = new pg.Client(databaseConfig(env, 'admin'));
  await client.connect();
  try {
    const server = await client.query<{ server_version_num: string }>(
      "SELECT current_setting('server_version_num') AS server_version_num",
    );
    const postgresMajor = Math.floor(Number(server.rows[0]?.server_version_num) / 10_000);
    assertEqual(postgresMajor, RELEASE_MANIFEST.postgres.major, 'PostgreSQL major');

    const ledger = await client.query<LedgerRow>(
      'SELECT identity, digest FROM core.schema_migrations ORDER BY sequence',
    );
    assertEqual(
      ledger.rows,
      discovered.map(({ identity, digest }) => ({ identity, digest })),
      'core migrations',
    );

    const queue = await client.query<{ version: number | string }>(
      'SELECT version FROM pgboss.version ORDER BY version DESC LIMIT 1',
    );
    assertEqual(Number(queue.rows[0]?.version), PG_BOSS_SCHEMA_VERSION, 'pg-boss schema version');
  } finally {
    await client.end();
  }
}
