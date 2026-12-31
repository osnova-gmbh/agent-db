/**
 * Core schema deployment boundary.
 * Owns immutable migrations, checksums, role provisioning, and compatibility.
 * This package must not open a generic SQL query API or talk to pg-boss.
 */
export const DB_CORE_PACKAGE = '@agentdb/db-core' as const;

export const CORE_SCHEMA = 'core' as const;

/** Platform-owned policy storage, never a business application tenant. */
export const PLATFORM_POLICY_CATALOGUE_TENANT_ID = '00000000-0000-4000-8000-000000000204' as const;

export const CORE_OWNER_ROLE = 'agentdb_owner' as const;
export const CORE_MIGRATOR_ROLE = 'agentdb_migrator' as const;
export const EXTENSION_OWNER_ROLE = 'agentdb_extension_owner' as const;

export {
  COMPONENT_KEYS,
  SCHEMA_VERSION_PATTERN,
  evaluateSchemaCompatibility,
  loadSchemaCompatibility,
  type ComponentKey,
  type ComponentManifest,
  type SchemaCompatibilityFailure,
  type SchemaCompatibilityResult,
  type SchemaVersionQuery,
  COHORT_SURFACES,
  InstallationCompatibilityError,
  assertInstallationsProtected,
  compareVersions,
  evaluateInstallationCompatibility,
  type CeilingViolation,
  type CohortSurface,
  type EvaluateInstallationOptions,
  type InstallationAction,
  type InstallationCompatibilityReport,
  type InstallationInventory,
  type InstallationReason,
  type InstallationReasonCode,
  type InstallationRecord,
  type InstallationVerdict,
  type ProposedCohort,
  type SurfaceRange,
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
  waitForAdvisoryLock,
  runCoreMigrations,
  verifyAppliedPrefix,
  verifyAppliedSet,
  withMigratorClient,
  withMigratorSession,
  type AppliedMigration,
  type LockSession,
  type RunnerResult,
  type RunCoreMigrationsOptions,
} from './migration/index.js';

export {
  EXACT_ROLE_NAMES,
  FORBIDDEN_ROLE_ALIASES,
  ROLE_CANARY_ENV,
  VERIFY_MEMBERSHIP_SQL,
  VERIFY_ROLE_SQL,
  assertLoginRolesAuthenticate,
  assertNoForbiddenAlias,
  checkLoginRolePasswords,
  existingLoginRoles,
  loginPasswordEnv,
  loginRoleNames,
  provisionRoleStatements,
  quoteIdent,
  redactSecrets,
  resolveRolePassword,
  rolePlan,
  type ExactRoleName,
  type RoleAttributes,
  type RoleAuthenticationFailure,
  type RoleConnectionTarget,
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
