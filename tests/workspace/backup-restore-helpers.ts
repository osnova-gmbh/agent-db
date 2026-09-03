import { cp, mkdir } from 'node:fs/promises';
import pg from 'pg';
import { fileURLToPath } from 'node:url';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
} from '../../packages/db-core/src/index.ts';
import {
  createApiRequestUnitOfWork,
  createCoordinatorCommandPort,
} from '../../packages/database/src/index.ts';
import {
  createLocalArtifactStore,
  createApiTransfer,
} from '../../packages/artifact-store/src/index.ts';
import { createCoordinator } from '../../services/coordinator/src/main.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import { createAdminHttpServer } from '../../services/api/src/main.ts';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';
import { queueOwnershipAndGrantStatements } from '../../packages/queue-boundary/src/install.ts';
import { composePaths, composeQuery, composeUp, composeReset } from '../../scripts/compose.mjs';
import { restoreDump, restoreRoleGrants } from '../../scripts/backup-restore.mjs';
import { httpJson, tenantHeaders } from './m2-helpers.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

export async function startRestoredStack(options: {
  project: string;
  port: number;
  adminPort: number;
  dumpPath: string;
  artifactSourceDir: string;
  tenantId?: string;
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
  stop: () => Promise<void>;
  applyRecoveryStartup: () => Promise<void>;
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
    AGENTDB_WORKER_CREDENTIAL: 'worker-secret',
    AGENTDB_PROVIDER_CALLBACK_SECRET: 'callback-secret',
  };
  const artifactRoot = `${options.artifactSourceDir}-restored`;
  await mkdir(artifactRoot, { recursive: true });
  await cp(options.artifactSourceDir, artifactRoot, { recursive: true, force: true });
  const store = createLocalArtifactStore(artifactRoot);
  await composeReset({ paths, env }).catch(() => undefined);
  await composeUp({ paths, env });
  for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
  for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
  await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
  await restoreDump({ paths, env, dumpPath: options.dumpPath, repoRoot });
  await restoreRoleGrants({ paths, env, repoRoot });
  for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
  for (const sql of queueOwnershipAndGrantStatements()) await composeQuery(sql, { paths, env });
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
  pool.on('error', () => undefined);
  inspect.on('error', () => undefined);
  const adapters = createPgBossAdapters({
    host: '127.0.0.1',
    port: options.port,
    user: 'agentdb_queue_coordinator',
    password: canary,
    database: 'agentdb',
  });
  const server = createAdminHttpServer({
    unitOfWork: createApiRequestUnitOfWork(pool),
    auth: createIntegrationTestAuthPorts(pool),
    port: options.adminPort,
    artifacts: createApiTransfer(store),
    telemetry: { capability: 'redacted-telemetry', record: () => undefined },
    readiness: async () => {
      const client = await inspect.connect();
      try {
        await client.query('SET ROLE agentdb_owner');
        const row = await client.query<{ mode: string }>(
          "SELECT mode FROM core.recovery_state WHERE state_key = 'singleton'",
        );
        return { dispatchFrozen: row.rows[0]?.mode === 'freeze' };
      } finally {
        client.release();
      }
    },
  });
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
  await server.listen();
  await coordinator.start();
  const base = `http://127.0.0.1:${options.adminPort}`;
  const ownerQuery = async (text: string, values: unknown[] = []) => {
    const client = await inspect.connect();
    try {
      await client.query('SET ROLE agentdb_owner');
      return await client.query(text, values);
    } finally {
      client.release();
    }
  };
  return {
    ids: {},
    post: (path, body, headers) => httpJson(base, 'POST', path, body, headers),
    get: (path, headers) => httpJson(base, 'GET', path, {}, headers),
    ada: (key) => tenantHeaders('https://idp.example', 'ada', options.tenantId ?? '', key),
    ownerQuery,
    async applyRecoveryStartup() {
      await coordinator.stop();
      await server.close();
      if (process.env['AGENTDB_RECOVERY_MODE'] === 'freeze') {
        const { applyStartupRecoveryMode } = await import(
          '../../services/agentdb/src/wiring/recovery-startup.ts'
        );
        await applyStartupRecoveryMode(pool, 'freeze');
      }
      await server.listen();
      await coordinator.start();
    },
    stop: async () => {
      await coordinator.stop().catch(() => undefined);
      await adapters.stop().catch(() => undefined);
      await server.close().catch(() => undefined);
      await pool.end().catch(() => undefined);
      await inspect.end().catch(() => undefined);
      await composeReset({ paths, env }).catch(() => undefined);
    },
  };
}
