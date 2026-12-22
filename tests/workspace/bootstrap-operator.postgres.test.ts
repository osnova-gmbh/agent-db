import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../packages/db-core/src/migration/index.ts';
import { createPrincipalMembershipDirectory } from '../../packages/database/src/index.ts';
import { createTestRequestAuthenticator } from '../../packages/deployment/src/index.ts';

/**
 * scripts/bootstrap-operator.mjs on a migrated PG17: only the migrator may bind the
 * first platform operator, only on an untouched installation, and a retry with the
 * same binding replays the receipt while a different or revoked binding fails closed.
 * The bound operator then administers recipient grants that gate message authority.
 * Set AGENTDB_TEST_EXTERNAL_PG_PORT to reuse an already running (fresh) server.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const script = join(repoRoot, 'scripts', 'bootstrap-operator.mjs');
const CANARY = 'CANARY_bootstrap_operator_pg17_do_not_print';
const external = process.env['AGENTDB_TEST_EXTERNAL_PG_PORT'];
const testPort = external ?? process.env['AGENTDB_BOOTSTRAP_OPERATOR_TEST_PORT'] ?? '55479';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';
const SUPERUSER = { user: 'agentdb_local', password: 'replace-me-local-only' };

function roleConfig(user: string, password = CANARY): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(testPort),
    connectionTimeoutMillis: 5_000,
    user,
    password,
    database: 'agentdb',
  };
}

async function startEphemeralPostgres(containerName: string): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  const args = ['run', '-d', '--rm', '--name', containerName, '--cpus', '1', '--memory', '1g'];
  args.push('-p', `127.0.0.1:${testPort}:5432`);
  for (const value of [
    `POSTGRES_USER=${SUPERUSER.user}`,
    `POSTGRES_PASSWORD=${SUPERUSER.password}`,
    'POSTGRES_DB=agentdb',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    'LANG=C.UTF-8',
    'LC_ALL=C.UTF-8',
  ])
    args.push('-e', value);
  const extraLabel = process.env['AGENTDB_DOCKER_LABEL'];
  if (extraLabel) args.push('--label', extraLabel);
  args.push(pgImage, 'postgres', '-c', 'statement_timeout=30s', '-c', 'max_connections=50');
  await execFileAsync(dockerBin, args);
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const probe = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
    const ok = await probe.connect().then(
      () => probe.end().then(() => true),
      () =>
        probe.end().then(
          () => false,
          () => false,
        ),
    );
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL 17 container ${containerName} did not become ready in time`);
}

/** Runs the operator script exactly as an operator would, with libpq environment only. */
async function bootstrap(
  file: string,
  user: string,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const env: NodeJS.ProcessEnv = {
    PATH: process.env['PATH'],
    PGHOST: '127.0.0.1',
    PGPORT: testPort,
    PGUSER: user,
    PGPASSWORD: CANARY,
    PGDATABASE: 'agentdb',
  };
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [script, file], {
      cwd: repoRoot,
      env,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failed = error as { code?: number; stdout?: string; stderr?: string };
    return { code: failed.code ?? -1, stdout: failed.stdout ?? '', stderr: failed.stderr ?? '' };
  }
}

const OPERATOR = '11111111-1111-1111-1111-111111111111';
const containerName = `agentdb-bootstrap-operator-${randomUUID().slice(0, 8)}`;

