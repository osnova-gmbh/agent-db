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
  COMPONENT_KEYS,
  evaluateComponentCompatibility,
  loadComponentCompatibility,
  type ComponentCompatibilityFailure,
  type ComponentCompatibilityResult,
  type ComponentKey,
  type ComponentManifest,
  type ComponentVersionQuery,
  type ComponentVersionRow,
} from './compatibility/index.js';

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
  CORE_MIGRATION_LOCK_KEYS,
  LEDGER_TABLE,
  acquireCoreMigrationLock,
  runCoreMigrations,
  type LockSession,
  type RunCoreMigrationsOptions,
} from './migration/index.js';

export {
  EXACT_ROLE_NAMES,
  FORBIDDEN_ROLE_ALIASES,
  ROLE_CANARY_ENV,
  VERIFY_MEMBERSHIP_SQL,
  VERIFY_ROLE_SQL,
  assertNoForbiddenAlias,
  loginPasswordEnv,
  provisionRoleStatements,
  quoteIdent,
  redactSecrets,
  resolveRolePassword,
  rolePlan,
  type ExactRoleName,
  type RoleAttributes,
} from './roles/index.js';

export {
  BOOTSTRAP_CORE_TABLES,
  CORE_RUNTIME_USAGE_ROLES,
  databaseHardenStatements,
} from './bootstrap/index.js';

export {
  SECURITY_SNAPSHOT_QUERIES,
  assertSecurityInvariants,
  normalizeSecuritySnapshot,
  type DefaultPrivilegeSnapshot,
  type MembershipSnapshot,
  type OwnerSnapshot,
  type PrivilegeSnapshot,
  type RoleSnapshot,
  type SecuritySnapshot,
} from './audit/index.js';
