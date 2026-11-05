import { quoteIdent, rolePlan } from '../roles/plan.js';

/** M0 foundation objects plus the runner ledger. */
export const BOOTSTRAP_CORE_TABLES = [
  'schema_migrations',
  'component_versions',
  'idempotency_records',
] as const;

/** Runtime identities that receive USAGE on core. Health is omitted on purpose. */
export const CORE_RUNTIME_USAGE_ROLES = ['agentdb_api', 'agentdb_coordinator'] as const;

/**
 * Database-level PUBLIC hardening from 04-database-contracts-and-security.md §3.
 * These statements require the cluster bootstrap principal (database owner).
 */
export function databaseHardenStatements(): string[] {
  const loginRoles = rolePlan()
    .filter((role) => role.login)
    .map((role) => quoteIdent(role.name));
  return [
    `DO $hardening$
    DECLARE target name := current_database();
    BEGIN
      EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', target);
      REVOKE CREATE ON SCHEMA public FROM PUBLIC;
      EXECUTE format('ALTER DATABASE %I SET timezone = %L', target, 'UTC');
      EXECUTE format('ALTER DATABASE %I SET search_path = pg_catalog', target);
      EXECUTE format('GRANT CREATE ON DATABASE %I TO ${quoteIdent('agentdb_owner')}', target);
      EXECUTE format('GRANT CONNECT ON DATABASE %I TO ${loginRoles.join(', ')}', target);
    END;
    $hardening$;`,
  ];
}
