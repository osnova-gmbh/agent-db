export { checksumMigrationSql, normalizeMigrationSql } from './normalize.js';
export {
  CORE_MIGRATIONS_REL,
  MIGRATION_FILENAME,
  RESERVED_CORE_SEQUENCES,
  discoverCoreMigrations,
  parseMigrationFilename,
  type DiscoveredMigration,
} from './discover.js';
export {
  MIGRATION_EXIT,
  MigrationInputError,
  redactMigrationText,
  type MigrationErrorCode,
  type MigrationErrorSafe,
} from './errors.js';
export { CORE_MIGRATION_LOCK_KEYS, acquireCoreMigrationLock, type LockSession } from './lock.js';
export {
  LEDGER_TABLE,
  applyPending,
  ensureLedger,
  loadApplied,
  runCoreMigrations,
  verifyAppliedPrefix,
  withMigratorSession,
  type AppliedMigration,
  type RunnerResult,
  type RunCoreMigrationsOptions,
} from './runner.js';
