/**
 * Exact eleven-role foundation from docs/agentdb-build-spec.md §9.2 plus
 * `agentdb_migration_executor` from the canonical specification §22.2.
 *
 * agentdb_health is named for probes. LOGIN is set so a probe can connect;
 * it receives no memberships.
 *
 * agentdb_migration_executor is NOLOGIN and holds no privilege on `core` at
 * rest. Tenant module SQL runs as this role (through a transaction-scoped
 * SECURITY DEFINER entry point), so it can neither write `core.*` nor change
 * RLS on core tables, and `SET ROLE`/`RESET ROLE` are refused inside it.
 * agentdb_owner is a member so the module control plane can hand tenant
 * objects to it; the executor is never a member of an owner role.
 */
export const EXACT_ROLE_NAMES = [
  'agentdb_owner',
  'agentdb_migrator',
  'agentdb_extension_owner',
  'agentdb_queue_owner',
  'agentdb_queue_migrator',
  'agentdb_health',
  'agentdb_api',
  'agentdb_queue_api',
  'agentdb_coordinator',
  'agentdb_queue_coordinator',
  'agentdb_migration_executor',
] as const;

export type ExactRoleName = (typeof EXACT_ROLE_NAMES)[number];

export const FORBIDDEN_ROLE_ALIASES = ['agentdb_deploy', 'agentdb_queue'] as const;

export type RoleAttributes = {
  name: ExactRoleName;
  login: boolean;
  superuser: false;
  inherit: true;
  createrole: false;
  createdb: false;
  replication: false;
  bypassrls: false;
  memberships: ExactRoleName[];
};

export function quoteIdent(name: string): string {
  if (!(EXACT_ROLE_NAMES as readonly string[]).includes(name)) {
    throw new Error(`refusing to quote non-allowlisted role: ${name}`);
  }
  return `"${name.replaceAll('"', '""')}"`;
}

export function rolePlan(): RoleAttributes[] {
  return [
    {
      name: 'agentdb_owner',
      login: false,
      superuser: false,
      inherit: true,
      createrole: false,
      createdb: false,
      replication: false,
      bypassrls: false,
      memberships: ['agentdb_migration_executor'],
    },
    {
      name: 'agentdb_migrator',
      login: true,
      superuser: false,
      inherit: true,
      createrole: false,
      createdb: false,
      replication: false,
      bypassrls: false,
      memberships: ['agentdb_owner'],
    },
    {
      name: 'agentdb_extension_owner',
      login: false,
      superuser: false,
      inherit: true,
      createrole: false,
      createdb: false,
      replication: false,
      bypassrls: false,
      memberships: [],
    },
    {
      name: 'agentdb_queue_owner',
      login: false,
      superuser: false,
      inherit: true,
      createrole: false,
      createdb: false,
      replication: false,
      bypassrls: false,
      memberships: [],
    },
    {
      name: 'agentdb_queue_migrator',
      login: true,
      superuser: false,
      inherit: true,
      createrole: false,
      createdb: false,
      replication: false,
      bypassrls: false,
      memberships: ['agentdb_queue_owner'],
    },
    {
      name: 'agentdb_health',
      login: true,
      superuser: false,
      inherit: true,
      createrole: false,
      createdb: false,
      replication: false,
      bypassrls: false,
      memberships: [],
    },
    {
      name: 'agentdb_api',
      login: true,
      superuser: false,
      inherit: true,
      createrole: false,
      createdb: false,
      replication: false,
      bypassrls: false,
      memberships: [],
    },
    {
      name: 'agentdb_queue_api',
      login: true,
      superuser: false,
      inherit: true,
      createrole: false,
      createdb: false,
      replication: false,
      bypassrls: false,
      memberships: [],
    },
    {
      name: 'agentdb_coordinator',
      login: true,
      superuser: false,
      inherit: true,
      createrole: false,
      createdb: false,
      replication: false,
      bypassrls: false,
      memberships: [],
    },
    {
      name: 'agentdb_queue_coordinator',
      login: true,
      superuser: false,
      inherit: true,
      createrole: false,
      createdb: false,
      replication: false,
      bypassrls: false,
      memberships: [],
    },
    {
      name: 'agentdb_migration_executor',
      login: false,
      superuser: false,
      inherit: true,
      createrole: false,
      createdb: false,
      replication: false,
      bypassrls: false,
      memberships: [],
    },
  ];
}

export function assertNoForbiddenAlias(name: string): void {
  if ((FORBIDDEN_ROLE_ALIASES as readonly string[]).includes(name)) {
    throw new Error(`forbidden role alias: ${name}`);
  }
}
