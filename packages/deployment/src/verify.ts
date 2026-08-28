import {
  discoverCoreMigrations,
  loadApplied,
  verifyAppliedPrefix,
  withMigratorSession,
  type AppliedMigration,
} from '@agentdb/db-core';
import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';
import { PG_BOSS_PACKAGE_VERSION, PG_BOSS_SCHEMA_VERSION } from '@agentdb/queue-boundary';
import pg from 'pg';
import { deploymentConfig, type DatabaseConfig } from './migrate.js';

export type ReleaseState = { postgresMajor: number; queueSchema: number };
export type VerifierComposition = () => Promise<void>;

async function loadCore(config: DatabaseConfig): Promise<AppliedMigration[]> {
  return withMigratorSession(config, loadApplied);
}

async function loadReleaseState(config: DatabaseConfig): Promise<ReleaseState> {
  const client = new pg.Client(config);
  await client.connect();
  try {
    const server = await client.query<{ version: string }>(
      "SELECT current_setting('server_version_num') AS version",
    );
    const queue = await client.query<{ version: number }>('SELECT version FROM pgboss.version');
    return {
      postgresMajor: Math.floor(Number(server.rows[0]?.version) / 10_000),
      queueSchema: Number(queue.rows[0]?.version),
    };
  } finally {
    await client.end();
  }
}

export function composeVerifier(
  dependencies: {
    root?: string;
    env?: NodeJS.ProcessEnv;
    core?: (config: DatabaseConfig) => Promise<AppliedMigration[]>;
    release?: (config: DatabaseConfig) => Promise<ReleaseState>;
  } = {},
): VerifierComposition {
  const root = dependencies.root ?? process.cwd();
  const env = dependencies.env ?? process.env;
  const core = dependencies.core ?? loadCore;
  const release = dependencies.release ?? loadReleaseState;
  return async () => {
    const discovered = discoverCoreMigrations(root);
    const expected = RELEASE_MANIFEST.core.migrations;
    if (
      discovered.length !== expected.length ||
      discovered.some((migration, index) => migration.identity !== expected[index])
    ) {
      throw new Error('packaged core migrations do not match the release manifest');
    }
    const applied = await core(deploymentConfig(env, 'agentdb_migrator'));
    const pending = verifyAppliedPrefix(discovered, applied);
    if (pending.length !== 0) throw new Error(`core migrations pending: ${pending.length}`);

    const state = await release(deploymentConfig(env, 'agentdb_queue_api'));
    if (
      PG_BOSS_PACKAGE_VERSION !== RELEASE_MANIFEST.pgboss.package ||
      PG_BOSS_SCHEMA_VERSION !== RELEASE_MANIFEST.pgboss.schema ||
      state.queueSchema !== RELEASE_MANIFEST.pgboss.schema ||
      state.postgresMajor !== RELEASE_MANIFEST.postgres.major
    ) {
      throw new Error('database release versions do not match the release manifest');
    }
  };
}