describe('operator bootstrap script on PG17', () => {
  beforeAll(async () => {
    if (!external) await startEphemeralPostgres(containerName);
  }, 60_000);
  afterAll(async () => {
    if (!external)
      await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  });

  it('binds the first platform operator once and replays the same receipt', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agentdb-bootstrap-'));
    try {
      const admin = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
      await admin.connect();
      try {
        for (const sql of [
          ...provisionRoleStatements({ ...process.env, [ROLE_CANARY_ENV]: CANARY }),
          'GRANT CREATE ON DATABASE agentdb TO agentdb_owner',
        ])
          await admin.query(sql);
        await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });

        const binding = { issuer: 'https://identity.invalid', subject: 'first-operator' };
        const file = join(dir, 'binding.json');
        await writeFile(file, JSON.stringify(binding));
        const other = join(dir, 'other.json');
        await writeFile(other, JSON.stringify({ ...binding, subject: 'second-operator' }));
        const insecure = join(dir, 'insecure.json');
        await writeFile(
          insecure,
          JSON.stringify({ ...binding, issuer: 'http://identity.invalid' }),
        );
        const failure =
          'Operator bootstrap failed; inspect configuration and installation state.\n';

        // The API role holds no EXECUTE on the operator command.
        expect(await bootstrap(file, 'agentdb_api')).toEqual({
          code: 1,
          stdout: '',
          stderr: failure,
        });
        expect((await bootstrap(insecure, 'agentdb_migrator')).code).toBe(1);
        // An installation that already holds any principal is not untouched.
        await admin.query('BEGIN');
        await admin.query(
          "INSERT INTO core.principals(principal_id,kind,display_name) VALUES(gen_random_uuid(),'user','Existing')",
        );
        await expect(
          admin.query('SELECT core.bootstrap_operator($1,$2)', [binding.issuer, binding.subject]),
        ).rejects.toThrow(/invalid_transition/);
        await admin.query('ROLLBACK');

        const first = await bootstrap(file, 'agentdb_migrator');
        expect(first.code, first.stderr).toBe(0);
        const receipt = JSON.parse(first.stdout) as Record<string, unknown>;
        expect(receipt).toEqual({
          principalId: '11111111-1111-1111-1111-111111111111',
          completedAt: expect.any(String),
        });
        // Idempotent: the same binding replays the identical receipt and writes nothing.
        expect(await bootstrap(file, 'agentdb_migrator')).toEqual(first);
        expect((await bootstrap(other, 'agentdb_migrator')).code).toBe(1);
        const state = await admin.query(
          `SELECT
            (SELECT count(*)::int FROM core.operator_bootstrap) AS receipts,
            (SELECT count(*)::int FROM core.principals) AS principals,
            (SELECT count(*)::int FROM core.principal_identities) AS identities,
            (SELECT kind||'/'||status FROM core.principals WHERE principal_id=$1) AS admin,
            (SELECT principal_id::text FROM core.principal_identities
              WHERE issuer=$2 AND subject=$3 AND revoked_at IS NULL) AS bound`,
          [receipt['principalId'], binding.issuer, binding.subject],
        );
        expect(state.rows[0]).toEqual({
          receipts: 1,
          principals: 1,
          identities: 1,
          admin: 'platform_admin/active',
          bound: receipt['principalId'],
        });

        // The caller's request scope is unchanged by the command.
        const migrator = new pg.Client(roleConfig('agentdb_migrator'));
        await migrator.connect();
        try {
          await migrator.query('BEGIN');
          await migrator.query('SELECT core.bootstrap_operator($1,$2)', [
            binding.issuer,
            binding.subject,
          ]);
          const scope = await migrator.query("SELECT current_setting('agentdb.scope', true) AS s");
          expect(scope.rows[0].s ?? '').toBe('');
          await migrator.query('ROLLBACK');
        } finally {
          await migrator.end();
        }

        // The bound identity authenticates as the platform administrator.
        const pool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 2 });
        try {
          const directory = createPrincipalMembershipDirectory(pool, { listenRevocations: false });
          const authenticator = createTestRequestAuthenticator({
            directory,
            mappings: new Map([['operator-token', binding]]),
          });
          await expect(
            authenticator.authenticate({
              authorizationHeader: 'Bearer operator-token',
              path: '/v1/admin/tenants',
              requestId: randomUUID(),
              correlationId: randomUUID(),
            }),
          ).resolves.toMatchObject({ scope: 'platform', principalId: receipt['principalId'] });
        } finally {
          await pool.end();
        }

        // A revoked binding no longer replays.
        await admin.query(
          'UPDATE core.principal_identities SET revoked_at=clock_timestamp() WHERE issuer=$1 AND subject=$2',
          [binding.issuer, binding.subject],
        );
        expect((await bootstrap(file, 'agentdb_migrator')).code).toBe(1);
      } finally {
        await admin.end();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it('lets only the operator administer recipient grants that gate message authority per tenant', async () => {
    const admin = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
    const api = new pg.Client(roleConfig('agentdb_api'));
    await admin.connect();
    await api.connect();
    try {
      const [tenantA, tenantB, member, outsider] = [
        randomUUID(),
        randomUUID(),
        randomUUID(),
        randomUUID(),
      ];
      await admin.query(
        "INSERT INTO core.tenants(tenant_id,slug,display_name) VALUES($1,'grant-a','A'),($2,'grant-b','B')",
        [tenantA, tenantB],
      );
      await admin.query(
        "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'user','Member'),($2,'user','Outsider')",
        [member, outsider],
      );
      await admin.query(
        "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$3,'member'),($2,$4,'member')",
        [tenantA, tenantB, member, outsider],
      );
      // One API transaction under the request context begin_request establishes.
      const as = async (
        scope: string,
        tenant: string | null,
        principal: string,
        sql: string,
        params: unknown[] = [],
      ) => {
        await api.query('BEGIN');
        try {
          await api.query(
            'SELECT core.begin_request($1,$2,$3,gen_random_uuid(),gen_random_uuid())',
            [scope, tenant, principal],
          );
          const row = (await api.query(sql, params)).rows[0] as Record<string, unknown> | undefined;
          await api.query('COMMIT');
          return row?.['r'];
        } catch (error) {
          await api.query('ROLLBACK');
          throw error;
        }
      };
      const hash = (text: string) => createHash('sha256').update(text).digest();
      const grant = (
        tenant: string,
        principal: string,
        scope: object,
        key: string,
        by = OPERATOR,
        kind = 'platform',
      ) =>
        as(
          kind,
          kind === 'platform' ? null : tenant,
          by,
          "SELECT core.cmd_grant_capability($1,$2,NULL,'messages.send',$3::jsonb,$4,$5) AS r",
          [tenant, principal, JSON.stringify(scope), key, hash(key + JSON.stringify(scope))],
        );
      const revoke = (tenant: string, id: unknown, version: number, key: string) =>
        as('platform', null, OPERATOR, 'SELECT core.cmd_revoke_capability($1,$2,$3,$4,$5) AS r', [
          tenant,
          id,
          version,
          key,
          hash(key + String(version)),
        ]);
      const send = (tenant: string, principal: string, recipient: string, action = 'send') =>
        as('tenant', tenant, principal, 'SELECT core.require_message_capability($1,$2) AS r', [
          recipient,
          action,
        ]);
      const list = (tenant: string) =>
        as('platform', null, OPERATOR, 'SELECT core.list_capability_grants($1,10,NULL) AS r', [
          tenant,
        ]) as Promise<{ items: Array<Record<string, unknown>> }>;

      await expect(send(tenantA, member, 'box')).rejects.toThrow(/permission_denied/);
      const created = (await grant(tenantA, member, { recipientId: 'box' }, 'g1')) as Record<
        string,
        unknown
      >;
      expect(created).toMatchObject({
        tenantId: tenantA,
        principalId: member,
        capability: 'messages.send',
        scope: { recipientId: 'box' },
        version: 1,
        revokedAt: null,
      });
      expect(await grant(tenantA, member, { recipientId: 'box' }, 'g1')).toEqual(created);
      // Tenant isolation: neither a non-member nor a member of another tenant is a target.
      await expect(grant(tenantA, outsider, { recipientId: 'box' }, 'g2')).rejects.toThrow(
        /permission_denied/,
      );
      await expect(grant(tenantB, member, { recipientId: 'box' }, 'g3')).rejects.toThrow(
        /permission_denied/,
      );
      // A tenant identity cannot administer grants, not even for itself.
      await expect(
        grant(tenantA, member, { recipientId: 'own' }, 'g4', member, 'tenant'),
      ).rejects.toThrow(/permission_denied/);
      await expect(
        as('tenant', tenantA, member, 'SELECT core.list_capability_grants($1,10,NULL) AS r', [
          tenantA,
        ]),
      ).rejects.toThrow(/permission_denied/);
      expect((await list(tenantA)).items.map((g) => g['grantId'])).toEqual([created['grantId']]);
      expect((await list(tenantB)).items).toEqual([]);

      await send(tenantA, member, 'box');
      await expect(send(tenantA, member, 'box', 'read')).rejects.toThrow(/permission_denied/);
      await expect(send(tenantA, member, 'other')).rejects.toThrow(/permission_denied/);
      await expect(send(tenantB, outsider, 'box')).rejects.toThrow(/permission_denied/);

      await expect(revoke(tenantB, created['grantId'], 1, 'r0')).rejects.toThrow(/not_found/);
      await expect(revoke(tenantA, created['grantId'], 2, 'r1')).rejects.toThrow(
        /version_conflict/,
      );
      expect(await revoke(tenantA, created['grantId'], 1, 'r2')).toMatchObject({
        version: 2,
        revokedAt: expect.any(String),
      });
      await expect(send(tenantA, member, 'box')).rejects.toThrow(/permission_denied/);
      await expect(revoke(tenantA, created['grantId'], 2, 'r3')).rejects.toThrow(
        /version_conflict/,
      );

      // A fresh grant restores authority until the membership itself ends.
      await grant(tenantA, member, { recipientId: 'box' }, 'g5');
      await send(tenantA, member, 'box');
      await admin.query(
        'UPDATE core.memberships SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND principal_id=$2',
        [tenantA, member],
      );
      await expect(send(tenantA, member, 'box')).rejects.toThrow(/permission_denied/);

      const events = await admin.query(
        "SELECT event_type, actor_principal_id FROM core.events WHERE tenant_id=$1 AND event_type LIKE 'capability.%' ORDER BY seq",
        [tenantA],
      );
      expect(events.rows).toEqual(
        ['capability.granted', 'capability.revoked', 'capability.granted'].map((event_type) => ({
          event_type,
          actor_principal_id: OPERATOR,
        })),
      );
      expect(
        (
          await admin.query(
            "SELECT count(*)::int AS n FROM core.events WHERE tenant_id=$1 AND event_type LIKE 'capability.%'",
            [tenantB],
          )
        ).rows[0].n,
      ).toBe(0);
    } finally {
      await api.end();
      await admin.end();
    }
  });

  it('keeps the runtime roles from writing authority tables directly', async () => {
    const admin = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
    const api = new pg.Client(roleConfig('agentdb_api'));
    await admin.connect();
    await api.connect();
    try {
      const [tenant, member, forged] = [randomUUID(), randomUUID(), randomUUID()];
      await admin.query(
        "INSERT INTO core.tenants(tenant_id,slug,display_name) VALUES($1,'direct-dml','D')",
        [tenant],
      );
      await admin.query(
        "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'user','Member')",
        [member],
      );
      await admin.query(
        "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'member')",
        [tenant, member],
      );
      const revoked = (
        await admin.query(
          `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope,revoked_at)
           VALUES($1,$2,'messages.read','{"recipientId":"ceo"}',clock_timestamp())
           RETURNING grant_id`,
          [tenant, member],
        )
      ).rows[0].grant_id as string;
      // One API transaction in the given request context; returns the SQLSTATE or 'ok'.
      const attempt = async (scope: string, sql: string, params: unknown[] = []) => {
        await api.query('BEGIN');
        try {
          await api.query(
            'SELECT core.begin_request($1,$2,$3,gen_random_uuid(),gen_random_uuid())',
            [scope, scope === 'tenant' ? tenant : null, scope === 'tenant' ? member : OPERATOR],
          );
          await api.query(sql, params);
          return 'ok';
        } catch (error) {
          const e = error as { code?: string; message?: string };
          return e.code === 'P0001' ? String(e.message) : String(e.code);
        } finally {
          await api.query('ROLLBACK');
        }
      };
      expect(
        await attempt(
          'platform',
          "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'platform_admin','x')",
          [forged],
        ),
      ).toBe('42501');
      expect(
        await attempt(
          'platform',
          `INSERT INTO core.principal_identities(principal_id,issuer,subject,key_id,key_algorithm)
           VALUES($1,'https://attacker.example','me','k1','ML-DSA-65')`,
          [member],
        ),
      ).toBe('42501');
      expect(
        await attempt(
          'platform',
          'UPDATE core.tenants SET lifecycle=lifecycle WHERE tenant_id=$1',
          [tenant],
        ),
      ).toBe('42501');
      expect(
        await attempt(
          'tenant',
          "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'tenant_admin')",
          [tenant, member],
        ),
      ).toBe('42501');
      expect(
        await attempt(
          'tenant',
          `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
           VALUES($1,$2,'messages.read','{"recipientId":"ceo"}')`,
          [tenant, member],
        ),
      ).toBe('42501');
      expect(
        await attempt(
          'tenant',
          'UPDATE core.capability_grants SET revoked_at=NULL WHERE grant_id=$1',
          [revoked],
        ),
      ).toBe('42501');
      // A module-scoped grant is no exception: even the platform administrator writes
      // grants only through core.cmd_grant_capability.
      for (const scope of ['tenant', 'platform'])
        expect(
          await attempt(
            scope,
            `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
             VALUES($1,$2,'invoice.read','{"moduleKey":"acme.invoice"}')`,
            [tenant, member],
          ),
        ).toBe('42501');
      // The un-revoke and the forged grant left the recipient authority closed.
      await api.query('BEGIN');
      try {
        await api.query('SELECT core.begin_request($1,$2,$3,gen_random_uuid(),gen_random_uuid())', [
          'tenant',
          tenant,
          member,
        ]);
        await expect(
          api.query("SELECT core.require_message_capability('ceo','read')"),
        ).rejects.toThrow(/permission_denied/);
      } finally {
        await api.query('ROLLBACK');
      }
    } finally {
      await api.end();
      await admin.end();
    }
  });
  it('gives both runtime roles SELECT only on every identity and grant table', async () => {
    const admin = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
    await admin.connect();
    try {
      const tables = [
        'tenants',
        'workspaces',
        'principals',
        'principal_identities',
        'agent_groups',
        'agent_group_members',
        'memberships',
        'operator_bootstrap',
        'capability_grants',
      ];
      const rows = await admin.query(
        `SELECT r.role, t.name,
                has_table_privilege(r.role, 'core.'||t.name, 'SELECT') AS can_select,
                has_table_privilege(r.role, 'core.'||t.name, 'INSERT') AS can_insert,
                has_table_privilege(r.role, 'core.'||t.name, 'UPDATE') AS can_update,
                has_table_privilege(r.role, 'core.'||t.name, 'DELETE') AS can_delete,
                has_any_column_privilege(r.role, 'core.'||t.name, 'UPDATE') AS can_update_column,
                has_table_privilege(r.role, 'core.'||t.name, 'TRUNCATE') AS can_truncate
           FROM unnest(ARRAY['agentdb_api','agentdb_coordinator']) r(role)
          CROSS JOIN unnest($1::text[]) t(name) ORDER BY 1, 2`,
        [tables],
      );
      expect(rows.rows).toHaveLength(tables.length * 2);
      for (const row of rows.rows)
        expect(row).toEqual({
          role: row.role,
          name: row.name,
          can_select: true,
          can_insert: false,
          can_update: false,
          can_delete: false,
          can_update_column: false,
          can_truncate: false,
        });

      // And in practice: each runtime role, in platform scope as the operator, is refused
      // INSERT, UPDATE and DELETE on principals, memberships and grants (42501).
      const [tenant, member] = [randomUUID(), randomUUID()];
      await admin.query(
        "INSERT INTO core.tenants(tenant_id,slug,display_name) VALUES($1,'priv-case','P')",
        [tenant],
      );
      await admin.query(
        "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'user','M')",
        [member],
      );
      await admin.query(
        "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'member')",
        [tenant, member],
      );
      await admin.query(
        `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
         VALUES($1,$2,'messages.read','{"recipientId":"x"}')`,
        [tenant, member],
      );
      const statements: Array<[string, unknown[]]> = [
        ["INSERT INTO core.principals(kind,display_name) VALUES('user','x')", []],
        ["UPDATE core.principals SET status='revoked' WHERE principal_id=$1", [member]],
        ['DELETE FROM core.principals WHERE principal_id=$1', [member]],
        [
          "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'tenant_admin')",
          [tenant, member],
        ],
        ["UPDATE core.memberships SET role_name='tenant_admin' WHERE tenant_id=$1", [tenant]],
        ['DELETE FROM core.memberships WHERE tenant_id=$1', [tenant]],
        [
          `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
           VALUES($1,$2,'messages.send','{"recipientId":"x"}')`,
          [tenant, member],
        ],
        ['UPDATE core.capability_grants SET updated_at=now() WHERE tenant_id=$1', [tenant]],
        ['DELETE FROM core.capability_grants WHERE tenant_id=$1', [tenant]],
      ];
      for (const role of ['agentdb_api', 'agentdb_coordinator']) {
        const client = new pg.Client(roleConfig(role));
        await client.connect();
        try {
          for (const [sql, params] of statements) {
            await client.query('BEGIN');
            try {
              await client.query(
                "SELECT core.begin_request('platform',NULL,$1,gen_random_uuid(),gen_random_uuid())",
                [OPERATOR],
              );
              const outcome = await client.query(sql, params).then(
                () => 'ok',
                (error: { code?: string }) => String(error.code),
              );
              expect({ role, sql, outcome }).toEqual({ role, sql, outcome: '42501' });
            } finally {
              await client.query('ROLLBACK');
            }
          }
        } finally {
          await client.end();
        }
      }
      const intact = await admin.query(
        `SELECT (SELECT status FROM core.principals WHERE principal_id=$2) AS status,
                (SELECT count(*)::int FROM core.memberships WHERE tenant_id=$1) AS memberships,
                (SELECT count(*)::int FROM core.capability_grants WHERE tenant_id=$1) AS grants`,
        [tenant, member],
      );
      expect(intact.rows[0]).toEqual({ status: 'active', memberships: 1, grants: 1 });
    } finally {
      await admin.end();
    }
  });

  it('deletes a suspended tenant for the platform administrator and tombstones its events', async () => {
    const admin = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
    const api = new pg.Client(roleConfig('agentdb_api'));
    await admin.connect();
    await api.connect();
    try {
      const [doomed, kept, member] = [randomUUID(), randomUUID(), randomUUID()];
      await admin.query(
        `INSERT INTO core.tenants(tenant_id,slug,display_name,lifecycle)
         VALUES($1,'doomed','D','active'),($2,'kept','K','active')`,
        [doomed, kept],
      );
      await admin.query(
        "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'user','M')",
        [member],
      );
      for (const tenant of [doomed, kept]) {
        await admin.query(
          `INSERT INTO core.workspaces(tenant_id,slug,display_name,is_default) VALUES($1,'default','W',true)`,
          [tenant],
        );
        await admin.query(
          "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'member')",
          [tenant, member],
        );
        await admin.query(
          `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
           VALUES($1,$2,'messages.read','{"recipientId":"x"}')`,
          [tenant, member],
        );
        await admin.query(
          `INSERT INTO core.events(tenant_id,event_type,payload,payload_sha256,request_id)
           VALUES($1,'case.note','{"secret":"personal data"}',sha256('{"secret":"personal data"}'),'r1')`,
          [tenant],
        );
      }
      const before = await admin.query(
        'SELECT seq, payload_sha256 FROM core.events WHERE tenant_id=$1 ORDER BY seq',
        [doomed],
      );
      const run = async (scope: string, principal: string, tenant: string | null) => {
        await api.query('BEGIN');
        try {
          await api.query(
            'SELECT core.begin_request($1,$2,$3,gen_random_uuid(),gen_random_uuid())',
            [scope, tenant, principal],
          );
          const row = await api.query('SELECT core.cmd_delete_tenant($1) AS r', [doomed]);
          await api.query('COMMIT');
          return row.rows[0].r as Record<string, unknown>;
        } catch (error) {
          await api.query('ROLLBACK');
          throw error;
        }
      };
      // A tenant member is refused; an active tenant is refused even for the operator.
      await expect(run('tenant', member, doomed)).rejects.toThrow(/permission_denied/);
      await expect(run('platform', OPERATOR, null)).rejects.toThrow(/invalid_transition/);
      await admin.query("UPDATE core.tenants SET lifecycle='suspended' WHERE tenant_id=$1", [
        doomed,
      ]);
      const result = await run('platform', OPERATOR, null);
      expect(result).toMatchObject({
        tenantId: doomed,
        lifecycle: 'deleted',
        tombstonedEvents: 1,
      });
      expect(Number(result['deletedRows'])).toBeGreaterThanOrEqual(3);
      // Deleting again finds no suspended tenant.
      await expect(run('platform', OPERATOR, null)).rejects.toThrow(/invalid_transition/);

      const counts = async (tenant: string) =>
        (
          await admin.query(
            `SELECT (SELECT lifecycle FROM core.tenants WHERE tenant_id=$1) AS lifecycle,
                    (SELECT count(*)::int FROM core.workspaces WHERE tenant_id=$1) AS workspaces,
                    (SELECT count(*)::int FROM core.memberships WHERE tenant_id=$1) AS memberships,
                    (SELECT count(*)::int FROM core.capability_grants WHERE tenant_id=$1) AS grants`,
            [tenant],
          )
        ).rows[0];
      expect(await counts(doomed)).toEqual({
        lifecycle: 'deleted',
        workspaces: 0,
        memberships: 0,
        grants: 0,
      });
      expect(await counts(kept)).toEqual({
        lifecycle: 'active',
        workspaces: 1,
        memberships: 1,
        grants: 1,
      });
      // The event keeps its place and digest but loses its payload; the deletion is audited.
      const after = await admin.query(
        `SELECT seq, payload_sha256, payload, request_id, event_type, actor_principal_id
           FROM core.events WHERE tenant_id=$1 ORDER BY seq`,
        [doomed],
      );
      expect(after.rows[0]).toEqual({
        seq: before.rows[0].seq,
        payload_sha256: before.rows[0].payload_sha256,
        payload: {},
        request_id: null,
        event_type: 'case.note',
        actor_principal_id: null,
      });
      expect(after.rows.at(-1)).toMatchObject({
        event_type: 'tenant.deleted',
        payload: {},
        actor_principal_id: OPERATOR,
      });
      const other = await admin.query('SELECT payload FROM core.events WHERE tenant_id=$1', [kept]);
      expect(other.rows).toEqual([{ payload: { secret: 'personal data' } }]);
      // The immutability guard on events is back in force after the command.
      await expect(
        admin.query("UPDATE core.events SET payload='{}' WHERE tenant_id=$1", [kept]),
      ).rejects.toThrow();
      // The slug of a deleted tenant is free again.
      await admin.query(
        "INSERT INTO core.tenants(tenant_id,slug,display_name) VALUES(gen_random_uuid(),'doomed','D2')",
      );
    } finally {
      await api.end();
      await admin.end();
    }
  });

  it('deletes immutable rows and sealed events of a tenant without switching guards off', async () => {
    const admin = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
    const api = new pg.Client(roleConfig('agentdb_api'));
    await admin.connect();
    await api.connect();
    try {
      const [doomed, kept] = [randomUUID(), randomUUID()];
      await admin.query(
        `INSERT INTO core.tenants(tenant_id,slug,display_name,lifecycle)
         VALUES($1,'sealed-doomed','D','suspended'),($2,'sealed-kept','K','active')`,
        [doomed, kept],
      );
      for (const tenant of [doomed, kept])
        await admin.query(
          `INSERT INTO core.events(tenant_id,event_type,payload,payload_sha256,request_id)
           VALUES($1,'case.note','{"secret":"personal data"}',sha256('{"secret":"personal data"}'),'r1')`,
          [tenant],
        );
      // Seal the doomed tenant's event into a Merkle batch.
      const ev = await admin.query(
        'SELECT seq, payload_sha256 FROM core.events WHERE tenant_id=$1',
        [doomed],
      );
      const batch = await admin.query(
        `INSERT INTO core.event_merkle_batches(tenant_id,first_seq,last_seq,event_count,merkle_root)
         VALUES($1,$2,$2,1,sha256('root')) RETURNING batch_id`,
        [doomed, ev.rows[0].seq],
      );
      const batchId = batch.rows[0].batch_id;
      await admin.query('UPDATE core.events SET merkle_batch_id=$1 WHERE tenant_id=$2', [
        batchId,
        doomed,
      ]);
      // An immutable checkpoint row (its parents are not needed for this deletion case).
      await admin.query('BEGIN');
      await admin.query('SET LOCAL session_replication_role = replica');
      for (const tenant of [doomed, kept])
        await admin.query(
          `INSERT INTO core.checkpoints(tenant_id,run_id,work_item_id,attempt_id,generation,state,state_sha256)
           VALUES($1,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),1,'{}',sha256('{}'))`,
          [tenant],
        );
      await admin.query('COMMIT');

      await api.query('BEGIN');
      let locks: Array<{ relation: string; mode: string }> = [];
      let result: Record<string, unknown> = {};
      try {
        await api.query('SELECT core.begin_request($1,$2,$3,gen_random_uuid(),gen_random_uuid())', [
          'platform',
          null,
          OPERATOR,
        ]);
        result = (await api.query('SELECT core.cmd_delete_tenant($1) AS r', [doomed])).rows[0].r;
        // No table was altered: no table-level SHARE ROW EXCLUSIVE or stronger lock is held.
        locks = (
          await api.query(
            `SELECT l.relation::regclass::text AS relation, l.mode FROM pg_catalog.pg_locks l
              WHERE l.pid = pg_backend_pid() AND l.locktype = 'relation'
                AND l.mode IN ('ShareRowExclusiveLock', 'ExclusiveLock', 'AccessExclusiveLock')`,
          )
        ).rows;
        // The allowance ends with the command.
        expect(
          (await api.query('SELECT core.tenant_purge_allows($1) AS a', [doomed])).rows[0].a,
        ).toBe(false);
        await api.query('COMMIT');
      } catch (error) {
        await api.query('ROLLBACK');
        throw error;
      }
      expect(locks).toEqual([]);
      expect(result).toMatchObject({ tenantId: doomed, lifecycle: 'deleted', tombstonedEvents: 1 });

      // The sealed event keeps its digest and batch link; the batch stays; the checkpoint is gone.
      const after = await admin.query(
        `SELECT payload, payload_sha256, merkle_batch_id, request_id FROM core.events
          WHERE tenant_id=$1 AND seq=$2`,
        [doomed, ev.rows[0].seq],
      );
      expect(after.rows).toEqual([
        {
          payload: {},
          payload_sha256: ev.rows[0].payload_sha256,
          merkle_batch_id: batchId,
          request_id: null,
        },
      ]);
      const left = await admin.query(
        `SELECT (SELECT count(*)::int FROM core.event_merkle_batches WHERE batch_id=$3) AS batches,
                (SELECT count(*)::int FROM core.checkpoints WHERE tenant_id=$1) AS doomed_cp,
                (SELECT count(*)::int FROM core.checkpoints WHERE tenant_id=$2) AS kept_cp`,
        [doomed, kept, batchId],
      );
      expect(left.rows[0]).toEqual({ batches: 1, doomed_cp: 0, kept_cp: 1 });

      // Guards stay in force for every other tenant, and a caller cannot claim the allowance.
      await expect(
        admin.query('DELETE FROM core.checkpoints WHERE tenant_id=$1', [kept]),
      ).rejects.toThrow(/immutable_record/);
      await api.query('BEGIN');
      try {
        await api.query("SELECT set_config('agentdb.tenant_purge', $1, true)", [kept]);
        expect(
          (await api.query('SELECT core.tenant_purge_allows($1) AS a', [kept])).rows[0].a,
        ).toBe(false);
      } finally {
        await api.query('ROLLBACK');
      }
    } finally {
      await api.end();
      await admin.end();
    }
  });

  it('deletes a tenant in bounded steps and revokes principals whose only tenant it was', async () => {
    const admin = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
    const api = new pg.Client(roleConfig('agentdb_api'));
    await admin.connect();
    await api.connect();
    try {
      const [doomed, kept, lone, shared] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
      await admin.query(
        `INSERT INTO core.tenants(tenant_id,slug,display_name,lifecycle)
         VALUES($1,'batch-doomed','D','active'),($2,'batch-kept','K','active')`,
        [doomed, kept],
      );
      await admin.query(
        "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'user','L'),($2,'user','S')",
        [lone, shared],
      );
      for (const [principal, n] of [
        [lone, 'lone'],
        [shared, 'shared'],
      ] as const)
        await admin.query(
          `INSERT INTO core.principal_identities(principal_id,issuer,subject,key_id,key_algorithm)
           VALUES($1,'https://idp.example.test',$2,$3,'ML-DSA-65')`,
          [principal, `${n}-${doomed}`, `kid-${n}-${doomed}`],
        );
      for (const tenant of [doomed, kept])
        await admin.query(
          `INSERT INTO core.workspaces(tenant_id,slug,display_name,is_default) VALUES($1,'default','W',true)`,
          [tenant],
        );
      for (const [tenant, principal] of [
        [doomed, lone],
        [doomed, shared],
        [kept, shared],
      ] as const)
        await admin.query(
          "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'member')",
          [tenant, principal],
        );
      await admin.query(
        `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
         VALUES($1,$2,'messages.read','{"recipientId":"x"}')`,
        [doomed, lone],
      );
      for (let i = 0; i < 2; i += 1)
        await admin.query(
          `INSERT INTO core.events(tenant_id,event_type,payload,payload_sha256,request_id)
           VALUES($1,'case.note','{"secret":"personal data"}',sha256('{"secret":"personal data"}'),'r1')`,
          [doomed],
        );
      await admin.query("UPDATE core.tenants SET lifecycle='suspended' WHERE tenant_id=$1", [
        doomed,
      ]);

      const step = async () => {
        await api.query('BEGIN');
        try {
          await api.query(
            "SELECT core.begin_request('platform',NULL,$1,gen_random_uuid(),gen_random_uuid())",
            [OPERATOR],
          );
          const row = await api.query('SELECT core.cmd_delete_tenant($1, 1) AS r', [doomed]);
          await api.query('COMMIT');
          return row.rows[0].r as Record<string, unknown>;
        } catch (error) {
          await api.query('ROLLBACK');
          throw error;
        }
      };
      const results: Array<Record<string, unknown>> = [];
      while (results.length < 50 && results.at(-1)?.['lifecycle'] !== 'deleted') {
        results.push(await step());
        if (results.at(-1)?.['lifecycle'] === 'deleting') {
          // Between steps the tenant stays 'deleting' and opens no request context.
          const between = await admin.query(
            'SELECT lifecycle FROM core.tenants WHERE tenant_id=$1',
            [doomed],
          );
          expect(between.rows[0].lifecycle).toBe('deleting');
          await api.query('BEGIN');
          await expect(
            api.query(
              "SELECT core.begin_request('tenant',$1,$2,gen_random_uuid(),gen_random_uuid())",
              [doomed, shared],
            ),
          ).rejects.toThrow();
          await api.query('ROLLBACK');
        }
      }
      // Each step stays within its budget of one row; the work spans several steps.
      expect(results.length).toBeGreaterThanOrEqual(7);
      expect(results[0]).toMatchObject({
        lifecycle: 'deleting',
        complete: false,
        revokedPrincipals: 1,
      });
      for (const r of results.slice(0, -1)) {
        expect(r).toMatchObject({ lifecycle: 'deleting', complete: false });
        expect(Number(r['deletedRows']) + Number(r['tombstonedEvents'])).toBe(1);
      }
      expect(results.at(-1)).toMatchObject({
        tenantId: doomed,
        lifecycle: 'deleted',
        complete: true,
        objectPrefix: `t/${doomed}/`,
      });
      const sum = (key: string) => results.reduce((n, r) => n + Number(r[key]), 0);
      expect(sum('deletedRows')).toBeGreaterThanOrEqual(4);
      expect(sum('tombstonedEvents')).toBe(2);
      // A finished deletion cannot be repeated.
      await expect(step()).rejects.toThrow(/invalid_transition/);

      const left = await admin.query(
        `SELECT (SELECT count(*)::int FROM core.workspaces WHERE tenant_id=$1) AS workspaces,
                (SELECT count(*)::int FROM core.memberships WHERE tenant_id=$1) AS memberships,
                (SELECT count(*)::int FROM core.capability_grants WHERE tenant_id=$1) AS grants,
                (SELECT count(*)::int FROM core.events WHERE tenant_id=$1 AND payload <> '{}') AS payloads,
                (SELECT count(*)::int FROM core.memberships WHERE tenant_id=$2) AS kept_memberships`,
        [doomed, kept],
      );
      expect(left.rows[0]).toEqual({
        workspaces: 0,
        memberships: 0,
        grants: 0,
        payloads: 0,
        kept_memberships: 1,
      });
      // The principal whose only tenant was deleted is revoked and loses its identities;
      // the principal that is still a member of another tenant keeps both.
      const people = await admin.query(
        `SELECT x.principal_id, x.status, x.display_name,
                (SELECT count(*)::int FROM core.principal_identities i
                  WHERE i.principal_id = x.principal_id) AS identities
           FROM core.principals x WHERE x.principal_id = ANY($1::uuid[]) ORDER BY x.display_name`,
        [[lone, shared]],
      );
      expect(people.rows).toEqual(
        expect.arrayContaining([
          {
            principal_id: lone,
            status: 'revoked',
            display_name: 'deleted principal',
            identities: 0,
          },
          { principal_id: shared, status: 'active', display_name: 'S', identities: 1 },
        ]),
      );
    } finally {
      await api.end();
      await admin.end();
    }
  });

  it('counts every tenant link of a principal when it revokes principals of a deleted tenant (#545 M3-2)', async () => {
    const admin = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
    const api = new pg.Client(roleConfig('agentdb_api'));
    await admin.connect();
    await api.connect();
    try {
      const [doomed, kept] = [randomUUID(), randomUUID()];
      // twoTenants: an agent installed in both tenants, granted capabilities in the doomed one
      // only (module apply grants them to installation principals). doomedOnly: an agent
      // installed in the doomed tenant only. provisioner: a member of the doomed tenant whose
      // only link to the kept tenant is a provisioner grant.
      const [twoTenants, doomedOnly, provisioner] = [randomUUID(), randomUUID(), randomUUID()];
      await admin.query(
        `INSERT INTO core.tenants(tenant_id,slug,display_name,lifecycle)
         VALUES($1,'links-doomed','D','active'),($2,'links-kept','K','active')`,
        [doomed, kept],
      );
      await admin.query(
        `INSERT INTO core.principals(principal_id,kind,display_name)
         VALUES($1,'agent','A2'),($2,'agent','A1'),($3,'user','P')`,
        [twoTenants, doomedOnly, provisioner],
      );
      for (const principal of [twoTenants, doomedOnly, provisioner])
        await admin.query(
          `INSERT INTO core.principal_identities(principal_id,issuer,subject,key_id,key_algorithm)
           VALUES($1,'https://idp.example.test',$2,$3,'ML-DSA-65')`,
          [principal, `links-${principal}`, `kid-links-${principal}`],
        );
      // The installations' definitions and versions are not needed for this deletion case.
      await admin.query('BEGIN');
      await admin.query('SET LOCAL session_replication_role = replica');
      for (const [tenant, principal] of [
        [doomed, twoTenants],
        [kept, twoTenants],
        [doomed, doomedOnly],
      ] as const)
        await admin.query(
          `INSERT INTO core.agent_installations(tenant_id,definition_id,version_id,principal_id)
           VALUES($1,gen_random_uuid(),gen_random_uuid(),$2)`,
          [tenant, principal],
        );
      await admin.query('COMMIT');
      await admin.query(
        `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
         VALUES($1,$2,'messages.read','{"recipientId":"x"}')`,
        [doomed, twoTenants],
      );
      await admin.query(
        "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'member')",
        [doomed, provisioner],
      );
      await admin.query(
        `INSERT INTO core.tenant_provisioner_grants(tenant_id,principal_id,module_key_pattern)
         VALUES($1,$2,'*')`,
        [kept, provisioner],
      );
      await admin.query("UPDATE core.tenants SET lifecycle='suspended' WHERE tenant_id=$1", [
        doomed,
      ]);
      await api.query('BEGIN');
      let result: Record<string, unknown>;
      try {
        await api.query(
          "SELECT core.begin_request('platform',NULL,$1,gen_random_uuid(),gen_random_uuid())",
          [OPERATOR],
        );
        result = (await api.query('SELECT core.cmd_delete_tenant($1) AS r', [doomed])).rows[0].r;
        await api.query('COMMIT');
      } catch (error) {
        await api.query('ROLLBACK');
        throw error;
      }
      expect(result).toMatchObject({ lifecycle: 'deleted', complete: true, revokedPrincipals: 1 });
      const people = await admin.query(
        `SELECT x.principal_id, x.status,
                (SELECT count(*)::int FROM core.principal_identities i
                  WHERE i.principal_id = x.principal_id) AS identities
           FROM core.principals x WHERE x.principal_id = ANY($1::uuid[])`,
        [[twoTenants, doomedOnly, provisioner]],
      );
      expect(people.rows).toEqual(
        expect.arrayContaining([
          // Linked to the deleted tenant only by its installation: revoked, its access ends.
          { principal_id: doomedOnly, status: 'revoked', identities: 0 },
          // Still installed in, or still granted by, the live tenant: kept.
          { principal_id: twoTenants, status: 'active', identities: 1 },
          { principal_id: provisioner, status: 'active', identities: 1 },
        ]),
      );
      const keptLinks = await admin.query(
        `SELECT (SELECT count(*)::int FROM core.agent_installations WHERE tenant_id=$1) AS installations,
                (SELECT count(*)::int FROM core.tenant_provisioner_grants WHERE tenant_id=$1) AS grants`,
        [kept],
      );
      expect(keptLinks.rows[0]).toEqual({ installations: 1, grants: 1 });
    } finally {
      await api.end();
      await admin.end();
    }
  });
});
