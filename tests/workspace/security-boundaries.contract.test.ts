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
import { discoverCoreMigrations } from '../../packages/db-core/src/migration/index.ts';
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
    const bind = 'bind_external_message(uuid, uuid, text, text, uuid, text, uuid)';
    expect(() =>
      assertSecurityInvariants(priv('agentdb_queue_api', bind, 'EXECUTE')),
    ).not.toThrow();
    expect(() =>
      assertSecurityInvariants(priv('agentdb_queue_api', 'message_outbound', 'SELECT')),
    ).not.toThrow();
    // Another queue role, a write privilege or a different signature stays a leak.
    expect(() =>
      assertSecurityInvariants(priv('agentdb_queue_coordinator', bind, 'EXECUTE')),
    ).toThrow(/queue role .* on core/);
    expect(() =>
      assertSecurityInvariants(priv('agentdb_queue_api', 'message_outbound', 'INSERT')),
    ).toThrow(/queue role .* on core/);
    expect(() =>
      assertSecurityInvariants(
        priv(
          'agentdb_queue_api',
          'bind_external_message(uuid, uuid, text, text, uuid, text)',
          'EXECUTE',
        ),
      ),
    ).toThrow(/queue role .* on core/);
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
    expect(discovered.map((row) => row.identity)).toEqual([
      '20261218000100__extensions_roles_and_guc_context',
      '20261218000200__identity_tenants_groups_and_pq_principals',
      '20261218000300__single_queue_definitions_and_pool_tokens',
      '20261218000400__cases_tasks_runs_and_waits',
      '20261218000500__processing_active_handoff_and_holds',
      '20261218000600__actions_artifacts_and_idempotency',
      '20261218000700__hierarchical_token_and_spend_budgets',
      '20261218000800__shared_outbox_messaging',
      '20261218000900__event_envelopes_signals_and_evolution',
      '20261218010000__module_control_plane',
      '20261218020000__governance_hooks_and_business_rules',
      '20261219000000__identity_and_artifact_commands',
      '20261220000100__publication_commands',
      '20261220000200__worker_and_module_control',
      '20261220000300__query_admission_and_claim_payload',
      '20261220000400__recover_expired_delivery',
      '20261220000500__approved_module_dispatch',
      '20261220000600__parented_model_spend',
      '20261220000700__worker_delivery',
      '20261220000800__crash_redelivery',
      '20261221000100__runtime_role_authority_writes',
      '20261222000100__capability_grant_administration',
      '20261223000100__cutover_gate_tenant_purge_and_recovery_freeze',
      '20261223000300__case_task_wait_run_queue_commands',
      '20261223000500__processing_intakes_and_human_decisions',
      '20261223000600__governance_policy_settings_and_specializations',
      '20261223000700__mailbox_queue_delivery',
      '20261223000900__queue_and_dispatch_plumbing',
      '20261223000901__actions_context_and_provider_dispatch',
      '20261223001000__task_work_cohort_drain_park_replay',
      '20261223001001__messaging_host_commands',
      '20261223001100__runtime_role_authority_writes',
      '20261223001200__action_approval_governance_gate',
      '20261223001300__human_decision_redrive_guard',
      '20261223001500__shared_outbox_queue_commands',
      '20261223002000__reconcile_runtime_role_authority_writes',
    ]);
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
