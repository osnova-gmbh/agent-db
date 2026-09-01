import type { ClientConfig } from 'pg';

function port(env: NodeJS.ProcessEnv): number {
  const value = Number(env['POSTGRES_HOST_PORT'] ?? '55432');
  if (!Number.isInteger(value) || value < 1 || value > 65_535) {
    throw new Error('POSTGRES_HOST_PORT must be an integer from 1 to 65535');
  }
  return value;
}

export function migrationsRoot(env: NodeJS.ProcessEnv): string {
  return env['AGENTDB_ROOT'] ?? process.cwd();
}

export function databaseConfig(env: NodeJS.ProcessEnv, role: string): ClientConfig {
  const password = env[`AGENTDB_PASSWORD_${role}`];
  if (!password)
    throw new Error(`missing required deployment credential: AGENTDB_PASSWORD_${role}`);
  return {
    host: env['AGENTDB_PG_HOST'] ?? '127.0.0.1',
    port: port(env),
    database: env['POSTGRES_DB'] ?? 'agentdb',
    user: role,
    password,
  };
}

export function queueMigratorConfig(env: NodeJS.ProcessEnv) {
  const config = databaseConfig(env, 'agentdb_queue_migrator');
  return {
    host: String(config.host),
    port: Number(config.port),
    database: String(config.database),
    user: String(config.user),
    password: String(config.password ?? ''),
  };
}
