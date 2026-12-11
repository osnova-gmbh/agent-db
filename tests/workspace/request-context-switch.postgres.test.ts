import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import {
  bindBaselineEnv,
  fixtureQuery as composeQuery,
  fixtureConnection,
} from './postgres-baseline.env.ts';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/index.ts';
import { composePaths, composeReset, composeUp } from '../../scripts/compose.mjs';
import { fileURLToPath } from 'node:url';

// A transaction keeps the scope, tenant and principal of its first core.begin_request
// (migration 000300); acting as another member of the same tenant goes through
// core.switch_request_principal. All assertions run as the runtime role agentdb_api.

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const port = 55727;
const CANARY = 'CANARY_request_context_switch_do_not_print';
const PLATFORM_ADMIN = '11111111-1111-1111-1111-111111111111';
const run = randomUUID().slice(0, 8);

const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-request-context-switch',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_request_context_switch_pg',
  AGENTDB_PG_NETWORK: 'agentdb_request_context_switch_net',
};

function api(extra: pg.PoolConfig = {}): pg.PoolConfig {
  return fixtureConnection(env, {
    host: '127.0.0.1',
    port,
    user: 'agentdb_api',
    password: CANARY,
    database: 'agentdb',
    ...extra,
  });
}

function platformIdentity() {
  return {
    scope: 'platform' as const,
    principalId: PLATFORM_ADMIN,
    requestId: randomUUID(),
    correlationId: randomUUID(),
  };
}

function tenantIdentity(tenantId: string, principalId: string) {
  return {
    scope: 'tenant' as const,
    tenantId,
    principalId,
    requestId: randomUUID(),
    correlationId: randomUUID(),
  };
}

type Queryable = Pick<pg.ClientBase, 'query'>;

function beginRequest(
  client: Queryable,
  scope: 'tenant' | 'platform',
  tenantId: string | null,
  principalId: string,
): Promise<unknown> {
  return client.query(
    `SELECT core.begin_request($1, $2::uuid, $3::uuid, $4::uuid, $5::uuid, NULL)`,
    [scope, tenantId, principalId, randomUUID(), randomUUID()],
  );
}

function switchPrincipal(client: Queryable, principalId: string): Promise<unknown> {
  return client.query('SELECT core.switch_request_principal($1::uuid)', [principalId]);
}

async function context(client: Queryable) {
  const result = await client.query<{
    scope: string | null;
    tenant: string | null;
    principal: string | null;
  }>(
    `SELECT core.current_scope() AS scope,
            core.current_tenant_id()::text AS tenant,
            core.current_principal_id()::text AS principal`,
  );
  return result.rows[0];
}

async function visibleRows(client: Queryable) {
  const result = await client.query<{ tenants: number; memberships: number }>(
    `SELECT (SELECT count(*)::int FROM core.tenants) AS tenants,
            (SELECT count(*)::int FROM core.memberships) AS memberships`,
  );
  return result.rows[0];
}

/** Runs `attempt` under a savepoint, expects the fail_closed error, and rolls back to it. */
async function expectRejected(
  client: Queryable,
  attempt: () => Promise<unknown>,
  message: string,
  detail: string,
): Promise<void> {
  await client.query('SAVEPOINT attempt');
  await expect(attempt()).rejects.toMatchObject({ code: 'P0001', message, detail });
  await client.query('ROLLBACK TO SAVEPOINT attempt');
}

interface Tenant {
  tenantId: string;
  workspaceId: string;
  version: number;
}

