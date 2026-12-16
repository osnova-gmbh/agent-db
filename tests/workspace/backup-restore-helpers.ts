import pg from 'pg';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  type SecuritySnapshot,
} from '../../packages/db-core/src/index.ts';
import {
  createApiRequestUnitOfWork,
  createApiQueueDelivery,
  createApiActionReview,
  createApiMailboxQueue,
  createApiInvoiceReviewQueue,
  createCoordinatorActionQueue,
  createCoordinatorTimerQueue,
  createCoordinatorCommandPort,
} from '../../packages/database/src/index.ts';
import {
  createApiTransfer,
  createFilesystemArtifactStore,
  createS3ArtifactStore,
  type ArtifactStoreBackend,
  type ObjectStoreConnectionConfig,
} from '../../packages/artifact-store/src/index.ts';
import { createCoordinator } from '../../services/coordinator/src/main.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import { createAdminHttpServer } from '../../services/api/src/main.ts';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';
import { composePaths, composeQuery, composeUp, composeReset } from '../../scripts/compose.mjs';
import {
  reapplySecurityCatalog,
  restoreArtifactDirectory,
  restoreDump,
  restoreObjectStore,
} from '../../scripts/backup-restore.mjs';
import { httpJson, tenantHeaders } from './publication-stack.helpers.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

type ObjectStoreManifest = {
  bucket: string;
  objects: Array<{ key: string; size: number; sha256: string }>;
};

/** Where the restored stack's artifact bodies come from and go to. */
export type RestoreArtifactSource =
  | {
      readonly backend: 's3';
      readonly objectStore: ObjectStoreConnectionConfig;
      readonly objectStoreManifest: ObjectStoreManifest;
      readonly sourceObjectStore: ObjectStoreConnectionConfig;
    }
  | {
      readonly backend: 'filesystem';
      /** Directory written by backupArtifactDirectory. */
      readonly backupDir: string;
      /** Empty or missing absolute directory that becomes the restored artifact root. */
      readonly targetRoot: string;
    };

function expectDenied(error: unknown): void {
  expect(['42501', '42P01', '3F000']).toContain((error as { code?: string }).code);
}

export async function expectRoleQueryDenied(query: Promise<unknown>): Promise<void> {
  try {
    await query;
    throw new Error('query unexpectedly succeeded');
  } catch (error) {
    if (error instanceof Error && error.message === 'query unexpectedly succeeded') throw error;
    expectDenied(error);
  }
}

