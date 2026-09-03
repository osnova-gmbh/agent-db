import pg from 'pg';
import { fileURLToPath } from 'node:url';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  createApiRequestUnitOfWork,
  createCoordinatorCommandPort,
  lookupPrincipalIdentity,
} from '../../packages/database/src/index.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import { createCoordinator } from '../../services/coordinator/src/main.ts';
import type { ApiArtifactTransferPort } from '../../packages/application/src/index.ts';
import { createAdminHttpServer } from '../../services/api/src/main.ts';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  EXEC_SHA,
  MANIFEST_SHA,
  httpJson,
  platformHeaders,
  tenantHeaders,
  workerHeaders,
} from './m2-helpers.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

export type M3Stack = Awaited<ReturnType<typeof startM3Stack>>;

export async function startM3Stack(options: {
  project: string;
  port: number;
  adminPort: number;
  artifacts?: ApiArtifactTransferPort;
}): Promise<{
  ids: Record<string, string>;
  post: (
    path: string,
    body: unknown,
    headers: Record<string, string>,
  ) => Promise<{ status: number; body: Record<string, unknown> }>;
  get: (
    path: string,
    headers: Record<string, string>,
  ) => Promise<{ status: number; body: Record<string, unknown> }>;
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>;
  ada: (key: string) => Record<string, string>;
  bev: (key: string) => Record<string, string>;
  worker: (subject: string, key: string) => Record<string, string>;
  stop: () => Promise<void>;
  publishPending: () => Promise<number>;
}> {
  const canary = `CANARY_${options.project}_do_not_print`;
  const paths = composePaths(repoRoot);
  const env = {
    ...process.env,
    [ROLE_CANARY_ENV]: canary,
    AGENTDB_COMPOSE_PROJECT: options.project,
    POSTGRES_HOST_PORT: String(options.port),
    AGENTDB_PG_VOLUME: `${options.project}_pg`,
    AGENTDB_PG_NETWORK: `${options.project}_net`,
  };
  const pool = new pg.Pool({
    host: '127.0.0.1',
    port: options.port,
    user: 'agentdb_api',
    password: canary,
    database: 'agentdb',
    max: 8,
  });
  const inspect = new pg.Pool({
    host: '127.0.0.1',
    port: options.port,
    user: 'agentdb_migrator',
    password: canary,
    database: 'agentdb',
    max: 2,
  });
  const adapters = createPgBossAdapters({
    host: '127.0.0.1',
    port: options.port,
    user: 'agentdb_queue_coordinator',
    password: canary,
    database: 'agentdb',
  });
  const server = createAdminHttpServer({
    unitOfWork: createApiRequestUnitOfWork(pool),
    directory: { lookup: (issuer, subject) => lookupPrincipalIdentity(pool, issuer, subject) },
    port: options.adminPort,
    artifacts: options.artifacts,
  });
  const base = `http://127.0.0.1:${options.adminPort}`;
  const coordinator = createCoordinator({
    commands: createCoordinatorCommandPort(pool),
    queue: adapters.createCoordinatorQueue(),
    artifacts: {
      capability: 'coordinator-artifact-retention',
      deleteClaimed: async () => undefined,
      reconcile: async () => undefined,
    },
    telemetry: { capability: 'redacted-telemetry', record: () => undefined },
  });
  await composeReset({ paths, env }).catch(() => undefined);
  await composeUp({ paths, env });
  for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
  for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
  await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
  await runCoreMigrations(
    repoRoot,
    {
      host: '127.0.0.1',
      port: options.port,
      user: 'agentdb_migrator',
      password: canary,
      database: 'agentdb',
    },
    { mode: 'up' },
  );
  for (const sql of queueInstallPreludeStatements()) await composeQuery(sql, { paths, env });
  await installQueueSchema({
    host: '127.0.0.1',
    port: options.port,
    database: 'agentdb',
    user: 'agentdb_queue_migrator',
    password: canary,
  });
  for (const sql of queueOwnershipAndGrantStatements()) await composeQuery(sql, { paths, env });
  await server.listen();
  const ids: Record<string, string> = {};
  const post = (path: string, body: unknown, headers: Record<string, string>) =>
    httpJson(base, 'POST', path, body, headers);
  const get = (path: string, headers: Record<string, string>) =>
    httpJson(base, 'GET', path, {}, headers);
  await seedPublication(post, ids);
  return {
    ids,
    post,
    get,
    ada: (key) => tenantHeaders('https://idp.example', 'ada', ids.tenantA, key),
    bev: (key) => tenantHeaders('https://idp.example', 'bev', ids.tenantB, key),
    worker: (subject, key) => workerHeaders('agentdb.local', subject, key),
    publishPending: () => coordinator.publishPending(),
    async ownerQuery(text, values = []) {
      const client = await inspect.connect();
      try {
        await client.query('SET ROLE agentdb_owner');
        return await client.query(text, values);
      } finally {
        client.release();
      }
    },
    async stop() {
      await coordinator.stop().catch(() => undefined);
      await adapters.stop().catch(() => undefined);
      await server.close().catch(() => undefined);
      await pool.end().catch(() => undefined);
      await inspect.end().catch(() => undefined);
      await composeReset({ paths, env }).catch(() => undefined);
    },
  };
}

