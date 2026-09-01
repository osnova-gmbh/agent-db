import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { discoverCoreMigrations } from '@agentdb/db-core';
import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';
import { PG_BOSS_SCHEMA_VERSION } from '@agentdb/queue-boundary';
import pg, { type ClientConfig } from 'pg';
import { databaseConfig, migrationsRoot } from './internal/config.js';

type QueryResult = { rows: Record<string, unknown>[] };
export type ReadonlyClient = {
  connect(): Promise<void>;
  query(text: string): Promise<QueryResult>;
  end(): Promise<void>;
};

export type VerificationDependencies = {
  createClient(config: ClientConfig): ReadonlyClient;
  readManifest(path: string): Promise<string>;
};

const defaults: VerificationDependencies = {
  createClient: (config) => new pg.Client(config) as ReadonlyClient,
  readManifest: (path) => readFile(path, 'utf8'),
};

function equalManifest(value: unknown): boolean {
  return JSON.stringify(value) === JSON.stringify(RELEASE_MANIFEST);
}

export async function runVerification(
  env: NodeJS.ProcessEnv = process.env,
  dependencies: VerificationDependencies = defaults,
): Promise<void> {
  const root = migrationsRoot(env);
  const packaged = JSON.parse(
    await dependencies.readManifest(join(root, 'docs/release-manifest.json')),
  );
  if (!equalManifest(packaged)) throw new Error('packaged release metadata mismatch');

  const discovered = discoverCoreMigrations(root);
  const coreClient = dependencies.createClient(databaseConfig(env, 'agentdb_migrator'));
  const queueClient = dependencies.createClient(databaseConfig(env, 'agentdb_queue_migrator'));
  await coreClient.connect();
  await queueClient.connect();
  try {
    const core = await coreClient.query(
      'SELECT identity, digest FROM core.schema_migrations ORDER BY sequence',
    );
    if (core.rows.length !== discovered.length)
      throw new Error('pending or missing core migrations');
    for (let index = 0; index < discovered.length; index += 1) {
      const actual = core.rows[index];
      const expected = discovered[index];
      if (actual?.['identity'] !== expected?.identity || actual?.['digest'] !== expected?.digest) {
        throw new Error('divergent core migrations');
      }
    }

    const queue = await queueClient.query(
      'SELECT version FROM pgboss.version ORDER BY version DESC LIMIT 1',
    );
    if (Number(queue.rows[0]?.['version']) !== PG_BOSS_SCHEMA_VERSION) {
      throw new Error('pg-boss schema version mismatch');
    }
    const server = await coreClient.query(
      "SELECT current_setting('server_version_num') AS version",
    );
    const major = Math.floor(Number(server.rows[0]?.['version']) / 10_000);
    if (major !== RELEASE_MANIFEST.postgres.major) throw new Error('PostgreSQL major mismatch');
  } finally {
    await Promise.allSettled([coreClient.end(), queueClient.end()]);
  }
}
