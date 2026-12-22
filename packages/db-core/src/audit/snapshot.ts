import { EXACT_ROLE_NAMES } from '../roles/plan.js';

export type RoleSnapshot = {
  name: string;
  login: boolean;
  superuser: boolean;
  createdb: boolean;
  createrole: boolean;
  replication: boolean;
  bypassrls: boolean;
};

export type MembershipSnapshot = {
  member: string;
  role: string;
};

export type OwnerSnapshot = {
  kind:
    | 'schema'
    | 'table'
    | 'sequence'
    | 'view'
    | 'materialized-view'
    | 'foreign-table'
    | 'function'
    | 'type'
    | 'domain';
  schema: string;
  name: string;
  owner: string;
};

export type PrivilegeSnapshot = {
  grantee: string;
  schema: string;
  name: string;
  privilege: string;
};

export type DefaultPrivilegeSnapshot = {
  owner: string;
  schema: string;
  grantee: string;
  privilege: string;
  kind: string;
};

export type SecuritySnapshot = {
  roles: RoleSnapshot[];
  memberships: MembershipSnapshot[];
  owners: OwnerSnapshot[];
  privileges: PrivilegeSnapshot[];
  defaultPrivileges: DefaultPrivilegeSnapshot[];
};

const RUNTIME_ROLES = [
  'agentdb_api',
  'agentdb_queue_api',
  'agentdb_coordinator',
  'agentdb_queue_coordinator',
  'agentdb_health',
] as const;

const OWNER_ROLES = ['agentdb_owner', 'agentdb_queue_owner'] as const;
// Tenant module SQL runs as this role; at rest it may own nothing in core/pgboss,
// hold no privilege there and reach no owner role.
const MODULE_EXECUTOR_ROLE = 'agentdb_migration_executor';
const EXACT_ROLE_SQL = EXACT_ROLE_NAMES.map((name) => `'${name}'`).join(', ');

const CORE_ROLES = [
  'agentdb_owner',
  'agentdb_migrator',
  'agentdb_extension_owner',
  'agentdb_api',
  'agentdb_coordinator',
  'agentdb_health',
  'agentdb_migration_executor',
] as const;

const QUEUE_ROLES = [
  'agentdb_queue_owner',
  'agentdb_queue_migrator',
  'agentdb_queue_api',
  'agentdb_queue_coordinator',
] as const;

// Core roles on the pg-boss schema: the queue installer
// (packages/queue-boundary/src/install.ts) still grants agentdb_owner USAGE on the
// schema and SELECT, UPDATE on pgboss.job. Every other core-role privilege there is a leak.
const CORE_ROLE_PGBOSS_PRIVILEGES: ReadonlySet<string> = new Set([
  'agentdb_owner:pgboss:pgboss:USAGE',
  'agentdb_owner:pgboss:job:SELECT',
  'agentdb_owner:pgboss:job:UPDATE',
]);

/**
 * Queue roles on schema core: exactly what migrations/core grants. Only the message
 * host's role agentdb_queue_api holds anything there; agentdb_queue_owner,
 * agentdb_queue_migrator and agentdb_queue_coordinator hold nothing. Each key is
 * `grantee:schema:object:privilege`, functions with their argument types as the
 * privileges query prints them. Any queue-role privilege on core outside this set fails
 * the audit.
 */
