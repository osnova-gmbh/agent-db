import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { provisionRoleStatements, runCoreMigrations } from '../../packages/db-core/src/index.ts';
import { createPrincipalMembershipDirectory } from '../../packages/database/src/index.ts';
import { bootstrapLocalTestAdmin } from '../../packages/database/src/commands/local-test-admin.ts';
import { moduleSession, transaction } from '../../packages/deployment/src/modules/session.ts';

/**
 * The timestamped baseline defines none of the legacy directory functions
 * (core.lookup_identity, core.list_active_memberships, core.resolve_request_principal).
 * The directory probes them once per instance, sees 42883 (undefined_function) and switches
 * to the v2 tables. This proves, on a migrated PostgreSQL 17 database and with the real
 * directory, that every method answers correctly on the probe call and afterwards, and that
 * the probe leaves the connection usable (no 25P02).
 */
const exec = promisify(execFile);
const root = fileURLToPath(new URL('../..', import.meta.url));
const image = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'postgres:17';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const password = 'principal-directory-fallback-only';
const containerName = `agentdb-principal-directory-${randomUUID().slice(0, 8)}`;
const ISSUER = 'https://idp.fallback.example';
const SUBJECT = 'fallback-user';
const hash = (label: string): Buffer => createHash('sha256').update(label).digest();

let config: pg.ClientConfig;
let admin: pg.Pool;
let apiPool: pg.Pool;
let adminPrincipal: string;
const principalId = randomUUID();
const activeTenant = randomUUID();
const revokedTenant = randomUUID();

async function asPlatformAdmin(work: (client: pg.Client) => Promise<void>): Promise<void> {
  const migrator = { ...config, user: 'agentdb_migrator' };
  await moduleSession(migrator, (client) =>
    transaction(client, adminPrincipal, () => work(client)),
  );
}

async function createTenant(client: pg.Client, tenantId: string, slug: string): Promise<string> {
  const workspaceId = randomUUID();
  await client.query('SELECT core.cmd_create_tenant($1,$2,$3,$4,$5,$6)', [
    tenantId,
    workspaceId,
    slug,
    slug,
    `tenant-${slug}`,
    hash(slug),
  ]);
  return workspaceId;
}

async function createMembership(
  client: pg.Client,
  tenantId: string,
  workspaceId: string,
  key: string,
): Promise<string> {
  const membershipId = randomUUID();
  await client.query('SELECT core.cmd_create_membership($1,$2,$3,$4,$5,$6,$7)', [
    tenantId,
    membershipId,
    principalId,
    workspaceId,
    'member',
    key,
    hash(key),
  ]);
  return membershipId;
}

/** A new directory per call sequence so its first call goes through the failing probe. */
function freshDirectory(pool: pg.Pool) {
  return createPrincipalMembershipDirectory(pool, { cacheTtlMs: 0 });
}

