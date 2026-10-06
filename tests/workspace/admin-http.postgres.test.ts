import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import {
  bindBaselineEnv,
  fixtureQuery as composeQuery,
  fixtureConnection,
} from './postgres-baseline.env.ts';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/index.ts';
import { createAdminHttpServer } from '../../services/api/src/main.ts';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';
import { composePaths, composeReset, composeUp } from '../../scripts/compose.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const port = 55442;
const adminPort = 0;
const CANARY = 'CANARY_admin_http_do_not_print';
const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-admin-http',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_m1_http_pg',
  AGENTDB_PG_NETWORK: 'agentdb_m1_http_net',
};

describe('admin HTTP', () => {
  let pilot: PilotDatabase | undefined;
  let coldStarted = false;
  let pool: pg.Pool;
  let server: ReturnType<typeof createAdminHttpServer>;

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
    server = createAdminHttpServer({
      unitOfWork: createApiRequestUnitOfWork(pool),
      auth: createIntegrationTestAuthPorts(pool),
      port: adminPort,
    });
    await server.listen();
  }, 180_000);

  afterAll(async () => {
    await server?.close().catch(() => undefined);
    await pool?.end().catch(() => undefined);
    if (pilot) await pilot.close();
    else if (coldStarted) await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  async function post(
    path: string,
    body: unknown,
    headers: Record<string, string>,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const address = server.address();
    if (!address) throw new Error('Admin HTTP fixture is not listening');
    const response = await fetch(`${address}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  }

  function platformHeaders(idempotencyKey: string): Record<string, string> {
    return {
      authorization: 'Bearer platform-admin',
      'x-agentdb-correlation-id': randomUUID(),
      'idempotency-key': idempotencyKey,
    };
  }

  it('creates and activates a tenant, then resolves a principal and membership', async () => {
    const created = await post(
      '/v1/admin/tenants',
      { slug: 'http-acme', displayName: 'HTTP Acme' },
      platformHeaders('http-create'),
    );
    expect(created.status).toBe(201);
    expect(created.body['lifecycle']).toBe('provisioning');
    const tenantId = String(created.body['tenantId']);
    const workspaceId = String(created.body['workspaceId']);

    const forbidden = await post(
      '/v1/admin/tenants',
      { slug: 'evil', displayName: 'Evil', tenantId: tenantId },
      platformHeaders('http-evil'),
    );
    expect(forbidden.status).toBe(403);

    const activated = await post(
      `/v1/admin/tenants/${tenantId}/activate`,
      { expectedVersion: created.body['version'] },
      platformHeaders('http-activate'),
    );
    expect(activated.status).toBe(200);
    expect(activated.body['lifecycle']).toBe('active');

    const principal = await post(
      '/v1/admin/principals/resolve',
      { issuer: 'https://idp.example', subject: 'http-ada', kind: 'user', displayName: 'Ada' },
      platformHeaders('http-resolve'),
    );
    expect([200, 201]).toContain(principal.status);
    const membership = await post(
      '/v1/admin/memberships',
      {
        tenantId,
        workspaceId,
        principalId: principal.body['principalId'],
        role: 'tenant_admin',
      },
      platformHeaders('http-member'),
    );
    expect(membership.status).toBe(201);
  }, 120_000);

  it('rejects missing authentication', async () => {
    const response = await post(
      '/v1/admin/tenants',
      { slug: 'nope', displayName: 'Nope' },
      {
        'idempotency-key': 'no-auth',
      },
    );
    expect(response.status).toBe(401);
    expect(response.body['code']).toBe('authentication_required');
  });
});