const QUEUE_ROLE_CORE_PRIVILEGES: ReadonlySet<string> = new Set([
  // 20261222180000: the schema itself.
  'agentdb_queue_api:core:core:USAGE',
  ...[
    // 20261218000100: the tenant check of the messaging tables' policies.
    'tenant_visible(uuid)',
    // 20261218000200: acting as another principal of the request's own tenant, and the
    // per-recipient capability check.
    'switch_request_principal(uuid)',
    'require_message_capability(text, text)',
    // 20261218000800: the shared outbox commands, which re-check tenant, principal and
    // capability; the role holds no write grant on core.message_outbound itself.
    'outbox_require_senders(uuid[], uuid[], text[])',
    'outbox_admit_pending(uuid[], uuid[], text[], text[], text[], jsonb[], bytea[], text[], timestamp with time zone[], timestamp with time zone[])',
    'outbox_claim(integer, text, double precision, uuid, uuid)',
    'outbox_release_unpinned(uuid[], uuid[], double precision)',
    'outbox_settle(integer[], uuid[], uuid[], integer[], text[], text[], jsonb[], double precision)',
    'outbox_reconcile(integer, integer, uuid, uuid)',
    'outbox_list_dead(uuid, integer)',
    'outbox_redrive(uuid, uuid, text)',
    'outbox_discard(uuid, uuid, text)',
    'sweep_outbox_retention(integer, interval, interval)',
    // 20261218000800: the messaging entry points of the message host.
    'bind_message(uuid, uuid, text, text, bytea, uuid, text, uuid, uuid, uuid, timestamp with time zone, integer, uuid, text)',
    'message_pending_count(text)',
    'message_task_version(text, uuid)',
    'record_message_cancellation(text, uuid, text)',
    'purge_tenant_message_retention(integer)',
    'message_admission_principal(text, uuid, text)',
    'record_message_admission(text, text)',
    'cmd_get_run(uuid)',
    // 20261222190000: the message host admits and cancels native work.
    'cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb, jsonb)',
    'cmd_cancel_run(uuid, bigint, text, bytea)',
  ].map((name) => `agentdb_queue_api:core:${name}:EXECUTE`),
  // 20261218000800: read-only access to the messaging tables, under forced RLS.
  ...['message_bindings', 'external_message_bindings', 'message_outbound'].map(
    (name) => `agentdb_queue_api:core:${name}:SELECT`,
  ),
]);

/** A sorted copy of the queue-role allowlist on core, for comparison with the migrations. */
export function queueRoleCorePrivileges(): string[] {
  return [...QUEUE_ROLE_CORE_PRIVILEGES].sort();
}

export function normalizeSecuritySnapshot(input: SecuritySnapshot): SecuritySnapshot {
  const sortBy = <T>(rows: T[], keys: (keyof T)[]) =>
    [...rows].sort(
      (a, b) =>
        keys.map((key) => String(a[key]).localeCompare(String(b[key]))).find((n) => n !== 0) ?? 0,
    );
  return {
    roles: sortBy(input.roles, ['name']),
    memberships: sortBy(input.memberships, ['member', 'role']),
    owners: sortBy(input.owners, ['kind', 'schema', 'name', 'owner']),
    privileges: sortBy(input.privileges, ['grantee', 'schema', 'name', 'privilege']),
    defaultPrivileges: sortBy(input.defaultPrivileges ?? [], [
      'owner',
      'schema',
      'grantee',
      'privilege',
      'kind',
    ]),
  };
}

/**
 * Compute the transitive membership closure: member -> every role reachable
 * through zero or more intermediate memberships. A runtime role that reaches an
 * owner role through any path inherits owner authority and must be rejected.
 */
function transitiveMembershipClosure(memberships: MembershipSnapshot[]): Map<string, Set<string>> {
  const graph = new Map<string, string[]>();
  for (const row of memberships) {
    const list = graph.get(row.member) ?? [];
    list.push(row.role);
    graph.set(row.member, list);
  }
  const closure = new Map<string, Set<string>>();
  for (const member of graph.keys()) {
    const seen = new Set<string>();
    const stack = [...(graph.get(member) ?? [])];
    while (stack.length > 0) {
      const role = stack.pop();
      if (role === undefined) break;
      if (seen.has(role)) continue;
      seen.add(role);
      const next = graph.get(role);
      if (next) {
        stack.push(...next);
      }
    }
    closure.set(member, seen);
  }
  return closure;
}

