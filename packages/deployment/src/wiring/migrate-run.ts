import { RELEASE_MANIFEST, pqPostgresTls } from '@agentdb/platform-runtime';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import {
  assertLoginRolesAuthenticate,
  databaseHardenStatements,
  existingLoginRoles,
  provisionRoleStatements,
  type RoleConnectionTarget,
  runCoreMigrations,
} from '@agentdb/db-core';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '@agentdb/queue-boundary/install';
import { ensureS3Bucket, type ObjectStoreConnectionConfig } from '@agentdb/artifact-store';
import type { AgentDbDeploymentConfig } from '../config/types.js';
import { readEnv } from '../config/parse.js';
import { assertStorageEncryptionReady } from '../storage-encryption.js';
import { optionalExtensionInstallStatements } from '../verify.js';
import {
  checkDatabaseName,
  type DatabaseNameCheck,
  withAdminClient,
  withStandaloneDatabase,
} from './database-setup.js';
import { artifactStoreSettingsFromConfig, assertArtifactStoreReady } from './artifact-store.js';
import { runtimeEnvFromConfig, secretValue } from './env.js';

function repoRoot(): string {
  return join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
}

async function execSql(config: pg.ClientConfig, sql: string): Promise<void> {
  await withAdminClient(config, async (client) => {
    await client.query(sql);
  });
}

export async function runDeploymentMigrate(
  config: AgentDbDeploymentConfig,
): Promise<DatabaseNameCheck | void> {
  assertStorageEncryptionReady(config);
  const env = runtimeEnvFromConfig(config);
  const adminPassword =
    readEnv(env, 'POSTGRES_PASSWORD') ?? readEnv(env, 'AGENTDB_POSTGRES_SUPERUSER_PASSWORD');
  if (!adminPassword) {
    throw new Error('POSTGRES_PASSWORD is required for migration role provisioning');
  }
  const ssl = pqPostgresTls(env);
  const adminConfig: pg.ClientConfig = {
    ...(ssl ? { ssl } : {}),
    host: config.core.host,
    port: config.core.port,
    database: config.core.database,
    user: readEnv(env, 'POSTGRES_USER') ?? 'postgres',
    password: adminPassword,
  };
  const setup = readEnv(env, 'AGENTDB_DATABASE_SETUP');
  if (setup === 'check') return checkDatabaseName(adminConfig, config.core.database);
  if (setup !== undefined && setup !== 'manage') {
    throw new Error('AGENTDB_DATABASE_SETUP must be check or manage');
  }
  const roleStatements = provisionRoleStatements(env);
  const migrate = () => migrateDatabase(config, env, adminConfig, roleStatements);
  if (setup === 'manage') {
    return withStandaloneDatabase(
      adminConfig,
      config.core.database,
      env['AGENTDB_ALLOW_SIMILAR_DATABASE_NAMES'] === 'true',
      migrate,
    );
  }
  return migrate();
}

async function migrateDatabase(
  config: AgentDbDeploymentConfig,
  env: NodeJS.ProcessEnv,
  adminConfig: pg.ClientConfig,
  roleStatements: string[],
): Promise<void> {
  const ssl = pqPostgresTls(env);
  const roleTarget: RoleConnectionTarget = {
    ...(ssl ? { ssl } : {}),
    host: config.core.host,
    port: config.core.port,
    database: config.core.database,
  };
  // Provisioning never changes the password of an existing role. Prove first that
  // every existing login role accepts the supplied password, before any change.
  const existing = await withAdminClient(adminConfig, (client) => existingLoginRoles(client));
  await assertLoginRolesAuthenticate(roleTarget, env, existing);
  for (const sql of roleStatements) {
    await execSql(adminConfig, sql);
  }
  // A role created now got the supplied password; this also catches a role that
  // existed without login and therefore without a usable password.
  await assertLoginRolesAuthenticate(roleTarget, env);
  for (const sql of databaseHardenStatements()) {
    await execSql(adminConfig, sql);
  }
  for (const sql of optionalExtensionInstallStatements(
    RELEASE_MANIFEST.postgres.extensions,
    config.extensionProfiles,
  )) {
    await execSql(adminConfig, sql);
  }
  const migratorConfig: pg.ClientConfig = {
    ...(ssl ? { ssl } : {}),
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
    ...(ssl ? { ssl } : {}),
    host: config.core.host,
    port: config.core.port,
    database: config.core.database,
    user: 'agentdb_queue_migrator',
    password: secretValue(env, 'AGENTDB_PASSWORD_agentdb_queue_migrator'),
  });
  for (const sql of queueOwnershipAndGrantStatements()) {
    await execSql(adminConfig, sql);
  }
  const artifactStore = artifactStoreSettingsFromConfig(config, env);
  if (artifactStore.backend === 's3') {
    await ensureBucket(artifactStore.objectStore);
  } else {
    // The filesystem root is provisioned by the operator (a mounted volume); the
    // migrator only confirms that it exists and is writable.
    await assertArtifactStoreReady(artifactStore);
  }
}

async function ensureBucket(storeConfig: ObjectStoreConnectionConfig): Promise<void> {
  let lastBucketError: unknown;
  for (let attempt = 0; attempt < 15; attempt += 1) {
    try {
      await ensureS3Bucket(storeConfig);
      return;
    } catch (error) {
      lastBucketError = error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
  throw lastBucketError instanceof Error
    ? lastBucketError
    : new Error('object store bucket setup failed');
}
