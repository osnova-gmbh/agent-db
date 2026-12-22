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
export {
  EQUIVALENT_MIGRATIONS,
  planEquivalentMigrations,
  type EquivalentMigrations,
  type EquivalentStep,
} from './equivalent.js';
export {
  CORE_MIGRATION_LOCK_KEYS,
  acquireCoreMigrationLock,
  waitForAdvisoryLock,
  type LockSession,
} from './lock.js';
export {
  LEDGER_TABLE,
  applyPending,
  ensureLedger,
  loadApplied,
  runCoreMigrations,
  verifyAppliedPrefix,
  verifyAppliedSet,
  withMigratorClient,
  withMigratorSession,
  type AppliedMigration,
  type RunnerResult,
  type RunCoreMigrationsOptions,
} from './runner.js';
