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
import { createApiRequestUnitOfWork, requestHash } from '../../packages/database/src/index.ts';
import {
  GENESIS_HASH,
  GOLDEN_EVENT_RECORD,
  GOLDEN_STREAM_ID,
  GOLDEN_STREAM_POSITION,
  eventRecordHash,
  eventStreamHash,
} from '../../packages/contracts/src/index.ts';
import { composePaths, composeReset, composeUp } from '../../scripts/compose.mjs';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const port = 55441;
const CANARY = 'CANARY_identity_events_do_not_print';
const PLATFORM = {
  issuer: 'agentdb.local',
  subject: 'platform-admin',
  principalId: '11111111-1111-1111-1111-111111111111',
};

const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-identity-events',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_m1_identity_pg',
  AGENTDB_PG_NETWORK: 'agentdb_m1_identity_net',
};

function apiClient(): pg.Client {
  return new pg.Client(
    fixtureConnection(env, {
      host: '127.0.0.1',
      port,
      user: 'agentdb_api',
      password: CANARY,
      database: 'agentdb',
    }),
  );
}

function platformIdentity() {
  return {
    scope: 'platform' as const,
    principalId: PLATFORM.principalId,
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

describe('identity, objects, and events', () => {
  let pilot: PilotDatabase | undefined;
  let coldStarted = false;
  let pool: pg.Pool;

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
    pool = new pg.Pool(
      fixtureConnection(env, {
        host: '127.0.0.1',
        port,
        user: 'agentdb_api',
        password: CANARY,
        database: 'agentdb',
        max: 4,
      }),
    );
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    if (pilot) await pilot.close();
    else if (coldStarted) await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('matches committed PostgreSQL and Node agentdb-event-v1 vectors', async () => {
    const nodeRecord = eventRecordHash(GOLDEN_EVENT_RECORD).toString('hex');
    const nodeStream = eventStreamHash({
      previousHash: GENESIS_HASH,
      recordHash: Buffer.from(nodeRecord, 'hex'),
      streamId: GOLDEN_STREAM_ID,
      position: GOLDEN_STREAM_POSITION,
    }).toString('hex');
    const sql = await composeQuery(
      `SELECT encode(core.event_record_hash(core.event_record_json(
          '33333333-3333-4333-8333-333333333333'::uuid,
          'object.created', 1,
          '44444444-4444-4444-8444-444444444444'::uuid,
          '11111111-1111-4111-8111-111111111111'::uuid,
          '11111111-1111-4111-8111-111111111111'::uuid,
          '2026-01-02T03:04:05.006Z'::timestamptz,
          '2026-01-02T03:04:05.006Z'::timestamptz,
          '22222222-2222-4222-8222-222222222222'::uuid,
          NULL, '{"typeKey":"tenant"}'::jsonb, 'idem-1', NULL
        )), 'hex') AS record_hash,
        encode(core.event_stream_hash(
          decode(repeat('00', 32), 'hex'),
          decode('${nodeRecord}', 'hex'),
          '55555555-5555-4555-8555-555555555555'::uuid,
          1
        ), 'hex') AS stream_hash;`,
      { paths, env },
    );
    expect(sql.stdout).toContain(nodeRecord);
    expect(sql.stdout).toContain(nodeStream);
  });

  it('isolates two tenants and fails closed on missing or forged context', async () => {
    const uow = createApiRequestUnitOfWork(pool);
    const tenantA = (await uow.run(platformIdentity(), (scope) =>
      scope.commands.execute({
        name: 'admin.tenants.create',
        input: { slug: 'tenant-a', displayName: 'Tenant A', idempotencyKey: 'create-a' },
      }),
    )) as { tenantId: string; workspaceId: string; version: number };
    const tenantB = (await uow.run(platformIdentity(), (scope) =>
      scope.commands.execute({
        name: 'admin.tenants.create',
        input: { slug: 'tenant-b', displayName: 'Tenant B', idempotencyKey: 'create-b' },
      }),
    )) as { tenantId: string; workspaceId: string; version: number };
    await uow.run(platformIdentity(), (scope) =>
      scope.commands.execute({
        name: 'admin.tenants.activate',
        input: {
          tenantId: tenantA.tenantId,
          expectedVersion: tenantA.version,
          idempotencyKey: 'act-a',
        },
      }),
    );
    await uow.run(platformIdentity(), (scope) =>
      scope.commands.execute({
        name: 'admin.tenants.activate',
        input: {
          tenantId: tenantB.tenantId,
          expectedVersion: tenantB.version,
          idempotencyKey: 'act-b',
        },
      }),
    );
    const userA = (await uow.run(platformIdentity(), (scope) =>
      scope.commands.execute({
        name: 'admin.principals.resolve',
        input: {
          issuer: 'https://idp.example',
          subject: 'ada',
          kind: 'user',
          displayName: 'Ada',
          idempotencyKey: 'res-a',
        },
      }),
    )) as { principalId: string };
    const userB = (await uow.run(platformIdentity(), (scope) =>
      scope.commands.execute({
        name: 'admin.principals.resolve',
        input: {
          issuer: 'https://idp.example',
          subject: 'bea',
          kind: 'user',
          displayName: 'Bea',
          idempotencyKey: 'res-b',
        },
      }),
    )) as { principalId: string };
    await uow.run(platformIdentity(), (scope) =>
      scope.commands.execute({
        name: 'admin.memberships.create',
        input: {
          tenantId: tenantA.tenantId,
          principalId: userA.principalId,
          role: 'tenant_admin',
          workspaceId: tenantA.workspaceId,
          idempotencyKey: 'mem-a',
        },
      }),
    );
    await uow.run(platformIdentity(), (scope) =>
      scope.commands.execute({
        name: 'admin.memberships.create',
        input: {
          tenantId: tenantB.tenantId,
          principalId: userB.principalId,
          role: 'tenant_admin',
          workspaceId: tenantB.workspaceId,
          idempotencyKey: 'mem-b',
        },
      }),
    );

    const objectA = (await uow.run(tenantIdentity(tenantA.tenantId, userA.principalId), (scope) =>
      scope.commands.execute({
        name: 'objects.create',
        input: { typeKey: 'case', workspaceId: tenantA.workspaceId, idempotencyKey: 'obj-a' },
      }),
    )) as { objectId: string };
    const listedB = (await uow.run(tenantIdentity(tenantB.tenantId, userB.principalId), (scope) =>
      scope.queries.execute({ name: 'objects.list', input: {} }),
    )) as { items: { object_id: string }[] };
    expect(listedB.items.some((row) => row.object_id === objectA.objectId)).toBe(false);
    await expect(
      uow.run(tenantIdentity(tenantB.tenantId, userB.principalId), (scope) =>
        scope.queries.execute({ name: 'objects.get', input: { objectId: objectA.objectId } }),
      ),
    ).rejects.toThrow(/not_found/);
    await expect(
      uow.run(tenantIdentity(tenantB.tenantId, userB.principalId), (scope) =>
        scope.commands.execute({
          name: 'objects.relate',
          input: {
            fromObjectId: objectA.objectId,
            toObjectId: tenantB.tenantId,
            relationshipType: 'child',
            idempotencyKey: 'cross',
          },
        }),
      ),
    ).rejects.toThrow(/not_found/);

    const client = apiClient();
    await client.connect();
    try {
      await client.query('BEGIN');
      await expect(
        client.query(`SELECT count(*)::int AS n FROM core.tenants`),
      ).resolves.toMatchObject({ rows: [{ n: 0 }] });
      await expect(
        client.query(
          `SELECT core.begin_request('tenant', $1::uuid, $2::uuid, $3::uuid, $4::uuid, NULL)`,
          [tenantA.tenantId, userB.principalId, randomUUID(), randomUUID()],
        ),
      ).rejects.toThrow(/permission_denied/);
      await client.query('ROLLBACK');
      await client.query('BEGIN');
      await expect(
        client.query(
          `SELECT core.begin_request('tenant', NULL, $1::uuid, $2::uuid, $3::uuid, NULL)`,
          [userA.principalId, randomUUID(), randomUUID()],
        ),
      ).rejects.toThrow(/authentication_required/);
      await client.query('ROLLBACK');
    } finally {
      await client.end();
    }
  }, 120_000);

  it('rolls back projection, event, and outbox at a failpoint and replays idempotency', async () => {
    const uow = createApiRequestUnitOfWork(pool);
    const created = (await uow.run(platformIdentity(), (scope) =>
      scope.commands.execute({
        name: 'admin.tenants.create',
        input: { slug: 'tenant-c', displayName: 'Tenant C', idempotencyKey: 'create-c' },
      }),
    )) as { tenantId: string; workspaceId: string; version: number };
    await uow.run(platformIdentity(), (scope) =>
      scope.commands.execute({
        name: 'admin.tenants.activate',
        input: {
          tenantId: created.tenantId,
          expectedVersion: created.version,
          idempotencyKey: 'act-c',
        },
      }),
    );
    const user = (await uow.run(platformIdentity(), (scope) =>
      scope.commands.execute({
        name: 'admin.principals.resolve',
        input: {
          issuer: 'https://idp.example',
          subject: 'cara',
          kind: 'user',
          displayName: 'Cara',
          idempotencyKey: 'res-c',
        },
      }),
    )) as { principalId: string };
    await uow.run(platformIdentity(), (scope) =>
      scope.commands.execute({
        name: 'admin.memberships.create',
        input: {
          tenantId: created.tenantId,
          principalId: user.principalId,
          role: 'member',
          workspaceId: created.workspaceId,
          idempotencyKey: 'mem-c',
        },
      }),
    );

    const before = await composeQuery(
      `SELECT
         (SELECT count(*) FROM core.objects WHERE tenant_id = '${created.tenantId}' AND type_key = 'case') AS objects,
         (SELECT count(*) FROM core.events WHERE tenant_id = '${created.tenantId}') AS events,
         (SELECT count(*) FROM core.outbox_messages WHERE tenant_id = '${created.tenantId}') AS outbox;`,
      { paths, env },
    );

    process.env['AGENTDB_FAILPOINT'] = 'after_projection_event_outbox';
    await expect(
      uow.run(tenantIdentity(created.tenantId, user.principalId), (scope) =>
        scope.commands.execute({
          name: 'objects.create',
          input: { typeKey: 'case', workspaceId: created.workspaceId, idempotencyKey: 'fail-obj' },
        }),
      ),
    ).rejects.toMatchObject({ code: 'internal_error', retryable: false });
    delete process.env['AGENTDB_FAILPOINT'];

    const afterFail = await composeQuery(
      `SELECT
         (SELECT count(*) FROM core.objects WHERE tenant_id = '${created.tenantId}' AND type_key = 'case') AS objects,
         (SELECT count(*) FROM core.events WHERE tenant_id = '${created.tenantId}') AS events,
         (SELECT count(*) FROM core.outbox_messages WHERE tenant_id = '${created.tenantId}') AS outbox;`,
      { paths, env },
    );
    expect(afterFail.stdout).toBe(before.stdout);

    const first = await uow.run(tenantIdentity(created.tenantId, user.principalId), (scope) =>
      scope.commands.execute({
        name: 'objects.create',
        input: { typeKey: 'case', workspaceId: created.workspaceId, idempotencyKey: 'ok-obj' },
      }),
    );
    const replay = await uow.run(tenantIdentity(created.tenantId, user.principalId), (scope) =>
      scope.commands.execute({
        name: 'objects.create',
        input: { typeKey: 'case', workspaceId: created.workspaceId, idempotencyKey: 'ok-obj' },
      }),
    );
    expect(replay).toEqual(first);
    await expect(
      uow.run(tenantIdentity(created.tenantId, user.principalId), (scope) =>
        scope.commands.execute({
          name: 'objects.create',
          input: { typeKey: 'run', workspaceId: created.workspaceId, idempotencyKey: 'ok-obj' },
        }),
      ),
    ).rejects.toThrow(/idempotency_conflict/);
    const suspended = (await uow.run(platformIdentity(), (scope) =>
      scope.commands.execute({
        name: 'admin.tenants.suspend',
        input: {
          tenantId: created.tenantId,
          expectedVersion: created.version + 1,
          idempotencyKey: 'sus-c',
        },
      }),
    )) as { version: number };
    expect(suspended.version).toBe(created.version + 2);
    await expect(
      uow.run(tenantIdentity(created.tenantId, user.principalId), (scope) =>
        scope.commands.execute({
          name: 'objects.create',
          input: { typeKey: 'task', workspaceId: created.workspaceId, idempotencyKey: 'sus-obj' },
        }),
      ),
    ).rejects.toThrow(/permission_denied/);
  }, 120_000);

  it('rejects event mutation and role-negative DML', async () => {
    const client = apiClient();
    await client.connect();
    try {
      await expect(client.query(`UPDATE core.events SET payload = '{}'::jsonb`)).rejects.toThrow();
      await expect(client.query(`DELETE FROM core.events`)).rejects.toThrow();
      await expect(
        client.query(`INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle)
                      VALUES (gen_random_uuid(), 'nope', 'Nope', 'active')`),
      ).rejects.toThrow();
    } finally {
      await client.end();
    }
    const queue = new pg.Client(
      fixtureConnection(env, {
        host: '127.0.0.1',
        port,
        user: 'agentdb_queue_api',
        password: CANARY,
        database: 'agentdb',
      }),
    );
    await queue.connect();
    try {
      await expect(queue.query('SELECT count(*) FROM core.tenants')).rejects.toThrow();
    } finally {
      await queue.end();
    }
  });

  it('uses request hashes for command commitments', () => {
    expect(requestHash({ a: 1 }).length).toBe(32);
  });
});
