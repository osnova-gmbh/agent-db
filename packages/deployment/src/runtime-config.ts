import { resolve } from 'node:path';
import type { ClientConfig } from 'pg';

function port(env: NodeJS.ProcessEnv): number {
  const value = env['POSTGRES_HOST_PORT'] ?? '5432';
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65_535)
    throw new Error('POSTGRES_HOST_PORT must be an integer from 1 to 65535');
  return Number(value);
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`missing required deployment credential: ${name}`);
  return value;
}

export function databaseConfig(env: NodeJS.ProcessEnv, role: 'admin' | 'core'): ClientConfig {
  const user = role === 'admin' ? required(env, 'POSTGRES_USER') : 'agentdb_migrator';
  const password =
    role === 'admin'
      ? required(env, 'POSTGRES_PASSWORD')
      : required(env, 'AGENTDB_PASSWORD_agentdb_migrator');
  return {
    host: env['AGENTDB_PG_HOST'] ?? '127.0.0.1',
    port: port(env),
    database: env['POSTGRES_DB'] ?? 'agentdb',
    user,
    password,
  };
}

export function queueDatabaseConfig(env: NodeJS.ProcessEnv) {
  return {
    host: env['AGENTDB_PG_HOST'] ?? '127.0.0.1',
    port: port(env),
    database: env['POSTGRES_DB'] ?? 'agentdb',
    user: 'agentdb_queue_migrator',
    password: required(env, 'AGENTDB_PASSWORD_agentdb_queue_migrator'),
  };
}

export const migrationsRoot = (env: NodeJS.ProcessEnv): string =>
  resolve(env['AGENTDB_MIGRATIONS_ROOT'] ?? '.');
export const releaseManifestPath = (env: NodeJS.ProcessEnv): string =>
  resolve(env['AGENTDB_RELEASE_MANIFEST'] ?? 'docs/release-manifest.json');
