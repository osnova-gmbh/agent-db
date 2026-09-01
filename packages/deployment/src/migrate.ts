import { runCoreMigrations } from '@agentdb/db-core';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '@agentdb/queue-boundary/install';
import pg, { type ClientConfig } from 'pg';
import { databaseConfig, migrationsRoot, queueDatabaseConfig } from './runtime-config.js';

async function executeStatements(
  config: ClientConfig,
  statements: readonly string[],
): Promise<void> {
  const client = new pg.Client(config);
  await client.connect();
  try {
    for (const statement of statements) await client.query(statement);
  } finally {
    await client.end();
  }
}

/** Applies core then pg-boss migrations and leaves no service running. */
export async function runMigrations(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const admin = databaseConfig(env, 'admin');
  await runCoreMigrations(migrationsRoot(env), databaseConfig(env, 'core'), { mode: 'up' });
  await executeStatements(admin, queueInstallPreludeStatements());
  await installQueueSchema(queueDatabaseConfig(env));
  await executeStatements(admin, queueOwnershipAndGrantStatements());
}