describe('request context stays fixed within a transaction', () => {
  let pilot: PilotDatabase | undefined;
  let coldStarted = false;
  let pool: pg.Pool;
  let tenantA: Tenant;
  let tenantB: Tenant;
  let ada: string; // member of A
  let bev: string; // member of B
  let bob: string; // second member of B
  let rex: string; // member of B, principal revoked
  let rue: string; // principal active, membership of B revoked

  beforeAll(async () => {
    pilot = await bindBaselineEnv(env);
    if (!pilot) {
      coldStarted = true;
      await composeReset({ paths, env }).catch(() => undefined);
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
      for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
      await runCoreMigrations(
        repoRoot,
        {
          host: '127.0.0.1',
          port,
          user: 'agentdb_migrator',
          password: CANARY,
          database: 'agentdb',
        },
        { mode: 'up' },
      );
    }
    pool = new pg.Pool(api({ max: 2 }));
    const uow = createApiRequestUnitOfWork(pool);
    const admin = <T>(name: string, input: Record<string, unknown>) =>
      uow.run(platformIdentity(), (scope) =>
        scope.commands.execute({ name, input } as never),
      ) as Promise<T>;

    const createTenant = async (slug: string): Promise<Tenant> => {
      const created = await admin<Tenant>('admin.tenants.create', {
        slug: `${slug}-${run}`,
        displayName: slug,
        idempotencyKey: `create-${slug}-${run}`,
      });
      await admin('admin.tenants.activate', {
        tenantId: created.tenantId,
        expectedVersion: created.version,
        idempotencyKey: `activate-${slug}-${run}`,
      });
      return created;
    };
    const member = async (tenant: Tenant, subject: string): Promise<string> => {
      const { principalId } = await admin<{ principalId: string }>('admin.principals.resolve', {
        issuer: 'https://idp.example',
        subject: `${subject}-${run}`,
        kind: 'user',
        displayName: subject,
        idempotencyKey: `resolve-${subject}-${run}`,
      });
      await admin('admin.memberships.create', {
        tenantId: tenant.tenantId,
        principalId,
        role: 'member',
        workspaceId: tenant.workspaceId,
        idempotencyKey: `member-${subject}-${run}`,
      });
      return principalId;
    };

    tenantA = await createTenant('ctx-a');
    tenantB = await createTenant('ctx-b');
    ada = await member(tenantA, 'ada');
    bev = await member(tenantB, 'bev');
    bob = await member(tenantB, 'bob');
    rex = await member(tenantB, 'rex');
    rue = await member(tenantB, 'rue');
    // Fixture-only state changes through the owner connection; assertions use agentdb_api.
    await composeQuery(
      `UPDATE core.principals SET status = 'revoked' WHERE principal_id = '${rex}';`,
      {
        paths,
        env,
      },
    );
    await composeQuery(
      `UPDATE core.memberships SET revoked_at = clock_timestamp()
        WHERE principal_id = '${rue}' AND tenant_id = '${tenantB.tenantId}';`,
      { paths, env },
    );
  }, 240_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    if (pilot) await pilot.close();
    else if (coldStarted) await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  async function withApiClient(work: (client: pg.Client) => Promise<void>): Promise<void> {
    const client = new pg.Client(api());
    await client.connect();
    try {
      await work(client);
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      await client.end();
    }
  }

  it('rejects a second begin_request for another tenant, scope or principal', async () => {
    await withApiClient(async (client) => {
      const inB = { scope: 'tenant', tenant: tenantB.tenantId, principal: bev };

      // tenant B -> tenant A
      await client.query('BEGIN');
      await beginRequest(client, 'tenant', tenantB.tenantId, bev);
      expect(await context(client)).toEqual(inB);
      await expectRejected(
        client,
        () => beginRequest(client, 'tenant', tenantA.tenantId, ada),
        'authentication_required',
        'mismatched request context',
      );
      expect(await context(client)).toEqual(inB);
      // tenant B -> tenant A with B's own principal (not a member of A) is still a mismatch
      await expectRejected(
        client,
        () => beginRequest(client, 'tenant', tenantA.tenantId, bev),
        'authentication_required',
        'mismatched request context',
      );
      // tenant -> platform
      await expectRejected(
        client,
        () => beginRequest(client, 'platform', null, PLATFORM_ADMIN),
        'authentication_required',
        'mismatched request context',
      );
      // same tenant, other principal via begin_request
      await expectRejected(
        client,
        () => beginRequest(client, 'tenant', tenantB.tenantId, bob),
        'authentication_required',
        'mismatched request context',
      );
      expect(await context(client)).toEqual(inB);
      await client.query('ROLLBACK');

      // separate attempt without a savepoint: the failure aborts the transaction and A is never set
      await client.query('BEGIN');
      await beginRequest(client, 'tenant', tenantB.tenantId, bev);
      await expect(beginRequest(client, 'tenant', tenantA.tenantId, ada)).rejects.toMatchObject({
        message: 'authentication_required',
        detail: 'mismatched request context',
      });
      await client.query('ROLLBACK');
      expect(await context(client)).toEqual({ scope: null, tenant: null, principal: null });

      // platform -> tenant
      await client.query('BEGIN');
      await beginRequest(client, 'platform', null, PLATFORM_ADMIN);
      const asPlatform = { scope: 'platform', tenant: null, principal: PLATFORM_ADMIN };
      expect(await context(client)).toEqual(asPlatform);
      await expectRejected(
        client,
        () => beginRequest(client, 'tenant', tenantB.tenantId, bev),
        'authentication_required',
        'mismatched request context',
      );
      expect(await context(client)).toEqual(asPlatform);
      await client.query('ROLLBACK');
    });
  });

  it('takes over the backend row in place instead of deleting and inserting it', async () => {
    // Migration 000342 keeps one context row per backend and updates it (HOT) at the first
    // begin_request of each transaction. pg_stat_xact_user_tables counts row writes of this
    // backend immediately but also carries counts of its earlier, not yet reported
    // transactions, so each check takes the difference to a reading at the start of the
    // transaction. Before the migration a transaction deleted the old row and inserted a new
    // one (1 insert, 1 delete, 0 updates) plus a new primary-key entry.
    const writes = async (client: Queryable) => {
      const result = await client.query<{
        ins: number;
        upd: number;
        del: number;
        hot: number;
      }>(
        `SELECT n_tup_ins::int AS ins, n_tup_upd::int AS upd, n_tup_del::int AS del,
                n_tup_hot_upd::int AS hot
           FROM pg_stat_xact_user_tables
          WHERE relid = 'core.request_contexts'::regclass`,
      );
      return result.rows[0] ?? { ins: 0, upd: 0, del: 0, hot: 0 };
    };
    const since = async (client: Queryable, before: Awaited<ReturnType<typeof writes>>) => {
      const now = await writes(client);
      return {
        ins: now.ins - before.ins,
        upd: now.upd - before.upd,
        del: now.del - before.del,
        hot: now.hot - before.hot,
      };
    };
    await withApiClient(async (client) => {
      // The backend's first transaction inserts its row.
      await client.query('BEGIN');
      let before = await writes(client);
      await beginRequest(client, 'tenant', tenantB.tenantId, bev);
      expect(await since(client, before)).toMatchObject({ ins: 1, del: 0 });
      await client.query('COMMIT');

      // Every later transaction updates that row in place: no insert, no delete, no new
      // index entry (hot update), and a matching re-entry writes nothing more.
      for (let i = 0; i < 3; i += 1) {
        await client.query('BEGIN');
        before = await writes(client);
        await beginRequest(client, 'tenant', tenantB.tenantId, bev);
        expect(await since(client, before)).toEqual({ ins: 0, upd: 1, del: 0, hot: 1 });
        await beginRequest(client, 'tenant', tenantB.tenantId, bev);
        expect(await since(client, before)).toEqual({ ins: 0, upd: 1, del: 0, hot: 1 });
        await client.query('COMMIT');
      }

      // A rolled-back transaction leaves the previous row, taken over the same way.
      await client.query('BEGIN');
      await beginRequest(client, 'tenant', tenantB.tenantId, bev);
      await client.query('ROLLBACK');
      await client.query('BEGIN');
      before = await writes(client);
      await beginRequest(client, 'tenant', tenantB.tenantId, bev);
      expect(await since(client, before)).toEqual({ ins: 0, upd: 1, del: 0, hot: 1 });
      expect(await context(client)).toEqual({
        scope: 'tenant',
        tenant: tenantB.tenantId,
        principal: bev,
      });
      await client.query('COMMIT');
    });
  });

  it('keeps its own row and still sweeps other backends rows older than an hour', async () => {
    const assertRows = (pid: number, expected: number) =>
      composeQuery(
        `DO $$ BEGIN
           IF (SELECT count(*) FROM core.request_contexts WHERE backend_pid = ${pid}) <> ${expected}
           THEN RAISE EXCEPTION 'unexpected row count for backend ${pid}'; END IF;
         END $$;`,
        { paths, env },
      );
    const age = (pid: number) =>
      composeQuery(
        `UPDATE core.request_contexts SET established_at = clock_timestamp() - interval '3 hours'
          WHERE backend_pid = ${pid};`,
        { paths, env },
      );
    await withApiClient(async (client) => {
      const pid = (await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!
        .pid;
      await client.query('BEGIN');
      await beginRequest(client, 'tenant', tenantB.tenantId, bev);
      await client.query('COMMIT');
      await assertRows(pid, 1);

      // The backend's own row, however old, is taken over and not swept by its next request.
      await age(pid);
      await client.query('BEGIN');
      await beginRequest(client, 'tenant', tenantB.tenantId, bev);
      expect(await context(client)).toEqual({
        scope: 'tenant',
        tenant: tenantB.tenantId,
        principal: bev,
      });
      await client.query('COMMIT');
      await assertRows(pid, 1);

      // A row of another backend older than an hour is swept by a backend with no row yet.
      await age(pid);
      await withApiClient(async (other) => {
        await other.query('BEGIN');
        await beginRequest(other, 'tenant', tenantB.tenantId, bev);
        await other.query('COMMIT');
      });
      await assertRows(pid, 0);
    });
  });

  it('accepts a repeated identical begin_request without changing the context', async () => {
    await withApiClient(async (client) => {
      await client.query('BEGIN');
      await beginRequest(client, 'tenant', tenantB.tenantId, bev);
      await beginRequest(client, 'tenant', tenantB.tenantId, bev);
      await beginRequest(client, 'tenant', tenantB.tenantId, bev);
      expect(await context(client)).toEqual({
        scope: 'tenant',
        tenant: tenantB.tenantId,
        principal: bev,
      });
      await client.query('COMMIT');

      await client.query('BEGIN');
      await beginRequest(client, 'platform', null, PLATFORM_ADMIN);
      await beginRequest(client, 'platform', null, PLATFORM_ADMIN);
      expect(await context(client)).toEqual({
        scope: 'platform',
        tenant: null,
        principal: PLATFORM_ADMIN,
      });
      await client.query('COMMIT');
    });
  });

  it('switches to another active member of the same tenant only', async () => {
    await withApiClient(async (client) => {
      await client.query('BEGIN');
      await beginRequest(client, 'tenant', tenantB.tenantId, bev);
      await switchPrincipal(client, bob);
      expect(await context(client)).toEqual({
        scope: 'tenant',
        tenant: tenantB.tenantId,
        principal: bob,
      });
      await switchPrincipal(client, bev);
      const inB = { scope: 'tenant', tenant: tenantB.tenantId, principal: bev };
      expect(await context(client)).toEqual(inB);

      await expectRejected(
        client,
        () => switchPrincipal(client, ada),
        'permission_denied',
        'active membership required',
      );
      expect(await context(client)).toEqual(inB);
      await expectRejected(
        client,
        () => switchPrincipal(client, rex),
        'authentication_required',
        'principal missing or revoked',
      );
      await expectRejected(
        client,
        () => switchPrincipal(client, rue),
        'permission_denied',
        'active membership required',
      );
      await expectRejected(
        client,
        () => switchPrincipal(client, randomUUID()),
        'authentication_required',
        'principal missing or revoked',
      );
      await expectRejected(
        client,
        () => switchPrincipal(client, PLATFORM_ADMIN),
        'permission_denied',
        'active membership required',
      );
      expect(await context(client)).toEqual(inB);
      // after a switch, begin_request must name the switched principal
      await switchPrincipal(client, bob);
      await expectRejected(
        client,
        () => beginRequest(client, 'tenant', tenantB.tenantId, bev),
        'authentication_required',
        'mismatched request context',
      );
      await client.query('ROLLBACK');

      // no context
      await client.query('BEGIN');
      await expectRejected(
        client,
        () => switchPrincipal(client, bev),
        'authentication_required',
        'missing request context',
      );
      expect(await context(client)).toEqual({ scope: null, tenant: null, principal: null });
      await client.query('ROLLBACK');
      await expect(switchPrincipal(client, bev)).rejects.toMatchObject({
        message: 'authentication_required',
        detail: 'missing request context',
      });

      // platform context
      await client.query('BEGIN');
      await beginRequest(client, 'platform', null, PLATFORM_ADMIN);
      await expectRejected(
        client,
        () => switchPrincipal(client, bev),
        'permission_denied',
        'principal switch requires tenant context',
      );
      expect(await context(client)).toEqual({
        scope: 'platform',
        tenant: null,
        principal: PLATFORM_ADMIN,
      });
      await client.query('ROLLBACK');
    });
  });

  it('starts a reused pooled connection with no context after COMMIT and ROLLBACK', async () => {
    const single = new pg.Pool(api({ max: 1 }));
    const empty = { scope: null, tenant: null, principal: null };
    try {
      const first = await single.connect();
      const pid = first.processID;
      await first.query('BEGIN');
      await beginRequest(first, 'tenant', tenantB.tenantId, bev);
      expect((await visibleRows(first)).tenants).toBeGreaterThan(0);
      await first.query('COMMIT');
      first.release();

      const second = await single.connect();
      expect(second.processID).toBe(pid);
      expect(await context(second)).toEqual(empty);
      await second.query('BEGIN');
      expect(await context(second)).toEqual(empty);
      expect(await visibleRows(second)).toEqual({ tenants: 0, memberships: 0 });
      await beginRequest(second, 'tenant', tenantB.tenantId, bev);
      expect((await visibleRows(second)).tenants).toBeGreaterThan(0);
      await second.query('ROLLBACK');
      second.release();

      const third = await single.connect();
      expect(third.processID).toBe(pid);
      expect(await context(third)).toEqual(empty);
      await third.query('BEGIN');
      expect(await context(third)).toEqual(empty);
      expect(await visibleRows(third)).toEqual({ tenants: 0, memberships: 0 });
      await beginRequest(third, 'tenant', tenantA.tenantId, ada);
      expect(await context(third)).toEqual({
        scope: 'tenant',
        tenant: tenantA.tenantId,
        principal: ada,
      });
      const tenants = await third.query<{ tenant_id: string }>(
        'SELECT tenant_id::text FROM core.tenants',
      );
      expect(tenants.rows.map((row) => row.tenant_id)).toEqual([tenantA.tenantId]);
      await third.query('COMMIT');
      third.release();
    } finally {
      await single.end();
    }
  });

  it('rejects begin_request for tenant A inside an API unit of work for tenant B', async () => {
    const single = new pg.Pool(api({ max: 1 }));
    let captured: pg.PoolClient | undefined;
    const capturing = new Proxy(single, {
      get(target, property) {
        if (property === 'connect') {
          return async () => {
            captured = await target.connect();
            return captured;
          };
        }
        const value = Reflect.get(target, property, target) as unknown;
        return typeof value === 'function' ? value.bind(target) : value;
      },
    }) as pg.Pool;
    const uow = createApiRequestUnitOfWork(capturing);
    try {
      // Attack contained with a savepoint: the unit of work stays in tenant B and commits.
      const observed = await uow.run(tenantIdentity(tenantB.tenantId, bev), async (scope) => {
        const client = captured!;
        await expectRejected(
          client,
          () => beginRequest(client, 'tenant', tenantA.tenantId, ada),
          'authentication_required',
          'mismatched request context',
        );
        await expectRejected(
          client,
          () => switchPrincipal(client, ada),
          'permission_denied',
          'active membership required',
        );
        const listed = (await scope.queries.execute({
          name: 'objects.list',
          input: {},
        } as never)) as {
          items: unknown[];
        };
        expect(Array.isArray(listed.items)).toBe(true);
        return context(client);
      });
      expect(observed).toEqual({ scope: 'tenant', tenant: tenantB.tenantId, principal: bev });

      // Uncontained: the unit of work fails and rolls back.
      await expect(
        uow.run(tenantIdentity(tenantB.tenantId, bev), async () => {
          await beginRequest(captured!, 'tenant', tenantA.tenantId, ada);
          return 'switched';
        }),
      ).rejects.toThrow(/authentication_required/);

      // The connection returned to the pool carries no context into the next unit of work.
      const next = await uow.run(tenantIdentity(tenantA.tenantId, ada), async () => {
        const tenants = await captured!.query<{ tenant_id: string }>(
          'SELECT tenant_id::text FROM core.tenants',
        );
        return { ...(await context(captured!)), tenants: tenants.rows.map((r) => r.tenant_id) };
      });
      expect(next).toEqual({
        scope: 'tenant',
        tenant: tenantA.tenantId,
        principal: ada,
        tenants: [tenantA.tenantId],
      });
    } finally {
      await single.end();
    }
  });
});
