import { fileURLToPath } from 'node:url';
import {
  redactMigrationText,
  runCoreMigrations,
  MIGRATION_EXIT,
} from '../packages/db-core/dist/migration/index.js';

function migratorConfig() {
  const url = process.env.AGENTDB_MIGRATOR_URL;
  if (url) {
    return { connectionString: url };
  }
  return {
    host: process.env.AGENTDB_PG_HOST || '127.0.0.1',
    port: Number(process.env.POSTGRES_HOST_PORT || 55432),
    user: 'agentdb_migrator',
    password: process.env.AGENTDB_PASSWORD_agentdb_migrator || process.env.AGENTDB_ROLE_CANARY,
    database: process.env.POSTGRES_DB || 'agentdb',
  };
}

async function main(argv) {
  const mode = argv[0];
  if (mode !== 'up' && mode !== 'status' && mode !== 'verify') {
    throw new Error('usage: node scripts/migrate-core.mjs <up|status|verify>');
  }
  const root = process.cwd();

  // Signal-safe cleanup: while the session advisory lock is held we register
  // SIGINT/SIGTERM handlers that release the lock and exit with the LOCK code.
  // This guarantees the mutation section is never left half-open on a signal.
  let releaseLock = null;
  const onSignal = () => {
    if (releaseLock) {
      releaseLock().catch(() => undefined);
    }
    process.exit(MIGRATION_EXIT.LOCK);
  };
  const onLock = (lock) => {
    releaseLock = lock.release;
    process.once('SIGINT', onSignal);
    process.once('SIGTERM', onSignal);
  };

  const result = await runCoreMigrations(root, migratorConfig(), { mode, onLock });
  if (releaseLock) {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
  }
  if (mode === 'status' || mode === 'verify') {
    process.stdout.write(`verified ${result.verified.length}; pending ${result.pending.length}\n`);
    return;
  }
  process.stdout.write(`applied ${result.applied.length}; pending ${result.pending.length}\n`);
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  main(process.argv.slice(2)).catch((err) => {
    const code =
      err && typeof err === 'object' && 'exitCode' in err
        ? Number(err.exitCode)
        : MIGRATION_EXIT.UNEXPECTED;
    process.stderr.write(
      `${redactMigrationText(err instanceof Error ? err.message : String(err))}\n`,
    );
    process.exit(code || 1);
  });
}
