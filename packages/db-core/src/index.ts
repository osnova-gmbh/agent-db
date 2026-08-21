/**
 * Core schema deployment boundary (Proposal 012 § A / `04` §2).
 * Slice A later owns immutable migrations, checksums, and role provisioning.
 * This package must not open a generic SQL query API or talk to pg-boss.
 */
export const DB_CORE_PACKAGE = '@agentdb/db-core' as const;

export const CORE_SCHEMA = 'core' as const;

export const CORE_OWNER_ROLE = 'agentdb_owner' as const;
export const CORE_MIGRATOR_ROLE = 'agentdb_migrator' as const;
export const EXTENSION_OWNER_ROLE = 'agentdb_extension_owner' as const;

export {
  CORE_MIGRATIONS_REL,
  MIGRATION_EXIT,
  MIGRATION_FILENAME,
  MigrationInputError,
  checksumMigrationSql,
  discoverCoreMigrations,
  normalizeMigrationSql,
  parseMigrationFilename,
  redactMigrationText,
  type DiscoveredMigration,
  type MigrationErrorCode,
  type MigrationErrorSafe,
} from './migration/index.js';
