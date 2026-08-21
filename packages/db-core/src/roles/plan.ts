/**
 * Exact ten-role plan from docs/db/role-matrix.json and
 * 04-database-contracts-and-security.md §2.
 *
 * agentdb_health is named for probes. Slice A does not invent GRANT
 * statements for it. LOGIN is set so a probe can connect; no memberships.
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
      memberships: [],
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
  ];
}

export function assertNoForbiddenAlias(name: string): void {
  if ((FORBIDDEN_ROLE_ALIASES as readonly string[]).includes(name)) {
    throw new Error(`forbidden role alias: ${name}`);
  }
}
