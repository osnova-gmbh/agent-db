export { checksumMigrationSql, normalizeMigrationSql } from './normalize.js';
export {
  CORE_MIGRATIONS_REL,
  MIGRATION_FILENAME,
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
export { CORE_MIGRATION_LOCK_KEYS, acquireCoreMigrationLock } from './lock.js';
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
} from './runner.js';
