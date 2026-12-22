import { readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BOOTSTRAP_CORE_TABLES,
  EXACT_ROLE_NAMES,
  SECURITY_SNAPSHOT_QUERIES,
  assertSecurityInvariants,
  databaseHardenStatements,
  normalizeSecuritySnapshot,
  type SecuritySnapshot,
} from '../../packages/db-core/src/index.ts';
import { queueRoleCorePrivileges } from '../../packages/db-core/src/audit/snapshot.ts';
import { discoverCoreMigrations } from '../../packages/db-core/src/migration/index.ts';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/release-manifest.ts';
import {
  QUEUE_RUNTIME_ROLES,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

function sample(): SecuritySnapshot {
  return {
    roles: [
      {
        name: 'agentdb_api',
        login: true,
        superuser: false,
        createdb: false,
        createrole: false,
        replication: false,
        bypassrls: false,
      },
    ],
    memberships: [{ member: 'agentdb_migrator', role: 'agentdb_owner' }],
    owners: [{ kind: 'schema', schema: 'core', name: 'core', owner: 'agentdb_owner' }],
    privileges: [],
    defaultPrivileges: [],
  };
}

const QUEUE_ROLE_NAMES: readonly string[] = [
  'agentdb_queue_owner',
  'agentdb_queue_migrator',
  'agentdb_queue_api',
  'agentdb_queue_coordinator',
];

// Type aliases of the migrations, spelled as the privileges query prints them (regtype::text).
const TYPE_NAMES: Record<string, string> = {
  timestamptz: 'timestamp with time zone',
  int: 'integer',
  int4: 'integer',
  int8: 'bigint',
  bool: 'boolean',
  float8: 'double precision',
};

function splitTopLevel(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of list) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function auditName(kind: string, object: string): string {
  if (kind === 'SCHEMA') return object;
  const match = /^core\.(\w+)\s*(?:\(([^()]*)\))?$/.exec(object);
  if (!match?.[1]) throw new Error(`unrecognized ${kind} ${object}`);
  if (kind !== 'FUNCTION') return match[1];
  const args = splitTopLevel(match[2] ?? '').map((arg) => {
    const array = arg.endsWith('[]') ? '[]' : '';
    const base = arg
      .slice(0, arg.length - array.length)
      .trim()
      .toLowerCase();
    return `${TYPE_NAMES[base] ?? base}${array}`;
  });
  return `${match[1]}(${args.join(', ')})`;
}

/**
 * Replays every GRANT and REVOKE of migrations/core that names a queue role, as audit keys
 * (`grantee:schema:object:privilege`). Any other mention of a queue role, outside the
 * statement that creates the roles, is reported as unparsed so a new grant form cannot
 * slip past the comparison.
 */
function queueRoleGrantsFromMigrations(): { keys: Set<string>; unparsed: string[] } {
  const dir = join(repoRoot, 'migrations', 'core');
  const keys = new Set<string>();
  const unparsed: string[] = [];
  const statement =
    /\b(GRANT|REVOKE)\s+([A-Z]+(?:\s*,\s*[A-Z]+)*)\s+ON\s+(SCHEMA|TABLE|FUNCTION)\s+([\s\S]+?)\s+(?:TO|FROM)\s+([^;]+);/g;
  for (const file of readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort()) {
    const sql = readFileSync(join(dir, file), 'utf8').replace(/--[^\n]*/g, '');
    const covered: [number, number][] = [];
    for (const match of sql.matchAll(statement)) {
      const [text, verb, privilegeList, kind, objects, grantees] = match as unknown as string[];
      const roles = grantees
        .split(',')
        .map((role) => role.trim())
        .filter((role) => QUEUE_ROLE_NAMES.includes(role));
      if (roles.length === 0) continue;
      covered.push([match.index, match.index + text.length]);
      const privileges = privilegeList.split(',').map((privilege) => privilege.trim());
      for (const object of splitTopLevel(objects)) {
        const name = auditName(kind, object);
        const schema = kind === 'SCHEMA' ? name : 'core';
        for (const role of roles) {
          const prefix = `${role}:${schema}:${name}:`;
          if (verb === 'GRANT') {
            for (const privilege of privileges) keys.add(`${prefix}${privilege}`);
            continue;
          }
          for (const key of [...keys]) {
            if (!key.startsWith(prefix)) continue;
            if (privileges.includes('ALL') || privileges.includes(key.slice(prefix.length))) {
              keys.delete(key);
            }
          }
        }
      }
    }
    for (const mention of sql.matchAll(/\bagentdb_queue_\w+/g)) {
      const at = mention.index;
      if (covered.some(([start, end]) => at >= start && at < end)) continue;
      if (/^'agentdb_queue_\w+', (true|false)\)/.test(sql.slice(at - 1))) continue;
      unparsed.push(`${file}: ${sql.slice(at, at + 80)}`);
    }
  }
  return { keys, unparsed };
}