export function assertSecurityInvariants(snapshot: SecuritySnapshot): void {
  for (const role of snapshot.roles) {
    if (role.superuser || role.bypassrls || role.createdb || role.createrole || role.replication) {
      throw new Error(`privilege widening on ${role.name}`);
    }
  }
  for (const owner of snapshot.owners) {
    if ((RUNTIME_ROLES as readonly string[]).includes(owner.owner)) {
      throw new Error(`runtime role owns ${owner.schema}.${owner.name}`);
    }
  }
  const closure = transitiveMembershipClosure(snapshot.memberships);
  for (const [member, roles] of closure) {
    if (!(RUNTIME_ROLES as readonly string[]).includes(member)) continue;
    for (const role of roles) {
      if ((OWNER_ROLES as readonly string[]).includes(role)) {
        throw new Error(`runtime transitive membership in owner: ${member} -> ${role}`);
      }
    }
  }
  for (const role of closure.get(MODULE_EXECUTOR_ROLE) ?? []) {
    if ((OWNER_ROLES as readonly string[]).includes(role)) {
      throw new Error(`module executor transitive membership in owner: ${role}`);
    }
  }
  for (const owner of snapshot.owners) {
    if (owner.owner === MODULE_EXECUTOR_ROLE) {
      throw new Error(`module executor owns ${owner.schema}.${owner.name}`);
    }
  }
  for (const priv of snapshot.privileges) {
    if (priv.grantee === MODULE_EXECUTOR_ROLE && priv.schema !== 'public') {
      throw new Error(
        `module executor holds ${priv.privilege} on ${priv.schema}.${priv.name} at rest`,
      );
    }
  }
  for (const priv of snapshot.privileges) {
    const key = `${priv.grantee}:${priv.schema}:${priv.name}:${priv.privilege}`;
    if (
      (CORE_ROLES as readonly string[]).includes(priv.grantee) &&
      priv.schema === 'pgboss' &&
      !CORE_ROLE_PGBOSS_PRIVILEGES.has(key)
    ) {
      throw new Error(`core role ${priv.grantee} has ${priv.privilege} on pgboss.${priv.name}`);
    }
    if (
      (QUEUE_ROLES as readonly string[]).includes(priv.grantee) &&
      priv.schema === 'core' &&
      !QUEUE_ROLE_CORE_PRIVILEGES.has(key)
    ) {
      throw new Error(`queue role ${priv.grantee} has ${priv.privilege} on core.${priv.name}`);
    }
  }
  for (const dp of snapshot.defaultPrivileges) {
    if (dp.grantee === 'public') {
      throw new Error(`default privilege to PUBLIC on ${dp.schema}`);
    }
    if ((RUNTIME_ROLES as readonly string[]).includes(dp.grantee)) {
      throw new Error(`default privilege to runtime role ${dp.grantee}`);
    }
  }
  const publicCreate = snapshot.privileges.find(
    (row) =>
      row.grantee === 'public' &&
      row.schema === 'public' &&
      row.name === 'public' &&
      row.privilege === 'CREATE',
  );
  if (publicCreate) {
    throw new Error('PUBLIC can CREATE in schema public');
  }
}