describe('principal directory v2 fallback on the migrated baseline', () => {
  beforeAll(async () => {
    await exec(dockerBin, [
      'run',
      '-d',
      '--rm',
      '--name',
      containerName,
      '-p',
      '127.0.0.1::5432',
      '-e',
      `POSTGRES_PASSWORD=${password}`,
      '-e',
      'POSTGRES_DB=agentdb',
      image,
    ]);
    const { stdout } = await exec(dockerBin, ['port', containerName, '5432/tcp']);
    config = {
      host: '127.0.0.1',
      port: Number(stdout.trim().split(':').at(-1)),
      user: 'postgres',
      password,
      database: 'agentdb',
    };
    admin = new pg.Pool(config);
    for (let attempt = 0; ; attempt++) {
      try {
        await admin.query('SELECT 1');
        break;
      } catch (error) {
        if (attempt === 200) throw error;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    expect((await admin.query('SHOW server_version')).rows[0].server_version).toMatch(/^17\./);
    for (const sql of provisionRoleStatements({ AGENTDB_ROLE_CANARY: password }))
      await admin.query(sql);
    await admin.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
    await runCoreMigrations(root, { ...config, user: 'agentdb_migrator' }, { mode: 'up' });
    await bootstrapLocalTestAdmin(admin);
    adminPrincipal = (
      await admin.query(
        `SELECT principal_id FROM core.principal_identities
          WHERE issuer='agentdb.local' AND subject='platform-admin'`,
      )
    ).rows[0].principal_id;

    // Real commands: tenants, the principal with its identity, and memberships.
    await asPlatformAdmin(async (client) => {
      const activeWorkspace = await createTenant(client, activeTenant, 'fallback-active');
      const revokedWorkspace = await createTenant(client, revokedTenant, 'fallback-revoked');
      await client.query('SELECT core.cmd_resolve_principal($1,$2,$3,$4,$5,$6,$7,$8)', [
        principalId,
        randomUUID(),
        ISSUER,
        SUBJECT,
        'user',
        'Fallback user',
        'resolve-fallback-user',
        hash('resolve-fallback-user'),
      ]);
      await createMembership(client, activeTenant, activeWorkspace, 'membership-active');
      await createMembership(client, revokedTenant, revokedWorkspace, 'membership-revoked');
    });
    // No command revokes a membership on this baseline, so the revocation is set up directly.
    const revoked = await admin.query(
      'UPDATE core.memberships SET revoked_at = clock_timestamp() WHERE tenant_id = $1',
      [revokedTenant],
    );
    expect(revoked.rowCount).toBe(1);

    // One physical connection so a poisoned (aborted) session could not be hidden by the pool.
    apiPool = new pg.Pool({ ...config, user: 'agentdb_api', max: 1 });
  }, 120_000);

  afterAll(async () => {
    await apiPool?.end();
    await admin?.end();
    await exec(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  });

  it('has none of the legacy functions, so the probe really fails', async () => {
    const legacy = await admin.query(
      `SELECT to_regprocedure('core.lookup_identity(text,text)') AS a,
              to_regprocedure('core.list_active_memberships(uuid)') AS b,
              to_regprocedure('core.resolve_request_principal(text,text)') AS c`,
    );
    expect(legacy.rows[0]).toEqual({ a: null, b: null, c: null });
    await expect(
      apiPool.query('SELECT * FROM core.lookup_identity($1,$2)', ['a', 'b']),
    ).rejects.toMatchObject({ code: '42883' });
    await apiPool.query('SELECT 1');
  });

  it('lookupIdentity answers on the probe call and again after the switch', async () => {
    const directory = freshDirectory(apiPool);
    for (let call = 0; call < 2; call++) {
      expect(await directory.lookupIdentity(ISSUER, SUBJECT), `call ${call}`).toEqual({
        principalId,
        kind: 'user',
        status: 'active',
      });
    }
    expect(await directory.lookupIdentity(ISSUER, 'unknown-subject')).toBeUndefined();
    expect(await directory.lookupIdentity('https://other.example', SUBJECT)).toBeUndefined();
  });

  it('listActiveMemberships lists the active tenant and not the revoked one, twice', async () => {
    const directory = freshDirectory(apiPool);
    for (let call = 0; call < 2; call++) {
      expect(await directory.listActiveMemberships(principalId), `call ${call}`).toEqual([
        { tenantId: activeTenant },
      ]);
    }
    expect(await directory.listActiveMemberships(randomUUID())).toEqual([]);
  });

  it('resolvePrincipal returns identity and memberships twice, and nothing for unknown subjects', async () => {
    const directory = freshDirectory(apiPool);
    for (let call = 0; call < 2; call++) {
      const resolved = await directory.resolvePrincipal(ISSUER, SUBJECT);
      expect(resolved.identity, `call ${call}`).toEqual({
        principalId,
        kind: 'user',
        status: 'active',
      });
      expect(resolved.memberships, `call ${call}`).toEqual([{ tenantId: activeTenant }]);
    }
    expect(await directory.resolvePrincipal(ISSUER, 'unknown-subject')).toEqual({
      memberships: [],
    });
  });

  it('really reads the database on the second call (the cache is bypassed)', async () => {
    const directory = freshDirectory(apiPool);
    expect((await directory.resolvePrincipal(ISSUER, SUBJECT)).memberships).toHaveLength(1);
    await admin.query(
      'UPDATE core.memberships SET revoked_at = clock_timestamp() WHERE tenant_id = $1',
      [activeTenant],
    );
    try {
      expect((await directory.resolvePrincipal(ISSUER, SUBJECT)).memberships).toEqual([]);
      expect(await directory.listActiveMemberships(principalId)).toEqual([]);
    } finally {
      await admin.query('UPDATE core.memberships SET revoked_at = NULL WHERE tenant_id = $1', [
        activeTenant,
      ]);
    }
    expect(await directory.listActiveMemberships(principalId)).toEqual([
      { tenantId: activeTenant },
    ]);
  });

  it('leaves the PostgreSQL connection usable after the probe (no 25P02)', async () => {
    const calls: Array<(directory: ReturnType<typeof freshDirectory>) => Promise<unknown>> = [
      (directory) => directory.lookupIdentity(ISSUER, SUBJECT),
      (directory) => directory.listActiveMemberships(principalId),
      (directory) => directory.resolvePrincipal(ISSUER, SUBJECT),
    ];
    const before = (await apiPool.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    for (const call of calls) {
      await call(freshDirectory(apiPool));
      const client = await apiPool.connect();
      try {
        const state = await client.query(
          `SELECT pg_backend_pid() AS pid, txid_current_if_assigned() AS xid,
                  current_setting('transaction_read_only') AS read_only`,
        );
        // Same physical connection, outside any transaction, and writable again.
        expect(state.rows[0]).toEqual({ pid: before, xid: null, read_only: 'off' });
        await expect(client.query('SELECT 1 AS ok')).resolves.toMatchObject({ rows: [{ ok: 1 }] });
      } finally {
        client.release();
      }
    }
    expect(apiPool.totalCount).toBe(1);
  });
});