function privilegeRow(key: string) {
  const [grantee = '', schema = '', ...rest] = key.split(':');
  const privilege = rest.pop() ?? '';
  return { grantee, schema, name: rest.join(':'), privilege };
}

describe('security snapshot invariants', () => {
  it('normalizes without oids or timestamps and is stable', () => {
    const first = normalizeSecuritySnapshot(sample());
    const second = normalizeSecuritySnapshot({
      ...sample(),
      roles: [...sample().roles].reverse(),
    });
    expect(first).toEqual(second);
    expect(JSON.stringify(first)).not.toMatch(/oid|oid\b|recorded_at|applied_at/i);
  });

  it('audits ownership for every executable or data-bearing object kind', () => {
    expect(SECURITY_SNAPSHOT_QUERIES.owners).toMatch(
      /c\.relkind IN \('r', 'p', 'S', 'v', 'm', 'f'\)/,
    );
    expect(SECURITY_SNAPSHOT_QUERIES.owners).toMatch(/FROM pg_proc p/);
    expect(SECURITY_SNAPSHOT_QUERIES.owners).toMatch(/pg_get_function_identity_arguments/);
    expect(SECURITY_SNAPSHOT_QUERIES.owners).toMatch(/FROM pg_type t/);
    expect(SECURITY_SNAPSHOT_QUERIES.owners).toMatch(/THEN 'domain' ELSE 'type'/);
  });

  it('audits only the managed role allowlist, excluding local bootstrap accounts', () => {
    for (const query of [
      SECURITY_SNAPSHOT_QUERIES.roles,
      SECURITY_SNAPSHOT_QUERIES.memberships,
      SECURITY_SNAPSHOT_QUERIES.defaultPrivileges,
    ]) {
      for (const role of EXACT_ROLE_NAMES) expect(query).toContain(`'${role}'`);
      expect(query).not.toContain('agentdb_local');
      expect(query).not.toContain('LIKE');
    }
    expect(SECURITY_SNAPSHOT_QUERIES.memberships).toMatch(/WITH RECURSIVE reachable_memberships/);
    expect(SECURITY_SNAPSHOT_QUERIES.memberships).toMatch(
      /JOIN reachable_memberships prior ON am\.member = prior\.role/,
    );
  });

  it('rejects superuser, runtime ownership, and PUBLIC CREATE', () => {
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        roles: [{ ...sample().roles[0], superuser: true }],
      }),
    ).toThrow(/privilege widening/);
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        owners: [{ kind: 'table', schema: 'pgboss', name: 'job', owner: 'agentdb_api' }],
      }),
    ).toThrow(/runtime role owns/);
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        owners: [
          {
            kind: 'domain',
            schema: 'core',
            name: 'unsafe_identifier',
            owner: 'agentdb_api',
          },
        ],
      }),
    ).toThrow(/runtime role owns/);
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        owners: [
          {
            kind: 'function',
            schema: 'core',
            name: 'dangerous()',
            owner: 'agentdb_coordinator',
          },
        ],
      }),
    ).toThrow(/runtime role owns/);
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        privileges: [{ grantee: 'public', schema: 'public', name: 'public', privilege: 'CREATE' }],
      }),
    ).toThrow(/PUBLIC can CREATE/);
  });

  it('rejects BYPASSRLS and transitive runtime membership in an owner', () => {
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        roles: [{ ...sample().roles[0], bypassrls: true }],
      }),
    ).toThrow(/privilege widening/);
    // agentdb_queue_api -> agentdb_queue_owner through an intermediate role.
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        memberships: [{ member: 'agentdb_queue_api', role: 'agentdb_queue_owner' }],
      }),
    ).toThrow(/transitive membership/);
    // Two-hop path: api -> coordinator -> owner.
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        memberships: [
          { member: 'agentdb_api', role: 'agentdb_coordinator' },
          { member: 'agentdb_coordinator', role: 'agentdb_owner' },
        ],
      }),
    ).toThrow(/transitive membership/);
    // The intermediate role need not belong to the managed AgentDb allowlist.
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        memberships: [
          { member: 'agentdb_api', role: 'unmanaged_bridge' },
          { member: 'unmanaged_bridge', role: 'agentdb_owner' },
        ],
      }),
    ).toThrow(/transitive membership/);
  });

  it('admits only the messaging delivery host bridge to agentdb_queue_api', () => {
    const priv = (grantee: string, name: string, privilege: string) => ({
      ...sample(),
      privileges: [{ grantee, schema: 'core', name, privilege }],
    });
    const discard = 'outbox_discard(uuid, uuid, text)';
    expect(() =>
      assertSecurityInvariants(priv('agentdb_queue_api', discard, 'EXECUTE')),
    ).not.toThrow();
    expect(() =>
      assertSecurityInvariants(priv('agentdb_queue_api', 'message_outbound', 'SELECT')),
    ).not.toThrow();
    // Another queue role, a write privilege or a different signature stays a leak.
    expect(() =>
      assertSecurityInvariants(priv('agentdb_queue_coordinator', discard, 'EXECUTE')),
    ).toThrow(/queue role .* on core/);
    expect(() =>
      assertSecurityInvariants(priv('agentdb_queue_api', 'message_outbound', 'INSERT')),
    ).toThrow(/queue role .* on core/);
    expect(() =>
      assertSecurityInvariants(priv('agentdb_queue_api', 'outbox_discard(uuid, uuid)', 'EXECUTE')),
    ).toThrow(/queue role .* on core/);
  });

  it('allows exactly the queue-role grants of migrations/core on schema core', () => {
    const granted = queueRoleGrantsFromMigrations();
    expect(granted.unparsed).toEqual([]);
    expect(queueRoleCorePrivileges()).toEqual([...granted.keys].sort());
    expect(() =>
      assertSecurityInvariants({ ...sample(), privileges: [...granted.keys].map(privilegeRow) }),
    ).not.toThrow();
  });

  it('refuses every queue-role privilege on core outside the v2 grant set', () => {
    const leak = (row: { grantee: string; schema: string; name: string; privilege: string }) =>
      expect(
        () => assertSecurityInvariants({ ...sample(), privileges: [row] }),
        `${row.grantee}:${row.schema}:${row.name}:${row.privilege}`,
      ).toThrow(/queue role .* on core/);
    const allowed = queueRoleCorePrivileges().map(privilegeRow);
    for (const row of allowed) {
      // The same object for any other queue role is a leak.
      for (const grantee of QUEUE_ROLE_NAMES.filter((role) => role !== row.grantee)) {
        leak({ ...row, grantee });
      }
    }
    for (const row of allowed.filter((entry) => entry.privilege === 'SELECT')) {
      for (const privilege of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
        leak({ ...row, privilege });
      }
    }
    leak({ grantee: 'agentdb_queue_api', schema: 'core', name: 'core', privilege: 'CREATE' });
    // v1 bridge entries: deleted objects, and v2 objects the queue roles are not granted.
    leak({
      grantee: 'agentdb_queue_coordinator',
      schema: 'core',
      name: 'core',
      privilege: 'USAGE',
    });
    for (const name of [
      'queue_require_recovery_active()',
      'queue_bind_timer_job(uuid, uuid, uuid)',
    ]) {
      leak({ grantee: 'agentdb_queue_coordinator', schema: 'core', name, privilege: 'EXECUTE' });
    }
    for (const name of [
      'bind_external_message(uuid, uuid, text, text, uuid, text, uuid)',
      'begin_request(text, uuid, uuid, uuid, uuid, uuid)',
      'cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb)',
      'cmd_heartbeat_attempt(uuid, integer)',
      'tenant_visible(uuid, uuid)',
    ]) {
      leak({ grantee: 'agentdb_queue_api', schema: 'core', name, privilege: 'EXECUTE' });
    }
    for (const name of ['message_spend_budgets', 'message_outbound_hot', 'cases', 'principals']) {
      leak({ grantee: 'agentdb_queue_api', schema: 'core', name, privilege: 'SELECT' });
    }
  });

  it('keeps the owner-only pg-boss bridge for core roles', () => {
    const pgboss = (grantee: string, name: string, privilege: string) => ({
      ...sample(),
      privileges: [{ grantee, schema: 'pgboss', name, privilege }],
    });
    expect(() => assertSecurityInvariants(pgboss('agentdb_owner', 'job', 'SELECT'))).not.toThrow();
    expect(() => assertSecurityInvariants(pgboss('agentdb_owner', 'job', 'UPDATE'))).not.toThrow();
    expect(() =>
      assertSecurityInvariants(pgboss('agentdb_owner', 'pgboss', 'USAGE')),
    ).not.toThrow();
    expect(() => assertSecurityInvariants(pgboss('agentdb_owner', 'job', 'DELETE'))).toThrow(
      /core role .* on pgboss/,
    );
    expect(() => assertSecurityInvariants(pgboss('agentdb_owner', 'archive', 'SELECT'))).toThrow(
      /core role .* on pgboss/,
    );
    expect(() => assertSecurityInvariants(pgboss('agentdb_coordinator', 'job', 'SELECT'))).toThrow(
      /core role .* on pgboss/,
    );
  });

  it('rejects cross-schema privilege leaks and default-grant widening', () => {
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        privileges: [
          {
            grantee: 'agentdb_queue_api',
            schema: 'core',
            name: 'cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb, jsonb)',
            privilege: 'EXECUTE',
          },
        ],
      }),
    ).not.toThrow();
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        privileges: [
          {
            grantee: 'agentdb_queue_api',
            schema: 'core',
            name: 'cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb, text)',
            privilege: 'EXECUTE',
          },
        ],
      }),
    ).toThrow(/queue role .* on core/);
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        privileges: [
          { grantee: 'agentdb_api', schema: 'pgboss', name: 'job', privilege: 'SELECT' },
        ],
      }),
    ).toThrow(/core role .* on pgboss/);
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        privileges: [
          { grantee: 'agentdb_queue_api', schema: 'core', name: 'cases', privilege: 'SELECT' },
        ],
      }),
    ).toThrow(/queue role .* on core/);
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        defaultPrivileges: [
          {
            owner: 'agentdb_queue_owner',
            schema: 'pgboss',
            grantee: 'public',
            privilege: 'ALL',
            kind: 'table',
          },
        ],
      }),
    ).toThrow(/default privilege to PUBLIC/);
    expect(() =>
      assertSecurityInvariants({
        ...sample(),
        defaultPrivileges: [
          {
            owner: 'agentdb_queue_owner',
            schema: 'pgboss',
            grantee: 'agentdb_queue_api',
            privilege: 'ALL',
            kind: 'table',
          },
        ],
      }),
    ).toThrow(/default privilege to runtime role/);
  });
});

