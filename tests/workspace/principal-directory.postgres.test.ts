import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  createPrincipalMembershipDirectory,
  lookupPrincipalMemberships,
} from '../../packages/database/src/principal-directory.ts';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';
import { acquirePilotDatabase, pilotPhase } from './postgres-baseline.context.ts';
import type { PilotDatabase } from './postgres-baseline.helpers.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const port = 55468;

describe('principal membership directory (000065)', () => {
  const project = `agentdb-principal-dir-${randomUUID().slice(0, 8)}`;
  const canary = `CANARY_${project}_do_not_print`;
  const paths = composePaths(repoRoot);
  let apiPool: pg.Pool;
  let ownerPool: pg.Pool;
  let pilot: PilotDatabase | undefined;
  let coldStarted = false;
  let tenantId = '';
  let principalId = '';

  beforeAll(async () => {
    pilot = await acquirePilotDatabase();
    const env = {
      ...process.env,
      AGENTDB_COMPOSE_PROJECT: project,
      POSTGRES_HOST_PORT: String(port),
      AGENTDB_PG_VOLUME: `${project}_pg`,
      AGENTDB_PG_NETWORK: `${project}_net`,
      AGENTDB_ROLE_CANARY: canary,
    };
    if (!pilot) {
      coldStarted = true;
      await composeReset({ paths, env }).catch(() => undefined);
      await pilotPhase('cold-startup', async () => {
        await composeUp({ paths, env });
      });
      await pilotPhase('cold-roles', async () => {
        for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
      });
      await pilotPhase('cold-hardening', async () => {
        for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
      });
      await pilotPhase('cold-migrations', async () => {
        await runCoreMigrations(
          repoRoot,
          {
            host: '127.0.0.1',
            port,
            database: 'agentdb',
            user: 'agentdb_migrator',
            password: canary,
          },
          { mode: 'up' },
        );
      });
    }
    apiPool = new pg.Pool({
      host: '127.0.0.1',
      port: pilot?.port ?? port,
      user: 'agentdb_api',
      password: pilot?.rolePassword ?? canary,
      database: pilot?.database ?? 'agentdb',
      max: 4,
    });
    ownerPool = new pg.Pool({
      host: '127.0.0.1',
      port: pilot?.port ?? port,
      user: 'agentdb_migrator',
      password: pilot?.rolePassword ?? canary,
      database: pilot?.database ?? 'agentdb',
      max: 2,
    });
    const owner = await ownerPool.connect();
    try {
      await owner.query('SET ROLE agentdb_owner');
      await owner.query(`SELECT core.set_test_clock('2026-01-01T00:00:00Z'::timestamptz)`);
      tenantId = randomUUID();
      await owner.query(
        `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle, version)
         VALUES ($1::uuid, $2, 'Principal Dir', 'active', 1)`,
        [tenantId, `pd-${randomUUID().slice(0, 8)}`],
      );
      principalId = randomUUID();
      await owner.query(
        `INSERT INTO core.principals (principal_id, kind, display_name, status)
         VALUES ($1::uuid, 'user', 'Lookup User', 'active')`,
        [principalId],
      );
      await owner.query(
        `INSERT INTO core.principal_identities (identity_id, principal_id, issuer, subject)
         VALUES ($1::uuid, $2::uuid, 'https://idp.example', 'lookup-user')`,
        [randomUUID(), principalId],
      );
      await owner.query(
        `INSERT INTO core.memberships (tenant_id, membership_id, principal_id, role_name, valid_from)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'member', core.now())`,
        [tenantId, randomUUID(), principalId],
      );
      await owner.query('DELETE FROM core.test_clock');
    } finally {
      owner.release();
    }
  }, 240_000);

  afterAll(async () => {
    await apiPool?.end().catch(() => undefined);
    await ownerPool?.end().catch(() => undefined);
    if (pilot) await pilot.close();
    else if (coldStarted)
      await composeReset({
        paths,
        env: {
          ...process.env,
          AGENTDB_COMPOSE_PROJECT: project,
          AGENTDB_PG_VOLUME: `${project}_pg`,
          AGENTDB_PG_NETWORK: `${project}_net`,
        },
      }).catch(() => undefined);
  }, 120_000);

  it('resolves active principal memberships through agentdb_api', async () => {
    const result = await lookupPrincipalMemberships(apiPool, 'https://idp.example', 'lookup-user');
    expect(result.identity?.status).toBe('active');
    expect(result.memberships.length).toBe(1);
    expect(result.memberships[0]?.tenantId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('resolves the principal and its memberships in one call, as the two lookups do', async () => {
    const directory = createPrincipalMembershipDirectory(apiPool);
    const resolved = await directory.resolvePrincipal!('https://idp.example', 'lookup-user');
    const identity = await directory.lookupIdentity('https://idp.example', 'lookup-user');
    expect(resolved.identity).toEqual(identity);
    expect(resolved.memberships).toEqual(
      await directory.listActiveMemberships(identity!.principalId),
    );
    expect(resolved.memberships).toEqual([{ tenantId }]);
    // Issuer and subject are normalized as core.lookup_identity normalizes them.
    expect(await directory.resolvePrincipal!('  HTTPS://IDP.EXAMPLE ', ' lookup-user ')).toEqual(
      resolved,
    );
    expect(await directory.resolvePrincipal!('https://idp.example', 'nobody')).toEqual({
      memberships: [],
    });
  });

  it('sees every revocation on the next call, also under concurrent calls', async () => {
    const directory = createPrincipalMembershipDirectory(apiPool);
    const owner = await ownerPool.connect();
    const subject = `revoke-${randomUUID().slice(0, 8)}`;
    const user = randomUUID();
    const tenants = [randomUUID(), randomUUID(), randomUUID()].sort();
    const identityId = randomUUID();
    const memberships: string[] = [];
    try {
      await owner.query('SET ROLE agentdb_owner');
      await owner.query(`SELECT core.set_test_clock('2026-01-01T00:00:00Z'::timestamptz)`);
      for (const tenant of tenants)
        await owner.query(
          `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle, version)
           VALUES ($1::uuid, $2, 'Revocation', 'active', 1)`,
          [tenant, `rv-${randomUUID().slice(0, 8)}`],
        );
      await owner.query(
        `INSERT INTO core.principals (principal_id, kind, display_name, status)
         VALUES ($1::uuid, 'user', 'Revoked User', 'active')`,
        [user],
      );
      await owner.query(
        `INSERT INTO core.principal_identities (identity_id, principal_id, issuer, subject)
         VALUES ($1::uuid, $2::uuid, 'https://idp.example', $3)`,
        [identityId, user, subject],
      );
      for (const tenant of tenants) {
        const membership = randomUUID();
        memberships.push(membership);
        await owner.query(
          `INSERT INTO core.memberships (tenant_id, membership_id, principal_id, role_name, valid_from)
           VALUES ($1::uuid, $2::uuid, $3::uuid, 'member', core.now())`,
          [tenant, membership, user],
        );
      }
      await owner.query('DELETE FROM core.test_clock');

      const resolveMany = async () => {
        const results = await Promise.all(
          Array.from({ length: 12 }, () =>
            directory.resolvePrincipal!('https://idp.example', subject),
          ),
        );
        for (const result of results) expect(result).toEqual(results[0]);
        return results[0]!;
      };
      const tenantsOf = (result: { memberships: readonly { tenantId: string }[] }) =>
        result.memberships.map((m) => m.tenantId);

      expect(tenantsOf(await resolveMany())).toEqual(tenants);

      await owner.query(
        `UPDATE core.memberships SET revoked_at = clock_timestamp() WHERE membership_id = $1::uuid`,
        [memberships[0]],
      );
      expect(tenantsOf(await resolveMany())).toEqual(tenants.slice(1));

      await owner.query(
        `UPDATE core.tenants SET lifecycle = 'suspended' WHERE tenant_id = $1::uuid`,
        [tenants[1]],
      );
      expect(tenantsOf(await resolveMany())).toEqual(tenants.slice(2));

      await owner.query(
        `UPDATE core.memberships SET valid_until = clock_timestamp() WHERE membership_id = $1::uuid`,
        [memberships[2]],
      );
      const none = await resolveMany();
      expect(none.identity).toEqual({ principalId: user, kind: 'user', status: 'active' });
      expect(none.memberships).toEqual([]);

      await owner.query(
        `UPDATE core.principals SET status = 'revoked' WHERE principal_id = $1::uuid`,
        [user],
      );
      expect((await resolveMany()).identity?.status).toBe('revoked');

      await owner.query(
        `UPDATE core.principal_identities SET revoked_at = clock_timestamp() WHERE identity_id = $1::uuid`,
        [identityId],
      );
      expect(await resolveMany()).toEqual({ memberships: [] });
    } finally {
      await owner.query('DELETE FROM core.test_clock').catch(() => undefined);
      owner.release();
    }
  });

  it('begin_request keeps its first context and sweeps only stale rows of other backends', async () => {
    const owner = await ownerPool.connect();
    const api = await apiPool.connect();
    const other = await apiPool.connect();
    const stalePid = -1 - Math.floor(Math.random() * 1_000_000);
    const freshPid = stalePid - 1_000_001;
    const begin = (client: pg.PoolClient, requestId: string = randomUUID()) =>
      client.query(
        `SELECT core.begin_request('tenant', $1::uuid, $2::uuid, $3::uuid, $4::uuid, NULL)`,
        [tenantId, principalId, requestId, randomUUID()],
      );
    try {
      await owner.query('SET ROLE agentdb_owner');
      await owner.query(
        `INSERT INTO core.request_contexts
           (backend_pid, xact_id, scope, tenant_id, principal_id, request_id, correlation_id, established_at)
         VALUES ($1, '1'::xid8, 'tenant', $3::uuid, $4::uuid, gen_random_uuid(), gen_random_uuid(),
                 clock_timestamp() - interval '2 hours'),
                ($2, '1'::xid8, 'tenant', $3::uuid, $4::uuid, gen_random_uuid(), gen_random_uuid(),
                 clock_timestamp() - interval '5 minutes')`,
        [stalePid, freshPid, tenantId, principalId],
      );
      const rows = async (pid: number) =>
        Number(
          (
            await owner.query<{ n: string }>(
              'SELECT count(*) AS n FROM core.request_contexts WHERE backend_pid = $1',
              [pid],
            )
          ).rows[0]!.n,
        );

      // A second identical begin_request in one transaction keeps the first context
      // (migration 300); a different scope, tenant or principal would fail.
      const apiPid = (await api.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!
        .pid;
      const firstRequest = randomUUID();
      const secondRequest = randomUUID();
      await api.query('BEGIN');
      await begin(api, firstRequest);
      await begin(api, secondRequest);
      const inside = await api.query<{ tenant: string }>(
        'SELECT core.current_tenant_id()::text AS tenant',
      );
      expect(inside.rows[0]!.tenant).toBe(tenantId);
      await api.query('COMMIT');
      const kept = await owner.query<{ request: string }>(
        'SELECT request_id::text AS request FROM core.request_contexts WHERE backend_pid = $1',
        [apiPid],
      );
      expect(kept.rows).toEqual([{ request: firstRequest }]);

      // Concurrent transactions on two backends each keep their own context.
      await Promise.all(
        [api, other].map(async (client) => {
          await client.query('BEGIN');
          await begin(client);
        }),
      );
      const seen = await Promise.all(
        [api, other].map((client) =>
          client.query<{ tenant: string; principal: string }>(
            `SELECT core.current_tenant_id()::text AS tenant,
                    core.current_principal_id()::text AS principal`,
          ),
        ),
      );
      for (const result of seen)
        expect(result.rows[0]).toEqual({ tenant: tenantId, principal: principalId });
      await Promise.all([api, other].map((client) => client.query('COMMIT')));
      // Each backend's next request removed its earlier row: one row per backend remains.
      expect(await rows(apiPid)).toBe(1);

      // A session's first request sweeps rows older than an hour, never younger ones.
      const fresh = await apiPool.connect();
      try {
        await fresh.query('BEGIN');
        await begin(fresh);
        await fresh.query('COMMIT');
      } finally {
        fresh.release();
      }
      expect(await rows(stalePid)).toBe(0);
      expect(await rows(freshPid)).toBe(1);

      // Outside a request the context functions return NULL.
      const outside = await api.query<{ tenant: string | null }>(
        'SELECT core.current_tenant_id() AS tenant',
      );
      expect(outside.rows[0]!.tenant).toBeNull();
    } finally {
      await owner
        .query('DELETE FROM core.request_contexts WHERE backend_pid IN ($1, $2)', [
          stalePid,
          freshPid,
        ])
        .catch(() => undefined);
      owner.release();
      api.release();
      other.release();
    }
  });
});
