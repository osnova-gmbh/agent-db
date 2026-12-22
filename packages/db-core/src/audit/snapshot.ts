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

// Cross-schema bridge: the core function owner locks one pg-boss row while the
// API queue role can invoke only named SECURITY DEFINER entry points.
const CROSS_SCHEMA_PRIVILEGES = new Set([
  'agentdb_owner:pgboss:pgboss:USAGE',
  'agentdb_owner:pgboss:job:SELECT',
  'agentdb_owner:pgboss:job:UPDATE',
  'agentdb_queue_api:core:core:USAGE',
  'agentdb_queue_coordinator:core:core:USAGE',
  'agentdb_queue_coordinator:core:queue_require_recovery_active():EXECUTE',
  'agentdb_queue_coordinator:core:queue_transaction_targets():EXECUTE',
  'agentdb_queue_coordinator:core:queue_bind_transaction_job(uuid, uuid):EXECUTE',
  'agentdb_queue_coordinator:core:queue_action_transaction_targets():EXECUTE',
  'agentdb_queue_coordinator:core:queue_bind_action_job(uuid, uuid, text, bigint, uuid):EXECUTE',
  'agentdb_queue_coordinator:core:queue_claim_action_delivery(uuid, uuid, text, bigint, uuid, integer):EXECUTE',
  'agentdb_queue_coordinator:core:queue_action_delivery_target(uuid):EXECUTE',
  'agentdb_queue_coordinator:core:queue_record_action_delivery(uuid, uuid, uuid, integer, text, text):EXECUTE',
  // Migration 270: the coordinator closes its own dead delivery and releases its lock.
  'agentdb_queue_coordinator:core:queue_release_dead_action_delivery(uuid, uuid, integer):EXECUTE',
  'agentdb_queue_coordinator:core:queue_timer_transaction_targets():EXECUTE',
  'agentdb_queue_coordinator:core:queue_bind_timer_job(uuid, uuid, uuid):EXECUTE',
  'agentdb_queue_coordinator:core:queue_release_timer(uuid, uuid, uuid, uuid, integer):EXECUTE',
  // Migration 321: tenant-fair pg-boss priority for jobs this transaction binds.
  'agentdb_queue_coordinator:core:queue_transaction_fair_priority(uuid):EXECUTE',
  'agentdb_queue_coordinator:core:queue_action_fair_priority(uuid, uuid, text, bigint):EXECUTE',
  ...[
    'queue_transaction_targets()',
    'queue_bind_transaction_job(uuid, uuid)',
    'queue_action_transaction_targets()',
    'queue_bind_action_job(uuid, uuid, text, bigint, uuid)',
    'queue_timer_transaction_targets()',
    'queue_bind_timer_job(uuid, uuid, uuid)',
    'queue_admission_target(uuid)',
    // Migration 321: tenant-fair pg-boss priority for the job about to be bound.
    'queue_transaction_fair_priority(uuid)',
    'queue_action_fair_priority(uuid, uuid, text, bigint)',
    'queue_admission_fair_priority(uuid)',
    'queue_require_recovery_active()',
    'queue_bind_job(uuid, uuid)',
    'worker_queue_names(uuid)',
    'queue_claim_delivery(uuid, uuid, integer, text, bytea)',
    'queue_replay_claim(text, bytea)',
    'queue_delivery_target(uuid, uuid, text)',
    'queue_fail_attempt(uuid, integer, text, text, uuid)',
    'queue_fail_attempt(uuid, integer, text, text, uuid, boolean)',
    'queue_park_attempt(uuid, integer, text, uuid)',
    // The park receipt committed with its park, for same-key replay.
    'queue_record_park_receipt(uuid, text, bytea, jsonb)',
    'queue_mutation_replay(uuid, uuid, text, text, text, bytea)',
    'queue_reserve_mutation(uuid, uuid, text, text, text, bytea)',
    'queue_finish_mutation(uuid, uuid, text, text, bytea, jsonb)',
    'queue_run_cancel_jobs(uuid)',
    'queue_finalize_run_cancel(uuid)',
    'require_action_approver()',
    'action_review_queue_name()',
    'queue_replay_action_review_claim(text)',
    'queue_claim_action_review(uuid, integer, text)',
    'queue_replay_action_review_decision(text, bytea)',
    'queue_decide_action_review(uuid, integer, text, text, bytea)',
    'queue_action_review_cancellations()',
    'queue_finish_action_review_cancellation(uuid)',
    'require_mailbox_scanner(uuid)',
    'register_mailbox_queue_source(uuid, text, text, text, uuid, text, bytea)',
    'mailbox_queue_name(uuid, text)',
    'mailbox_scan_cadence(uuid)',
    'mailbox_schedule_next_scan(uuid, uuid, integer)',
    'mailbox_live_delivery(uuid, text, uuid, integer)',
    'mailbox_replay_claim(uuid, text, text)',
    'mailbox_claim_delivery(uuid, text, uuid, integer, text)',
    'mailbox_replay_result(uuid, text, text, bytea)',
    'mailbox_record_result(uuid, text, uuid, integer, text, bytea, jsonb)',
    'mailbox_advance_scan_checkpoint(uuid, uuid, integer, integer, jsonb)',
    'mailbox_existing_attachment(uuid, text, text, text)',
    'mailbox_bind_attachment(uuid, text, text, text, uuid)',
    'mailbox_confirm_attachment(uuid, uuid, integer)',
    'mailbox_claim_owner(uuid, text, uuid, integer)',
    'cmd_cancel_run(uuid, bigint, text, bytea)',
    // Attempt-token verification for attempt-keyed worker routes (the queue role reads no core table).
    'verify_worker_attempt(uuid, bytea, uuid, boolean)',
    'begin_request(text, uuid, uuid, uuid, uuid, uuid)',
    // Migration 300: acting as another principal of the transaction's own tenant.
    'switch_request_principal(uuid)',
    // Migration 320: pg-boss-managed worker mutations bind their attempt's tenant.
    'bind_worker_attempt(uuid, text)',
    'recovery_mode()',
    'cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb)',
    'cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb, jsonb)',
    'cmd_admit_processing_intake(jsonb, text, bytea)',
    'cmd_admit_governed_processing_intake(jsonb, text, bytea)',
    'cmd_heartbeat_attempt(uuid, integer)',
    'cmd_park_attempt(uuid, integer, uuid)',
    'cmd_complete_attempt(uuid, integer, text, text, bytea)',
    'cmd_settle_processing_attempt(jsonb, text, bytea)',
  ].map((name) => `agentdb_queue_api:core:${name}:EXECUTE`),
  // Agent messaging delivery host (migrations 219-240): SECURITY DEFINER entry
  // points that re-check tenant, principal and capability, plus read-only views.
  ...[
    'message_owner_visible(uuid, uuid)',
    'require_message_capability(text, text)',
    'purge_message_retention(integer)',
    'purge_tenant_message_retention(integer)',
    'message_admission_principal(text, uuid, text)',
    'record_message_admission(text, text)',
    'bind_message(uuid, uuid, text, text, bytea, uuid, text, uuid, uuid, uuid, timestamp with time zone, integer, uuid)',
    // Migration 229: the same commands storing the admitting trace context.
    'bind_message(uuid, uuid, text, text, bytea, uuid, text, uuid, uuid, uuid, timestamp with time zone, integer, uuid, text)',
    'bind_external_message(uuid, uuid, text, text, uuid, text, uuid)',
    // The unpinned overload remains callable only to fail closed for older hosts.
    'enqueue_message_delivery(uuid, uuid, uuid, text, text, jsonb, bytea, text, uuid, timestamp with time zone, integer)',
    'enqueue_message_delivery(uuid, uuid, uuid, text, text, jsonb, bytea, text, uuid, timestamp with time zone, integer, text)',
    'enqueue_message_delivery(uuid, uuid, uuid, text, text, jsonb, bytea, text, uuid, timestamp with time zone, integer, text, text)',
    'reconcile_message_outcome(uuid, text)',
    'rebind_message_delivery(uuid, uuid)',
    'mark_message_attempted(uuid)',
    'settle_message_delivery(uuid, text, jsonb, uuid, integer)',
    'poll_message_delivery(uuid, jsonb, uuid, uuid, integer)',
    'message_pending_count(text)',
    'message_task_version(text, uuid)',
    'cmd_get_run(uuid)',
    'get_processing_item(jsonb)',
    'lock_message_delivery(uuid)',
    'lock_message_recovery(text)',
    'record_message_cancellation(text, uuid, text)',
    // Migration 240: budget reservation at admission, spike suspension and budget changes.
    'reserve_message_spend(uuid)',
    'record_message_spend_suspension(uuid)',
    'put_message_spend_budget(uuid, text, text, text, text, integer)',
    // Migration 250: context readers the message policies evaluate once per statement.
    // Granted to the same roles as message_owner_visible; they return only the caller's own
    // tenant and principal, or NULL without a request context.
    'message_owner_tenant()',
    'message_owner_principal()',
    // Migration 293: the tenant check of the spend tables' policies (migration 240), which
    // this role already reads for the spend metrics. It answers only whether a tenant is
    // the caller's own (or the request is platform-scoped), like the readers above.
    'tenant_visible(uuid)',
    // Migration 260: batched external admission, claim and settlement.
    'admit_message_batch(jsonb, integer, integer)',
    'claim_message_batch(jsonb)',
    'settle_message_batch(jsonb)',
    // Migration 20261223001500: the shared outbox's admission, claim, settlement and lease
    // recovery commands; the role holds no write grant on core.message_outbound itself.
    'outbox_require_senders(uuid[], uuid[], text[])',
    'outbox_admit_pending(uuid[], uuid[], text[], text[], text[], jsonb[], bytea[], text[], timestamp with time zone[], timestamp with time zone[])',
    'outbox_claim(integer, text, double precision, uuid, uuid)',
    'outbox_release_unpinned(uuid[], uuid[], double precision)',
    'outbox_settle(integer[], uuid[], uuid[], integer[], text[], text[], jsonb[], double precision)',
    'outbox_reconcile(integer, integer, uuid, uuid)',
  ].map((name) => `agentdb_queue_api:core:${name}:EXECUTE`),
  ...[
    'message_bindings',
    'message_outbound',
    'external_message_bindings',
    'message_spend_budgets',
    'message_spend_reservations',
    'message_spend_suspensions',
  ].map((name) => `agentdb_queue_api:core:${name}:SELECT`),
]);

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
    const bridge = CROSS_SCHEMA_PRIVILEGES.has(
      `${priv.grantee}:${priv.schema}:${priv.name}:${priv.privilege}`,
    );
    if (
      (CORE_ROLES as readonly string[]).includes(priv.grantee) &&
      priv.schema === 'pgboss' &&
      !bridge
    ) {
      throw new Error(`core role ${priv.grantee} has ${priv.privilege} on pgboss.${priv.name}`);
    }
    if (
      (QUEUE_ROLES as readonly string[]).includes(priv.grantee) &&
      priv.schema === 'core' &&
      !bridge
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