describe('bootstrap and queue install contracts', () => {
  it('lists only foundation bootstrap tables and owner-safe harden SQL', () => {
    expect(BOOTSTRAP_CORE_TABLES).toEqual(['schema_migrations', 'idempotency_records']);
    const harden = databaseHardenStatements().join('\n');
    expect(harden).toContain('target name := current_database()');
    expect(harden).toContain("format('REVOKE ALL ON DATABASE %I FROM PUBLIC', target)");
    expect(harden).toMatch(/REVOKE CREATE ON SCHEMA public FROM PUBLIC/);
    expect(harden).not.toMatch(/GRANT (?!CONNECT\b)\w+ ON .* TO .*agentdb_health/);
    const discovered = discoverCoreMigrations(repoRoot);
    expect(discovered.map((row) => row.identity)).toEqual(RELEASE_MANIFEST.core.migrations);
  });

  it('keeps queue install grants on the two queue runtime roles only', () => {
    expect(QUEUE_RUNTIME_ROLES).toEqual(['agentdb_queue_api', 'agentdb_queue_coordinator']);
    const sql = [...queueInstallPreludeStatements(), ...queueOwnershipAndGrantStatements()].join(
      '\n',
    );
    expect(sql).toMatch(/ALTER SCHEMA pgboss OWNER TO agentdb_queue_owner/);
    expect(sql).not.toMatch(/GRANT .* TO agentdb_health/);
    expect(sql).not.toMatch(/GRANT .* ON SCHEMA core/);
  });

  it('release manifest reports independent dimensions', async () => {
    const manifest = JSON.parse(
      await readFile(join(repoRoot, 'docs', 'release-manifest.json'), 'utf8'),
    );
    expect(manifest.core.schema).toBe('core');
    expect(manifest.core.migrations).toEqual(
      discoverCoreMigrations(repoRoot).map((migration) => migration.identity),
    );
    expect(manifest.core.migrations).toContain(manifest.components.schema);
    expect(Object.keys(manifest.components)).toEqual([
      'product',
      'schema',
      'api',
      'queue',
      'openapi',
      'sdk',
    ]);
    expect(Object.keys(manifest.generatedClients)).toEqual(['typescript', 'python']);
    expect(Object.values(manifest.components).every((version) => version.length > 0)).toBe(true);
    expect(manifest.api.package).toBe('@agentdb/api');
    expect(manifest.postgres.major).toBe(17);
    expect(manifest.pgboss).toEqual({ package: '12.27.0', schema: 37 });
  });
});