async function seedPublication(
  post: (
    path: string,
    body: unknown,
    headers: Record<string, string>,
  ) => Promise<{ status: number; body: Record<string, unknown> }>,
  ids: Record<string, string>,
): Promise<void> {
  const tenantA = await post(
    '/v1/admin/tenants',
    { slug: 'm3-acme', displayName: 'M3 Acme' },
    platformHeaders('m3-create-a'),
  );
  ids.tenantA = String(tenantA.body['tenantId']);
  await post(
    `/v1/admin/tenants/${ids.tenantA}/activate`,
    { expectedVersion: tenantA.body['version'] },
    platformHeaders('m3-act-a'),
  );
  const tenantB = await post(
    '/v1/admin/tenants',
    { slug: 'm3-beta', displayName: 'M3 Beta' },
    platformHeaders('m3-create-b'),
  );
  ids.tenantB = String(tenantB.body['tenantId']);
  await post(
    `/v1/admin/tenants/${ids.tenantB}/activate`,
    { expectedVersion: tenantB.body['version'] },
    platformHeaders('m3-act-b'),
  );
  for (const [key, subject, kind, name] of [
    ['ada', 'ada', 'user', 'Ada'],
    ['bev', 'bev', 'user', 'Bev'],
    ['agent', 'agent-one', 'agent', 'Agent'],
    ['worker1', 'worker-1', 'service', 'W1'],
    ['worker2', 'worker-2', 'service', 'W2'],
  ] as const) {
    const issuer = kind === 'service' ? 'agentdb.local' : 'https://idp.example';
    const row = await post(
      '/v1/admin/principals/resolve',
      { issuer, subject, kind, displayName: name },
      platformHeaders(`m3-${key}`),
    );
    ids[key] = String(row.body['principalId']);
  }
  await post(
    '/v1/admin/memberships',
    { tenantId: ids.tenantA, principalId: ids.ada, role: 'member' },
    platformHeaders('m3-mem-a'),
  );
  await post(
    '/v1/admin/memberships',
    { tenantId: ids.tenantB, principalId: ids.bev, role: 'member' },
    platformHeaders('m3-mem-b'),
  );
  const pub = await post(
    '/v1/admin/publishers',
    { slug: 'osnova', displayName: 'Osnova' },
    platformHeaders('m3-pub'),
  );
  const def = await post(
    '/v1/admin/agent-definitions',
    {
      publisherId: pub.body['publisherId'],
      stableKey: 'researcher',
      displayName: 'Researcher',
    },
    platformHeaders('m3-def'),
  );
  const ver = await post(
    `/v1/admin/agent-definitions/${String(def.body['definitionId'])}/versions`,
    { versionLabel: '1.0.0', executableSha256: EXEC_SHA, manifestSha256: MANIFEST_SHA },
    platformHeaders('m3-ver'),
  );
  const pool = await post(
    '/v1/admin/pools',
    {
      definitionId: def.body['definitionId'],
      versionId: ver.body['versionId'],
      name: 'default',
    },
    platformHeaders('m3-pool'),
  );
  await post(
    `/v1/admin/pools/${String(pool.body['poolId'])}/workers`,
    { principalId: ids.worker1 },
    platformHeaders('m3-pw1'),
  );
  await post(
    `/v1/admin/pools/${String(pool.body['poolId'])}/workers`,
    { principalId: ids.worker2 },
    platformHeaders('m3-pw2'),
  );
  const inst = await post(
    '/v1/admin/installations',
    {
      tenantId: ids.tenantA,
      definitionId: def.body['definitionId'],
      versionId: ver.body['versionId'],
      agentPrincipalId: ids.agent,
    },
    platformHeaders('m3-inst'),
  );
  await post(
    '/v1/admin/deployments',
    {
      tenantId: ids.tenantA,
      installationId: inst.body['installationId'],
      poolId: pool.body['poolId'],
    },
    platformHeaders('m3-dep'),
  );
}
