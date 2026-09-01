import { runCoreMigrations, type LockSession } from '@agentdb/db-core';
import { installQueueSchema } from '@agentdb/queue-boundary/install';
import { databaseConfig, migrationsRoot, queueMigratorConfig } from './internal/config.js';

export type MigrationDependencies = {
  runCore: typeof runCoreMigrations;
  installQueue: typeof installQueueSchema;
};

const defaults: MigrationDependencies = {
  runCore: runCoreMigrations,
  installQueue: installQueueSchema,
};

export async function runMigrations(
  env: NodeJS.ProcessEnv = process.env,
  dependencies: MigrationDependencies = defaults,
): Promise<void> {
  let lock: LockSession | undefined;
  const releaseOnSignal = (): void => {
    void lock?.release().finally(() => process.exit(1));
  };

  try {
    await dependencies.runCore(migrationsRoot(env), databaseConfig(env, 'agentdb_migrator'), {
      mode: 'up',
      onLock: (held) => {
        lock = held;
        process.once('SIGINT', releaseOnSignal);
        process.once('SIGTERM', releaseOnSignal);
      },
    });
  } finally {
    process.off('SIGINT', releaseOnSignal);
    process.off('SIGTERM', releaseOnSignal);
  }
  await dependencies.installQueue(queueMigratorConfig(env));
}