export const SECURITY_SNAPSHOT_QUERIES = {
  roles: `
SELECT r.rolname AS name, r.rolcanlogin AS login, r.rolsuper AS superuser,
       r.rolcreatedb AS createdb, r.rolcreaterole AS createrole,
       r.rolreplication AS replication, r.rolbypassrls AS bypassrls
FROM pg_roles r
WHERE r.rolname IN (${EXACT_ROLE_SQL})
ORDER BY 1;
`,
  memberships: `
WITH RECURSIVE reachable_memberships(member, role) AS (
  SELECT am.member, am.roleid
  FROM pg_auth_members am
  JOIN pg_roles m ON m.oid = am.member
  WHERE m.rolname IN (${EXACT_ROLE_SQL})
  UNION
  SELECT am.member, am.roleid
  FROM pg_auth_members am
  JOIN reachable_memberships prior ON am.member = prior.role
)
SELECT m.rolname AS member, r.rolname AS role
FROM reachable_memberships am
JOIN pg_roles m ON m.oid = am.member
JOIN pg_roles r ON r.oid = am.role
ORDER BY 1, 2;
`,
  owners: `
SELECT 'schema'::text AS kind, n.nspname AS schema, n.nspname AS name, r.rolname AS owner
FROM pg_namespace n
JOIN pg_roles r ON r.oid = n.nspowner
WHERE n.nspname IN ('core', 'pgboss')
UNION ALL
SELECT CASE c.relkind
         WHEN 'S' THEN 'sequence'
         WHEN 'v' THEN 'view'
         WHEN 'm' THEN 'materialized-view'
         WHEN 'f' THEN 'foreign-table'
         ELSE 'table'
       END,
       n.nspname, c.relname, r.rolname
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_roles r ON r.oid = c.relowner
WHERE n.nspname IN ('core', 'pgboss') AND c.relkind IN ('r', 'p', 'S', 'v', 'm', 'f')
UNION ALL
SELECT 'function', n.nspname,
       p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
       r.rolname
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
JOIN pg_roles r ON r.oid = p.proowner
WHERE n.nspname IN ('core', 'pgboss')
UNION ALL
SELECT CASE WHEN t.typtype = 'd' THEN 'domain' ELSE 'type' END,
       n.nspname, t.typname, r.rolname
FROM pg_type t
JOIN pg_namespace n ON n.oid = t.typnamespace
JOIN pg_roles r ON r.oid = t.typowner
WHERE n.nspname IN ('core', 'pgboss')
  AND t.typtype IN ('b', 'c', 'd', 'e', 'r', 'm')
ORDER BY 1, 2, 3;
`,
  privileges: `
SELECT CASE p.grantee WHEN 0 THEN 'public' ELSE grantee.rolname END AS grantee,
       n.nspname AS schema, n.nspname::text AS name, p.privilege_type AS privilege
FROM pg_namespace n
CROSS JOIN LATERAL aclexplode(n.nspacl) AS p
LEFT JOIN pg_roles grantee ON grantee.oid = p.grantee
WHERE n.nspname IN ('core', 'pgboss', 'public')
UNION ALL
SELECT CASE p.grantee WHEN 0 THEN 'public' ELSE grantee.rolname END,
       n.nspname, c.relname, p.privilege_type
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN LATERAL aclexplode(c.relacl) AS p
LEFT JOIN pg_roles grantee ON grantee.oid = p.grantee
WHERE n.nspname IN ('core', 'pgboss') AND c.relkind IN ('r', 'p')
UNION ALL
SELECT CASE acl.grantee WHEN 0 THEN 'public' ELSE grantee.rolname END,
       n.nspname, p.proname || '(' || COALESCE((
         SELECT string_agg(a.arg::regtype::text, ', ' ORDER BY a.ordinality)
         FROM unnest(p.proargtypes::oid[]) WITH ORDINALITY AS a(arg, ordinality)
       ), '') || ')',
       acl.privilege_type
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN LATERAL aclexplode(p.proacl) AS acl
LEFT JOIN pg_roles grantee ON grantee.oid = acl.grantee
WHERE n.nspname IN ('core', 'pgboss')
ORDER BY 1, 2, 3, 4;
`,
  defaultPrivileges: `
SELECT r.rolname AS owner, COALESCE(n.nspname, '') AS schema,
       CASE p.grantee WHEN 0 THEN 'public' ELSE grantee.rolname END AS grantee,
       p.privilege_type AS privilege,
       CASE d.defaclobjtype
         WHEN 'r' THEN 'table'
         WHEN 'S' THEN 'sequence'
         WHEN 'f' THEN 'function'
         WHEN 'n' THEN 'schema'
         WHEN 'T' THEN 'type'
         ELSE d.defaclobjtype
       END AS kind
FROM pg_default_acl d
JOIN pg_roles r ON r.oid = d.defaclrole
LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
CROSS JOIN LATERAL aclexplode(d.defaclacl) AS p
LEFT JOIN pg_roles grantee ON grantee.oid = p.grantee
WHERE r.rolname IN (${EXACT_ROLE_SQL})
   OR n.nspname IN ('core', 'pgboss')
ORDER BY 1, 2, 3, 4, 5;
`,
} as const;
