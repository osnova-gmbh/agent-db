import type pg from 'pg';

export type DeploymentEnvironment = Readonly<Record<string, string | undefined>>;

function required(env: DeploymentEnvironment, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`missing required runtime configuration: ${name}`);
  return value;
}

function port(env: DeploymentEnvironment): number {
  const value = Number(env['POSTGRES_PORT'] ?? env['POSTGRES_HOST_PORT'] ?? '5432');
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error('invalid runtime configuration: POSTGRES_PORT');
  }
  return value;
}

export function coreMigratorConfig(env: DeploymentEnvironment): pg.ClientConfig {
  const connectionString = env['AGENTDB_MIGRATOR_URL'];
  if (connectionString) return { connectionString };
  return {
    host: env['AGENTDB_PG_HOST'] ?? '127.0.0.1',
    port: port(env),
    database: env['POSTGRES_DB'] ?? 'agentdb',
    user: 'agentdb_migrator',
    password: required(env, 'AGENTDB_PASSWORD_agentdb_migrator'),
  };
}

export function queueMigratorConfig(env: DeploymentEnvironment): {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
} {
  return {
    host: env['AGENTDB_PG_HOST'] ?? '127.0.0.1',
    port: port(env),
    database: env['POSTGRES_DB'] ?? 'agentdb',
    user: 'agentdb_queue_migrator',
    password: required(env, 'AGENTDB_PASSWORD_agentdb_queue_migrator'),
  };
}
