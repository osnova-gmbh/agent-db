import {
  MIGRATION_EXIT,
  redactMigrationText,
  runCoreMigrations,
  type LockSession,
} from '@agentdb/db-core';

export interface MigratorComposition {
  readonly command: 'migrate';
  readonly configured: false;
}
export function composeMigrator(): MigratorComposition {
  return { command: 'migrate', configured: false };
}

export function migratorConfig(env: NodeJS.ProcessEnv = process.env) {
  if (env['AGENTDB_MIGRATOR_URL']) return { connectionString: env['AGENTDB_MIGRATOR_URL'] };
  return {
    host: env['AGENTDB_PG_HOST'] || '127.0.0.1',
    port: Number(env['POSTGRES_HOST_PORT'] || 55432),
    user: 'agentdb_migrator',
    password: env['AGENTDB_PASSWORD_agentdb_migrator'] || env['AGENTDB_ROLE_CANARY'],
    database: env['POSTGRES_DB'] || 'agentdb',
  };
}

export async function runMigrationCommand(
  mode: 'up' | 'verify',
  root = process.cwd(),
): Promise<void> {
  let lock: LockSession | undefined;
  const onSignal = (): void => {
    if (lock) void lock.release().catch(() => undefined);
    process.exit(MIGRATION_EXIT.LOCK);
  };
  try {
    const result = await runCoreMigrations(root, migratorConfig(), {
      mode,
      onLock: (heldLock) => {
        lock = heldLock;
        process.once('SIGINT', onSignal);
        process.once('SIGTERM', onSignal);
      },
    });
    process.stdout.write(
      mode === 'up'
        ? `applied ${result.applied.length}; pending ${result.pending.length}\n`
        : `verified ${result.verified.length}; pending ${result.pending.length}\n`,
    );
  } catch (error) {
    const exitCode =
      error && typeof error === 'object' && 'exitCode' in error
        ? Number(error.exitCode)
        : MIGRATION_EXIT.UNEXPECTED;
    process.stderr.write(
      `${redactMigrationText(error instanceof Error ? error.message : String(error))}\n`,
    );
    process.exitCode = exitCode || 1;
  } finally {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
  }
}
