import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '@agentdb/db-core';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '@agentdb/queue-boundary/install';
import { ensureS3Bucket } from '@agentdb/artifact-store';
import type { AgentDbDeploymentConfig } from '../config/types.js';
import { readEnv } from '../config/parse.js';
import { runtimeEnvFromConfig, secretValue } from './env.js';

function repoRoot(): string {
  return join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
}

async function execSql(config: pg.ClientConfig, sql: string): Promise<void> {
  const client = new pg.Client(config);
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

export async function runDeploymentMigrate(config: AgentDbDeploymentConfig): Promise<void> {
  const env = runtimeEnvFromConfig(config);
  const adminPassword =
    readEnv(env, 'POSTGRES_PASSWORD') ?? readEnv(env, 'AGENTDB_POSTGRES_SUPERUSER_PASSWORD');
  if (!adminPassword) {
    throw new Error('POSTGRES_PASSWORD is required for migration role provisioning');
  }
  const adminConfig: pg.ClientConfig = {
    host: config.core.host,
    port: config.core.port,
    database: config.core.database,
    user: readEnv(env, 'POSTGRES_USER') ?? 'postgres',
    password: adminPassword,
  };
  for (const sql of provisionRoleStatements(env)) {
    await execSql(adminConfig, sql);
  }
  for (const sql of databaseHardenStatements()) {
    await execSql(adminConfig, sql);
  }
  const migratorConfig: pg.ClientConfig = {
    host: config.core.host,
    port: config.core.port,
    database: config.core.database,
    user: config.migrator.role,
    password: secretValue(env, config.migrator.password.envVar),
  };
  await runCoreMigrations(repoRoot(), migratorConfig, { mode: 'up' });
  for (const sql of queueInstallPreludeStatements()) {
    await execSql(adminConfig, sql);
  }
  await installQueueSchema({
    host: config.core.host,
    port: config.core.port,
    database: config.core.database,
    user: 'agentdb_queue_migrator',
    password: secretValue(env, 'AGENTDB_PASSWORD_agentdb_queue_migrator'),
  });
  for (const sql of queueOwnershipAndGrantStatements()) {
    await execSql(adminConfig, sql);
  }
  const storeConfig = {
    endpoint: config.objectStore.endpoint,
    bucket: config.objectStore.bucket,
    region: config.objectStore.region,
    accessKeyId: secretValue(env, config.objectStore.accessKey.envVar),
    secretAccessKey: secretValue(env, config.objectStore.secretKey.envVar),
    forcePathStyle: true,
  };
  let bucketReady = false;
  let lastBucketError: unknown;
  for (let attempt = 0; attempt < 15; attempt += 1) {
    try {
      await ensureS3Bucket(storeConfig);
      bucketReady = true;
      break;
    } catch (error) {
      lastBucketError = error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
  if (!bucketReady) {
    throw lastBucketError instanceof Error
      ? lastBucketError
      : new Error('object store bucket setup failed');
  }
}
