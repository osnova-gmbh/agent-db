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
      ).toBe('permission_denied');
      expect(
        await attempt(
          'tenant',
          'UPDATE core.capability_grants SET revoked_at=NULL WHERE grant_id=$1',
          [revoked],
        ),
      ).toBe('42501');
      // Module installation still provisions module-scoped grants directly.
      expect(
        await attempt(
          'tenant',
          `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
           VALUES($1,$2,'invoice.read','{"moduleKey":"acme.invoice"}')`,
          [tenant, member],
        ),
      ).toBe('ok');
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

  it('attributes direct event writes to the caller and keeps reserved event types to owner commands', async () => {
    const admin = new pg.Client(roleConfig(SUPERUSER.user, SUPERUSER.password));
    const api = new pg.Client(roleConfig('agentdb_api'));
    await admin.connect();
    await api.connect();
    try {
      const [tenant, member, other] = [randomUUID(), randomUUID(), randomUUID()];
      await admin.query(
        "INSERT INTO core.tenants(tenant_id,slug,display_name) VALUES($1,'event-writes','E')",
        [tenant],
      );
      await admin.query(
        "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'user','M'),($2,'user','O')",
        [member, other],
      );
      await admin.query(
        "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'member')",
        [tenant, member],
      );
      const write = async (eventType: string, actor: string | null) => {
        await api.query('BEGIN');
        try {
          await api.query(
            'SELECT core.begin_request($1,$2,$3,gen_random_uuid(),gen_random_uuid())',
            ['tenant', tenant, member],
          );
          await api.query(
            `INSERT INTO core.events(tenant_id,event_type,actor_principal_id,payload,payload_sha256)
             VALUES($1,$2,$3,'{}'::jsonb,sha256('{}'))`,
            [tenant, eventType, actor],
          );
          return 'ok';
        } catch (error) {
          return (error as Error).message;
        } finally {
          await api.query('ROLLBACK');
        }
      };
      expect(await write('capability.granted', member)).toBe('permission_denied');
      expect(await write('tenant.deleted', null)).toBe('permission_denied');
      expect(await write('signal.observed', other)).toBe('permission_denied');
      expect(await write('signal.observed', member)).toBe('ok');
      expect(await write('signal.observed', null)).toBe('ok');
    } finally {
      await api.end();
      await admin.end();
    }
  });
});
