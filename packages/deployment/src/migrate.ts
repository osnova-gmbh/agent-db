import { runCoreMigrations, type RunCoreMigrationsOptions } from '@agentdb/db-core';
import { installQueueSchema } from '@agentdb/queue-boundary/install';
import type pg from 'pg';

export type DatabaseConfig = {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
};

export type MigratorComposition = () => Promise<void>;

function port(env: NodeJS.ProcessEnv): number {
  const value = Number(env['POSTGRES_HOST_PORT'] ?? 55432);
  if (!Number.isInteger(value) || value < 1 || value > 65_535) {
    throw new Error('POSTGRES_HOST_PORT must be an integer from 1 to 65535');
  }
  return value;
}

function password(env: NodeJS.ProcessEnv, role: string): string {
  const value = env[`AGENTDB_PASSWORD_${role}`] ?? env['AGENTDB_ROLE_CANARY'];
  if (!value) throw new Error(`missing required deployment credential: AGENTDB_PASSWORD_${role}`);
  return value;
}

export function deploymentConfig(env: NodeJS.ProcessEnv, role: string): DatabaseConfig {
  return {
    host: env['AGENTDB_PG_HOST'] ?? '127.0.0.1',
    port: port(env),
    database: env['POSTGRES_DB'] ?? 'agentdb',
    user: role,
    password: password(env, role),
  };
}

export function composeMigrator(
  dependencies: {
    root?: string;
    env?: NodeJS.ProcessEnv;
    migrateCore?: (
      root: string,
      config: pg.ClientConfig,
      options?: RunCoreMigrationsOptions,
    ) => Promise<unknown>;
    migrateQueue?: (config: DatabaseConfig) => Promise<unknown>;
  } = {},
): MigratorComposition {
  const root = dependencies.root ?? process.cwd();
  const env = dependencies.env ?? process.env;
  const migrateCore = dependencies.migrateCore ?? runCoreMigrations;
  const migrateQueue = dependencies.migrateQueue ?? installQueueSchema;
  return async () => {
    await migrateCore(root, deploymentConfig(env, 'agentdb_migrator'), { mode: 'up' });
    await migrateQueue(deploymentConfig(env, 'agentdb_queue_migrator'));
  };
}
