import pg from 'pg';
import { runCoreMigrations } from '@agentdb/db-core';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '@agentdb/queue-boundary/install';
import { coreMigratorConfig, queueMigratorConfig, type DeploymentEnvironment } from './config.js';

export interface MigratorComposition {
  readonly command: 'migrate';
  readonly configured: false;
}

export function composeMigrator(): MigratorComposition {
  return { command: 'migrate', configured: false };
}

async function executeStatements(config: pg.ClientConfig, statements: string[]): Promise<void> {
  const client = new pg.Client(config);
  await client.connect();
  try {
    for (const statement of statements) await client.query(statement);
  } finally {
    await client.end();
  }
}

/** Apply core migrations, then install and lock down the pinned queue schema. */
export async function runMigrate(
  root = process.cwd(),
  env: DeploymentEnvironment = process.env,
): Promise<void> {
  const core = coreMigratorConfig(env);
  const queue = queueMigratorConfig(env);
  await runCoreMigrations(root, core);
  await executeStatements(core, queueInstallPreludeStatements());
  await installQueueSchema(queue);
  const ownership = queueOwnershipAndGrantStatements();
  await executeStatements(queue, ownership.slice(0, -1));
  await executeStatements(core, ownership.slice(-1));
}
