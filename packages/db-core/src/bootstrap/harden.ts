import { quoteIdent, rolePlan } from '../roles/plan.js';

/** Slice A core objects from 03-schema.md §3 plus the runner ledger. */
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
  const statements = [
    'REVOKE ALL ON DATABASE agentdb FROM PUBLIC;',
    'REVOKE CREATE ON SCHEMA public FROM PUBLIC;',
    "ALTER DATABASE agentdb SET timezone = 'UTC';",
    'ALTER DATABASE agentdb SET search_path = pg_catalog;',
    `GRANT CREATE ON DATABASE agentdb TO ${quoteIdent('agentdb_owner')};`,
  ];
  for (const role of rolePlan()) {
    if (!role.login) continue;
    statements.push(`GRANT CONNECT ON DATABASE agentdb TO ${quoteIdent(role.name)};`);
  }
  return statements;
}
