import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';
import { discoverCoreMigrations, verifyCoreMigrations } from '@agentdb/db-core';
import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';
import { PG_BOSS_PACKAGE_VERSION, PG_BOSS_SCHEMA_VERSION } from '@agentdb/queue-boundary';
import { coreMigratorConfig, queueMigratorConfig, type DeploymentEnvironment } from './config.js';

export interface VerifierComposition {
  readonly command: 'verify';
  readonly configured: false;
}

export function composeVerifier(): VerifierComposition {
  return { command: 'verify', configured: false };
}

type ReleaseManifest = typeof RELEASE_MANIFEST;

export function assertCoreReady(result: { pending: readonly unknown[] }): void {
  if (result.pending.length > 0) throw new Error('core migrations are pending');
}

function assertEqual(actual: unknown, expected: unknown, label: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${label} is inconsistent with packaged constants`);
  }
}

export async function verifyReleaseManifest(root: string): Promise<void> {
  const text = await readFile(join(root, 'docs', 'release-manifest.json'), 'utf8');
  const packaged = JSON.parse(text) as ReleaseManifest;
  assertEqual(packaged, RELEASE_MANIFEST, 'release metadata');
  assertEqual(packaged.pgboss.package, PG_BOSS_PACKAGE_VERSION, 'pg-boss package version');
  assertEqual(packaged.pgboss.schema, PG_BOSS_SCHEMA_VERSION, 'pg-boss schema version');
  assertEqual(
    discoverCoreMigrations(root).map(({ identity }) => identity),
    packaged.core.migrations,
    'core migration list',
  );
}

/** Verify packaged and database state without creating or changing database objects. */
export async function runVerify(
  root = process.cwd(),
  env: DeploymentEnvironment = process.env,
): Promise<void> {
  await verifyReleaseManifest(root);
  const config = coreMigratorConfig(env);
  const core = await verifyCoreMigrations(root, config);
  assertCoreReady(core);

  const client = new pg.Client(config);
  await client.connect();
  try {
    const server = await client.query<{ major: number }>(
      "SELECT current_setting('server_version_num')::integer / 10000 AS major",
    );
    if (Number(server.rows[0]?.major) !== RELEASE_MANIFEST.postgres.major) {
      throw new Error('unexpected PostgreSQL major');
    }
  } finally {
    await client.end();
  }

  const queueClient = new pg.Client(queueMigratorConfig(env));
  await queueClient.connect();
  try {
    const queue = await queueClient.query<{ version: number }>(
      'SELECT version FROM pgboss.version',
    );
    if (Number(queue.rows[0]?.version) !== PG_BOSS_SCHEMA_VERSION) {
      throw new Error('unexpected pg-boss schema version');
    }
  } finally {
    await queueClient.end();
  }
}