export async function startRestoredStack(options: {
  project: string;
  port: number;
  adminPort: number;
  dumpPath: string;
  artifacts: RestoreArtifactSource;
  tenantId?: string;
  referenceSecurityCatalog?: SecuritySnapshot;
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
  apiQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>;
  coordinatorQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>;
  ada: (key: string) => Record<string, string>;
  securityCatalog: SecuritySnapshot;
  store: ArtifactStoreBackend;
  stop: () => Promise<void>;
}> {
  const canary = `CANARY_${options.project}_do_not_print`;
  const apiPassword = `${canary}-api-core`;
  const coordinatorPassword = `${canary}-coord-core`;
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
    AGENTDB_PASSWORD_agentdb_api: apiPassword,
    AGENTDB_PASSWORD_agentdb_coordinator: coordinatorPassword,
    AGENTDB_PASSWORD_agentdb_queue_api: `${canary}-api-queue`,
    AGENTDB_PASSWORD_agentdb_queue_coordinator: `${canary}-coord-queue`,
    AGENTDB_PASSWORD_agentdb_migrator: canary,
    AGENTDB_PASSWORD_agentdb_queue_migrator: canary,
    AGENTDB_RECOVERY_MODE: 'freeze',
  };
  const artifacts = options.artifacts;
  const store =
    artifacts.backend === 's3'
      ? createS3ArtifactStore(artifacts.objectStore)
      : createFilesystemArtifactStore(artifacts.targetRoot);
  await composeReset({ paths, env }).catch(() => undefined);
  await composeUp({ paths, env });
  for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
  for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
  await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
  await restoreDump({ paths, env, dumpPath: options.dumpPath, repoRoot });
  await reapplySecurityCatalog({ paths, env, repoRoot });
  if (artifacts.backend === 's3') {
    await restoreObjectStore(
      artifacts.sourceObjectStore,
      artifacts.objectStore,
      artifacts.objectStoreManifest,
    );
  } else {
    await restoreArtifactDirectory({
      backupDir: artifacts.backupDir,
      targetRoot: artifacts.targetRoot,
    });
  }

  const inspect = new pg.Pool({
    host: '127.0.0.1',
    port: options.port,
    user: 'agentdb_migrator',
    password: canary,
    database: 'agentdb',
    max: 2,
  });
  inspect.on('error', () => undefined);
  const ownerQuery = async (text: string, values: unknown[] = []) => {
    const client = await inspect.connect();
    try {
      await client.query('SET ROLE agentdb_owner');
      return await client.query(text, values);
    } finally {
      client.release();
    }
  };

  const { captureSecurityCatalog, securityCatalogForRestoreCompare } = await import(
    '../../scripts/backup-restore.mjs'
  );
  const securityCatalog = await captureSecurityCatalog((text, values) => ownerQuery(text, values));
  if (options.referenceSecurityCatalog) {
    expect(securityCatalogForRestoreCompare(securityCatalog)).toEqual(
      securityCatalogForRestoreCompare(options.referenceSecurityCatalog),
    );
  }

  await ownerQuery(`SELECT core.enter_recovery_freeze()`);
  const frozen = await ownerQuery(
    "SELECT mode FROM core.recovery_state WHERE state_key = 'singleton'",
  );
  expect(frozen.rows[0]?.['mode']).toBe('freeze');

  const apiPool = new pg.Pool({
    host: '127.0.0.1',
    port: options.port,
    user: 'agentdb_api',
    password: apiPassword,
    database: 'agentdb',
    max: 4,
    options: '-c search_path=core,pg_catalog',
  });
  const coordinatorPool = new pg.Pool({
    host: '127.0.0.1',
    port: options.port,
    user: 'agentdb_coordinator',
    password: coordinatorPassword,
    database: 'agentdb',
    max: 4,
    options: '-c search_path=core,pg_catalog',
  });
  const queuePool = new pg.Pool({
    host: '127.0.0.1',
    port: options.port,
    user: 'agentdb_queue_api',
    password: `${canary}-api-queue`,
    database: 'agentdb',
    max: 4,
  });
  apiPool.on('error', () => undefined);
  coordinatorPool.on('error', () => undefined);
  queuePool.on('error', () => undefined);

  const apiQuery = async (text: string, values: unknown[] = []) => apiPool.query(text, values);
  const coordinatorQuery = async (text: string, values: unknown[] = []) =>
    coordinatorPool.query(text, values);

  const apiIdentity = await apiQuery(
    "SELECT current_user AS role, current_setting('search_path') AS search_path",
  );
  expect(apiIdentity.rows[0]).toMatchObject({
    role: 'agentdb_api',
    search_path: 'core,pg_catalog',
  });
  const coordinatorIdentity = await coordinatorQuery(
    "SELECT current_user AS role, current_setting('search_path') AS search_path",
  );
  expect(coordinatorIdentity.rows[0]).toMatchObject({
    role: 'agentdb_coordinator',
    search_path: 'core,pg_catalog',
  });
  expect(apiPassword).not.toBe(coordinatorPassword);
  await expectRoleQueryDenied(apiQuery('SELECT 1 FROM pgboss.job'));

  const adapters = createPgBossAdapters({
    host: '127.0.0.1',
    port: options.port,
    user: 'agentdb_queue_coordinator',
    password: `${canary}-coord-queue`,
    database: 'agentdb',
  });
  const transactionalQueue = adapters.createTransactionalApiQueue();
  const server = createAdminHttpServer({
    unitOfWork: createApiRequestUnitOfWork(apiPool, {
      queue: transactionalQueue,
      fenceQueueAttempts: true,
    }),
    queueDelivery: createApiQueueDelivery(queuePool, transactionalQueue),
    actionReview: createApiActionReview(queuePool, transactionalQueue),
    mailboxQueue: createApiMailboxQueue(queuePool, transactionalQueue),
    invoiceReviewQueue: createApiInvoiceReviewQueue(queuePool, transactionalQueue),
    auth: createIntegrationTestAuthPorts(apiPool),
    port: options.adminPort,
    artifacts: createApiTransfer(store),
    telemetry: { capability: 'redacted-telemetry', record: () => undefined },
    readiness: async () => {
      const row = await ownerQuery(
        "SELECT mode FROM core.recovery_state WHERE state_key = 'singleton'",
      );
      return { dispatchFrozen: row.rows[0]?.['mode'] === 'freeze' };
    },
  });
  const coordinator = createCoordinator({
    commands: createCoordinatorCommandPort(coordinatorPool),
    actionQueue: createCoordinatorActionQueue(coordinatorPool, transactionalQueue),
    timerQueue: createCoordinatorTimerQueue(coordinatorPool, transactionalQueue),
    queue: adapters.createCoordinatorQueue(),
    artifacts: {
      capability: 'coordinator-artifact-retention',
      deleteClaimed: async () => undefined,
      reconcile: async () => undefined,
      deleteTenantPrefix: async () => ({ deleted: 0 }),
    },
    telemetry: { capability: 'redacted-telemetry', record: () => undefined },
  });

  const readyBeforeStart = await ownerQuery(
    "SELECT mode FROM core.recovery_state WHERE state_key = 'singleton'",
  );
  expect(readyBeforeStart.rows[0]?.['mode']).toBe('freeze');

  await server.listen();
  await coordinator.start();

  const base = `http://127.0.0.1:${options.adminPort}`;
  const ready = await httpJson(base, 'GET', '/ready', {}, {});
  expect(ready.body['dispatchFrozen']).toBe(true);

  return {
    ids: {},
    post: (path, body, headers) => httpJson(base, 'POST', path, body, headers),
    get: (path, headers) => httpJson(base, 'GET', path, {}, headers),
    ada: (key) => tenantHeaders('https://idp.example', 'ada', options.tenantId ?? '', key),
    ownerQuery,
    apiQuery,
    coordinatorQuery,
    securityCatalog,
    store,
    stop: async () => {
      delete process.env['AGENTDB_RECOVERY_MODE'];
      await coordinator.stop().catch(() => undefined);
      await adapters.stop().catch(() => undefined);
      await server.close().catch(() => undefined);
      await apiPool.end().catch(() => undefined);
      await queuePool.end().catch(() => undefined);
      await coordinatorPool.end().catch(() => undefined);
      await inspect.end().catch(() => undefined);
      await store.close?.().catch(() => undefined);
      await composeReset({ paths, env }).catch(() => undefined);
    },
  };
}
