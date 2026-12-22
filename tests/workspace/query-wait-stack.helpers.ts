import type { CoordinatorActionQueuePort } from '@agentdb/application';
import { randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as nextIoTurn } from 'node:timers/promises';
import pg from 'pg';
import { waitForTestPostgresTcp } from './postgres-readiness.helpers.ts';
import { fileURLToPath } from 'node:url';
import {
  createApiTransfer,
  createLocalArtifactStore,
  type LocalArtifactStore,
} from '../../packages/artifact-store/src/index.ts';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  bootstrapLocalTestAdmin,
  createApiRequestUnitOfWork,
  createApiQueueDelivery,
  createCoordinatorCommandPort,
} from '../../packages/database/src/index.ts';
import { withTenantGucTransaction } from '../../packages/database/src/signals.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import { createCoordinator } from '../../services/coordinator/src/main.ts';
import { createPgMaintenanceSweepBackend } from '../../services/agentdb/src/wiring/maintenance-sweep-backend.ts';
import type {
  ApiArtifactTransferPort,
  ApiMessagingPort,
} from '../../packages/application/src/index.ts';
import { createAdminHttpServer } from '../../services/api/src/main.ts';
import { authenticationRequired } from '@agentdb/deployment/auth';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';
import {
  composePaths,
  composeQuery,
  composeReset,
  dockerBin,
  readComposeEnv,
  composeStopService,
  composeUp,
  runCommand,
} from '../../scripts/compose.mjs';
import type { TelemetryPort } from '../../packages/application/src/index.ts';
import {
  httpJson,
  httpPutContent,
  tenantHeaders,
  workerHeaders,
  attemptWorkerHeaders,
  platformHeaders,
} from './publication-stack.helpers.ts';
import { seedPublication } from './query-wait.seed.ts';
import { acquirePilotDatabase, pilotPhase } from './postgres-baseline.context.ts';
import {
  acquireCoreMigrationLock,
  applyPending,
  discoverCoreMigrations,
  ensureLedger,
} from '../../packages/db-core/src/migration/index.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

export type QueryWaitStack = Awaited<ReturnType<typeof startQueryWaitStack>>;

export function isOwnedColdGovernance(project: string, port: number): boolean {
  return (
    /^invoice-governance-owned-[0-9a-f]{32}$/.test(project) &&
    Number.isInteger(port) &&
    port >= 1024 &&
    port <= 65535 &&
    ![55539, 55591].includes(port)
  );
}

export async function startQueryWaitStack(options: {
  project: string;
  port: number;
  adminPort: number;
  artifacts?: ApiArtifactTransferPort;
  store?: LocalArtifactStore;
  telemetry?: TelemetryPort;
  queueBacked?: boolean;
  isolatedDatabase?: string;
  historicalMigrationCeiling?: 167 | 199 | 200;
  legacyDefaultPoolId?: () => string | undefined;
  /** Serves the message routes through the host factory (queue pool, queue, core read pool). */
  messaging?: (
    queuePool: pg.Pool,
    queue: ReturnType<ReturnType<typeof createPgBossAdapters>['createTransactionalApiQueue']>,
    readPool: pg.Pool,
  ) => ApiMessagingPort;
}): Promise<{
  ids: Record<string, string>;
  apiConnection: pg.ClientConfig;
  apiBaseUrl: () => string;
  post: (
    path: string,
    body: unknown,
    headers: Record<string, string>,
  ) => Promise<{ status: number; body: Record<string, unknown> }>;
  get: (
    path: string,
    headers: Record<string, string>,
  ) => Promise<{ status: number; body: Record<string, unknown> }>;
  putContent: (
    path: string,
    body: string | Buffer,
    headers: Record<string, string>,
  ) => Promise<{ status: number; body: Record<string, unknown> }>;
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>;
  coordinatorQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>;
  queueFixtureQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>;
  actionQueue?: CoordinatorActionQueuePort;
  ada: (key: string) => Record<string, string>;
  bev: (key: string) => Record<string, string>;
  approver: (key: string) => Record<string, string>;
  scanner: (key: string) => Record<string, string>;
  mailboxAdmin: (key: string) => Record<string, string>;
  worker: (subject: string, key: string) => Record<string, string>;
  workerAttempt: (attemptToken: string, key: string, subject?: string) => Record<string, string>;
  stop: () => Promise<void>;
  publishPending: () => Promise<number>;
  admitFixtureDispatch: (dispatchId: string) => Promise<void>;
  withOnlyFixtureDispatch: <T>(dispatchId: string, claim: () => Promise<T>) => Promise<T>;
  expireFixtureAttempt: (attemptId: string) => Promise<void>;
  tenantCommand: (
    principalId: string,
    tenantId: string,
    name: string,
    input: object,
  ) => Promise<unknown>;
  restartApi: () => Promise<void>;
  restartCoordinator: () => Promise<void>;
  restartPostgres: () => Promise<void>;
}> {
  // Worker flows claim from core.queue through the queue delivery routes.
  const queueBacked = options.queueBacked ?? true;
  const pilot = await acquirePilotDatabase();
  if (pilot && options.historicalMigrationCeiling !== undefined) {
    await pilot.close();
    throw new Error('Historical migration fixtures cannot use the migrated baseline');
  }
  if (pilot) {
    options = { ...options, port: pilot.port };
    delete options.isolatedDatabase;
  }
  const database = pilot?.database ?? options.isolatedDatabase ?? 'agentdb';
  const ownedColdGovernance = !pilot && isOwnedColdGovernance(options.project, options.port);
  const ownedHistoricalInvoice =
    !pilot &&
    options.historicalMigrationCeiling === 200 &&
    options.isolatedDatabase === undefined &&
    /^invoice-module-compat-[0-9a-f]{32}$/.test(options.project) &&
    Number.isInteger(options.port) &&
    options.port >= 1024 &&
    options.port <= 65535 &&
    ![55539, 55591].includes(options.port);
  if (
    options.historicalMigrationCeiling !== undefined &&
    options.isolatedDatabase === undefined &&
    !ownedHistoricalInvoice
  )
    throw new Error('Historical migration fixtures require an owned database');
  if (
    options.isolatedDatabase !== undefined &&
    ((!ownedColdGovernance &&
      (options.project !== 'invoice-governance-tests' || options.port !== 55539)) ||
      !/^invoice_governance_[a-z0-9_]{1,80}$/.test(database))
  )
    throw new Error('Isolated governance fixture boundary is invalid');
  const canary = pilot?.rolePassword ?? `CANARY_${options.project}_do_not_print`;
  const paths = composePaths(repoRoot);
  const env = {
    ...process.env,
    // This shared, task-owned governance container already has its dedicated
    // network. Broad-suite overrides must not recreate it between random DBs.
    ...(options.isolatedDatabase && !ownedColdGovernance
      ? { AGENTDB_TEST_COMPOSE_OVERRIDE_FILE: '' }
      : {}),
    [ROLE_CANARY_ENV]: canary,
    AGENTDB_COMPOSE_PROJECT: options.project,
    POSTGRES_HOST_PORT: String(options.port),
    AGENTDB_PG_VOLUME: `${options.project}_pg`,
    AGENTDB_PG_NETWORK: `${options.project}_net`,
    AGENTDB_WORKER_CREDENTIAL: 'worker-secret',
    AGENTDB_PROVIDER_CALLBACK_SECRET: 'callback-secret',
  };
  type RuntimeResource =
    | 'coordinator'
    | 'adapters'
    | 'server'
    | 'pool'
    | 'coordinatorPool'
    | 'queuePool'
    | 'messagePool'
    | 'messageCorePool'
    | 'inspect';
  const runtimeCleanup: Partial<Record<RuntimeResource, () => Promise<void>>> = {};
  let coldStarted = false;
  let isolatedDatabaseCreated = false;
  let ownedProjectWasAbsent = false;
  const stop = async (): Promise<void> => {
    for (const resource of [
      'coordinator',
      'adapters',
      'server',
      'pool',
      'coordinatorPool',
      'queuePool',
      'messagePool',
      'messageCorePool',
      'inspect',
    ] as const) {
      await runtimeCleanup[resource]?.().catch(() => undefined);
    }
    if (pilot) await pilot.close();
    else if (coldStarted) {
      if (ownedColdGovernance && ownedProjectWasAbsent) {
        await composeReset({ paths, env });
      } else if (options.isolatedDatabase !== undefined) {
        if (isolatedDatabaseCreated)
          await composeQuery(`DROP DATABASE "${database}" WITH (FORCE)`, { paths, env });
      } else await composeReset({ paths, env }).catch(() => undefined);
    }
  };
  try {
    const pool = new pg.Pool({
      host: '127.0.0.1',
      port: options.port,
      user: 'agentdb_api',
      password: canary,
      database,
      max: 8,
    });
    runtimeCleanup.pool = () => pool.end();
    const coordinatorPool = new pg.Pool({
      host: '127.0.0.1',
      port: options.port,
      user: 'agentdb_coordinator',
      password: canary,
      database,
      max: 8,
    });
    runtimeCleanup.coordinatorPool = () => coordinatorPool.end();
    const queuePool = new pg.Pool({
      host: '127.0.0.1',
      port: options.port,
      user: 'agentdb_queue_api',
      password: canary,
      database,
      max: 8,
    });
    runtimeCleanup.queuePool = () => queuePool.end();
    // The message host requires a bounded connection wait on its queue API pool and on the
    // core API pool its shared outbox writes through, as the runtime pools have.
    const messagePool = options.messaging
      ? new pg.Pool({
          host: '127.0.0.1',
          port: options.port,
          user: 'agentdb_queue_api',
          password: canary,
          database,
          max: 4,
          connectionTimeoutMillis: 10_000,
        })
      : undefined;
    if (messagePool) runtimeCleanup.messagePool = () => messagePool.end();
    const messageCorePool = options.messaging
      ? new pg.Pool({
          host: '127.0.0.1',
          port: options.port,
          user: 'agentdb_api',
          password: canary,
          database,
          max: 4,
          connectionTimeoutMillis: 10_000,
        })
      : undefined;
    if (messageCorePool) runtimeCleanup.messageCorePool = () => messageCorePool.end();
    const inspect = new pg.Pool({
      host: '127.0.0.1',
      port: options.port,
      user: 'agentdb_migrator',
      password: canary,
      database,
      max: 2,
    });
    runtimeCleanup.inspect = () => inspect.end();
    const ownerQuery = (text: string, values: unknown[] = []) =>
      withTenantGucTransaction(inspect, { scope: 'platform' }, async (client) => {
        await client.query('SET LOCAL ROLE agentdb_owner');
        return client.query(text, values);
      });
    pool.on('error', () => undefined);
    coordinatorPool.on('error', () => undefined);
    queuePool.on('error', () => undefined);
    inspect.on('error', () => undefined);
    const adapters = createPgBossAdapters({
      host: '127.0.0.1',
      port: options.port,
      user: 'agentdb_queue_coordinator',
      password: canary,
      database,
    });
    runtimeCleanup.adapters = () => adapters.stop();
    const transactionalQueue = adapters.createTransactionalApiQueue();
    // The pg-boss action queue adapter is deleted with the v1 queue (CONTEXT §3.4).
    const actionQueue: CoordinatorActionQueuePort | undefined = undefined;
    const telemetry = options.telemetry ?? {
      capability: 'redacted-telemetry',
      record: () => undefined,
    };
    const store =
      options.store ??
      (options.artifacts
        ? undefined
        : await createLocalArtifactStore(await mkdtemp(join(tmpdir(), 'agentdb-query-wait-'))));
    const artifacts = options.artifacts ?? (store ? createApiTransfer(store) : undefined);
    const ids: Record<string, string> = {};
    const auth = createIntegrationTestAuthPorts(pool);
    // Test credentials identify principals. Resolve the one live enrollment on
    // every request so replacement and revocation also apply after an API restart.
    const fixtureWorker = auth.poolWorkerCredential;
    const server = createAdminHttpServer({
      unitOfWork: createApiRequestUnitOfWork(pool, queueBacked ? { fenceQueueAttempts: true } : {}),
      // Admission, claims and settlement of core.queue rows are agentdb_api commands.
      ...(queueBacked
        ? { queueDelivery: createApiQueueDelivery(pool, options.legacyDefaultPoolId) }
        : {}),
      ...(messagePool && messageCorePool && options.messaging
        ? { messaging: options.messaging(messagePool, transactionalQueue, messageCorePool) }
        : {}),
      auth: {
        ...auth,
        poolWorkerCredential: {
          capability: 'pool-worker-credential',
          async verify(input) {
            const verified = await fixtureWorker.verify(input);
            if (options.historicalMigrationCeiling !== undefined) return verified;
            const enrollment = await ownerQuery(
              `SELECT w.tenant_id,w.worker_id,w.pool_id FROM core.pool_workers w
                JOIN core.deployment_pools p USING(tenant_id,pool_id)
                JOIN core.tenants t USING(tenant_id)
                JOIN core.principals a ON a.principal_id=w.principal_id
                WHERE w.principal_id=$1 AND w.status='active' AND w.revoked_at IS NULL
                  AND a.status='active' AND p.lifecycle='active' AND t.lifecycle='active'
                  AND core.pool_accepts_worker(w.tenant_id,w.pool_id)`,
              [verified.workerPrincipalId],
            );
            if (enrollment.rows.length !== 1)
              throw authenticationRequired('missing or ambiguous fixture enrollment');
            const row = enrollment.rows[0]!;
            return {
              ...verified,
              binding: { tenantId: row.tenant_id, workerId: row.worker_id, poolId: row.pool_id },
            };
          },
        },
      },
      port: pilot ? 0 : options.adminPort,
      ...(artifacts ? { artifacts } : {}),
      telemetry,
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
    runtimeCleanup.server = () => server.close();
    let base = `http://127.0.0.1:${options.adminPort}`;
    const listenApi = async (): Promise<void> => {
      await server.listen();
      const address = server.address();
      if (!address) throw new Error('Fixture API did not bind a loopback endpoint');
      base = address;
    };
    const sweep = createPgMaintenanceSweepBackend(coordinatorPool);
    const coordinator = createCoordinator({
      commands: createCoordinatorCommandPort(coordinatorPool),
      ...(actionQueue ? { actionQueue } : {}),
      sweep,
      artifacts: {
        capability: 'coordinator-artifact-retention',
        deleteClaimed: async () => undefined,
        reconcile: async () => undefined,
        deleteTenantPrefix: async () => ({ deleted: 0 }),
      },
      telemetry,
    });
    runtimeCleanup.coordinator = () => coordinator.stop();
    if (!pilot) {
      if (ownedColdGovernance) {
        const priorContainers = await runCommand(
          dockerBin(env),
          ['ps', '-aq', '--filter', `label=com.docker.compose.project=${options.project}`],
          { env },
        );
        const priorVolumes = await runCommand(
          dockerBin(env),
          ['volume', 'ls', '-q', '--filter', `name=^${env.AGENTDB_PG_VOLUME}$`],
          { env },
        );
        if (priorContainers.stdout.trim() || priorVolumes.stdout.trim())
          throw new Error('Owned cold governance resources must be absent before startup');
        ownedProjectWasAbsent = true;
      }
      coldStarted = true;
      if (options.isolatedDatabase === undefined)
        await composeReset({ paths, env }).catch(() => undefined);
      await pilotPhase('cold-startup', async () => {
        await composeUp({ paths, env });
      });
      const bootstrapValues: Record<string, string> = {};
      for (const [key, value] of Object.entries(readComposeEnv(paths))) {
        if (typeof value !== 'string')
          throw new Error('Invalid fixture bootstrap environment value');
        bootstrapValues[key] = value;
      }
      // Each fixture statement retains its own connection and autocommit.
      // Avoid Docker preflight/exec processes per statement after healthy startup.
      const bootstrap = async (sql: string, targetDatabase = database) => {
        const client = new pg.Client({
          host: '127.0.0.1',
          port: options.port,
          user: bootstrapValues['POSTGRES_USER'] || 'agentdb_local',
          password: bootstrapValues['POSTGRES_PASSWORD'],
          database: targetDatabase,
        });
        try {
          await client.connect();
          return await client.query(
            sql.replaceAll('DATABASE agentdb', `DATABASE "${targetDatabase}"`),
          );
        } finally {
          await client.end();
        }
      };
      const adminDatabase = bootstrapValues['POSTGRES_DB'] || 'agentdb';
      await pilotPhase('cold-tcp-readiness', () =>
        waitForTestPostgresTcp({
          host: '127.0.0.1',
          port: options.port,
          database: adminDatabase,
          user: bootstrapValues['POSTGRES_USER'] || 'agentdb_local',
          password: bootstrapValues['POSTGRES_PASSWORD'],
        }),
      );
      await pilotPhase('cold-roles', async () => {
        for (const sql of provisionRoleStatements(env)) await bootstrap(sql, adminDatabase);
      });
      if (options.isolatedDatabase !== undefined) {
        await bootstrap(`CREATE DATABASE "${database}"`, adminDatabase);
        isolatedDatabaseCreated = true;
      }
      await pilotPhase('cold-hardening', async () => {
        for (const sql of databaseHardenStatements()) await bootstrap(sql);
      });
      await bootstrap('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      const migrationConfig = {
        host: '127.0.0.1',
        port: options.port,
        user: 'agentdb_migrator',
        password: canary,
        database,
      };
      if (options.historicalMigrationCeiling === undefined) {
        await pilotPhase('cold-migrations', async () => {
          await runCoreMigrations(repoRoot, migrationConfig, { mode: 'up' });
        });
      } else {
        if (
          (options.isolatedDatabase === undefined && !ownedHistoricalInvoice) ||
          ![167, 199, 200].includes(options.historicalMigrationCeiling)
        )
          throw new Error('Historical migration fixtures require a new isolated database');
        const lock = await acquireCoreMigrationLock(migrationConfig);
        try {
          await lock.client.query('SET ROLE agentdb_owner');
          await ensureLedger(lock.client);
          await applyPending(
            lock.client,
            discoverCoreMigrations(repoRoot).filter(
              (m) => m.version <= String(options.historicalMigrationCeiling!),
            ),
          );
        } finally {
          await lock.release();
        }
      }
      for (const sql of queueInstallPreludeStatements()) await bootstrap(sql);
      await installQueueSchema({
        host: '127.0.0.1',
        port: options.port,
        database,
        user: 'agentdb_queue_migrator',
        password: canary,
      });
      for (const sql of queueOwnershipAndGrantStatements()) await bootstrap(sql);
    }
    if (options.historicalMigrationCeiling === undefined) {
      // Match the packaged test-mode API before the first authenticated seed request.
      await bootstrapLocalTestAdmin(pool);
    }
    await listenApi();
    // Existing fixture callers model a worker pinned to the seeded pool.
    // The explicit negative tests use httpJson directly to send an empty body.
    const post = (path: string, body: unknown, headers: Record<string, string>) =>
      httpJson(
        base,
        'POST',
        path,
        path === '/v1/worker/claims' &&
          body !== null &&
          typeof body === 'object' &&
          !Array.isArray(body) &&
          Object.keys(body).length === 0
          ? { poolId: ids.pool }
          : body,
        headers,
      );
    const get = (path: string, headers: Record<string, string>) =>
      httpJson(base, 'GET', path, {}, headers);
    const putContent = (path: string, body: string | Buffer, headers: Record<string, string>) =>
      httpPutContent(base, path, body, headers);
    await seedPublication(post, ids);
    if (queueBacked) {
      const principal = await post(
        '/v1/admin/principals/resolve',
        {
          issuer: 'https://idp.example',
          subject: 'a2-approver',
          kind: 'service',
          displayName: 'Separate action approver',
        },
        platformHeaders(`query-wait-approver-${randomUUID()}`),
      );
      if (principal.status !== 200) throw new Error('approver principal setup failed');
      ids.approver = String(principal.body['principalId']);
      const membership = await post(
        '/v1/admin/memberships',
        {
          tenantId: ids.tenantA,
          principalId: ids.approver,
          role: 'member',
        },
        platformHeaders(`query-wait-approver-member-${randomUUID()}`),
      );
      if (membership.status !== 201) throw new Error('approver membership setup failed');
      await ownerQuery(
        `INSERT INTO core.capability_grants
        (tenant_id,grant_id,principal_id,capability,scope)
        VALUES($1,gen_random_uuid(),$2,'action.approve','{}'::jsonb)`,
        [ids.tenantA, ids.approver],
      );
      for (const [subject, role] of [
        ['a2-scanner', 'member'],
        ['a2-mailbox-admin', 'tenant_admin'],
      ] as const) {
        const resolved = await post(
          '/v1/admin/principals/resolve',
          {
            issuer: 'https://idp.example',
            subject,
            kind: 'service',
            displayName: subject,
          },
          platformHeaders(`query-wait-${subject}-${randomUUID()}`),
        );
        if (resolved.status !== 200) throw new Error(`${subject} principal setup failed`);
        ids[subject] = String(resolved.body['principalId']);
        const membership = await post(
          '/v1/admin/memberships',
          { tenantId: ids.tenantA, principalId: ids[subject], role },
          platformHeaders(`query-wait-${subject}-member-${randomUUID()}`),
        );
        if (membership.status !== 201) throw new Error(`${subject} membership setup failed`);
      }
      await ownerQuery(
        `INSERT INTO core.capability_grants
        (tenant_id,grant_id,principal_id,capability,scope)
        VALUES($1,gen_random_uuid(),$2,'discovery.scan','{}'::jsonb)`,
        [ids.tenantA, ids['a2-scanner']],
      );
    }
    const { tenantA, tenantB, ada, bev } = ids;
    if (!tenantA || !tenantB || !ada || !bev)
      throw new Error('Query-wait fixture is missing seeded tenant or principal identities');
    return {
      apiConnection: {
        host: '127.0.0.1',
        port: options.port,
        database,
        user: 'agentdb_api',
        password: canary,
      },
      apiBaseUrl: (): string => base,
      ids,
      ...(actionQueue ? { actionQueue } : {}),
      post,
      get,
      putContent,
      ada: (key) => tenantHeaders('https://idp.example', 'ada', tenantA, key),
      bev: (key) => tenantHeaders('https://idp.example', 'bev', tenantB, key),
      approver: (key) => tenantHeaders('https://idp.example', 'a2-approver', tenantA, key),
      scanner: (key) => tenantHeaders('https://idp.example', 'a2-scanner', tenantA, key),
      mailboxAdmin: (key) => tenantHeaders('https://idp.example', 'a2-mailbox-admin', tenantA, key),
      worker: (subject, key) => workerHeaders('agentdb.local', subject, key),
      workerAttempt: (attemptToken, key, subject) =>
        attemptWorkerHeaders(String(attemptToken), key, subject),
      // Admission and continuations insert ready core.queue rows in their own transaction:
      // nothing waits to be published.
      publishPending: async () => 0,
      async admitFixtureDispatch(dispatchId) {
        // Several lineage tests create work directly with owner SQL. A ready core.queue row
        // is claimable as soon as it commits; only its presence is checked here.
        const selected = await ownerQuery(
          'SELECT tenant_id FROM core.queue WHERE item_id=$1::uuid',
          [dispatchId],
        );
        if (!selected.rows[0]?.['tenant_id'])
          throw new Error(`fixture dispatch ${dispatchId} is absent`);
      },
      async withOnlyFixtureDispatch(dispatchId, claim) {
        // Worker claims are deliberately untargeted. Older integration cases
        // often leave other ready rows of this tenant in the queue; temporarily
        // defer them so the case exercises its own admitted dispatch.
        const deferred = await ownerQuery(
          `WITH target AS (
             SELECT tenant_id FROM core.queue WHERE item_id=$1::uuid
           ), other AS (
             SELECT q.tenant_id,q.item_id,q.available_at FROM core.queue q JOIN target USING(tenant_id)
              WHERE q.item_id<>$1::uuid AND q.state='ready' FOR UPDATE OF q
           )
           UPDATE core.queue q SET available_at=clock_timestamp()+interval '1 day'
             FROM other o WHERE q.tenant_id=o.tenant_id AND q.item_id=o.item_id
           RETURNING o.tenant_id,o.item_id,o.available_at`,
          [dispatchId],
        );
        try {
          return await claim();
        } finally {
          for (const row of deferred.rows) {
            await ownerQuery(
              `UPDATE core.queue SET available_at=$3::timestamptz
                WHERE tenant_id=$1::uuid AND item_id=$2::uuid AND state='ready'`,
              [row['tenant_id'], row['item_id'], row['available_at']],
            );
          }
        }
      },
      async expireFixtureAttempt(attemptId) {
        // Lets the attempt's lease lapse and runs the coordinator's expired-lease sweep step:
        // the row returns to ready at once (with its verified crash resume) or is dead-lettered.
        const expired = await ownerQuery(
          `UPDATE core.work_attempts SET lease_expires_at=clock_timestamp()-interval '1 second'
            WHERE attempt_id=$1::uuid AND lifecycle='active' RETURNING attempt_id`,
          [attemptId],
        );
        if (expired.rowCount !== 1)
          throw new Error(`fixture attempt ${attemptId} has no active lease`);
        await sweep.runStep('sweep_expired_leases', 1000);
      },
      tenantCommand: (principalId, tenantId, name, input) =>
        createApiRequestUnitOfWork(pool, queueBacked ? { fenceQueueAttempts: true } : {}).run(
          {
            scope: 'tenant',
            tenantId,
            principalId,
            requestId: randomUUID(),
            correlationId: randomUUID(),
          },
          (scope) =>
            scope.commands.execute({
              name,
              input: { idempotencyKey: randomUUID(), ...input },
            }),
        ),
      async restartApi() {
        await server.close();
        // Let the fixture client's idle sockets observe shutdown before rebinding.
        // Mutating requests and their assertions remain single-attempt.
        await nextIoTurn();
        await listenApi();
      },
      async restartCoordinator() {
        await coordinator.stop();
        await coordinator.start();
      },
      async restartPostgres() {
        if (pilot) throw new Error('PostgreSQL restart proofs require a dedicated cold fixture');
        if (options.isolatedDatabase !== undefined)
          throw new Error('Shared governance PostgreSQL cannot be restarted by one fixture');
        await coordinator.stop().catch(() => undefined);
        await adapters.stop().catch(() => undefined);
        await composeStopService('postgres', { paths, env });
        await composeUp({ paths, env });
        for (let attempt = 0; attempt < 40; attempt += 1) {
          try {
            await pool.query('SELECT 1');
            await inspect.query('SELECT 1');
            await coordinator.start();
            return;
          } catch {
            await new Promise((resolve) => setTimeout(resolve, 500));
          }
        }
        throw new Error('postgres did not accept connections after restart');
      },
      ownerQuery,
      async coordinatorQuery(text, values = []) {
        const client = await coordinatorPool.connect();
        try {
          return await client.query(text, values);
        } finally {
          client.release();
        }
      },
      async queueFixtureQuery(text, values = []) {
        const client = await coordinatorPool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL ROLE agentdb_queue_coordinator');
          const result = await client.query(text, values);
          await client.query('COMMIT');
          return result;
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw error;
        } finally {
          client.release();
        }
      },
      stop,
    };
  } catch (error) {
    try {
      await stop();
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        'Query-wait fixture setup and cleanup failed',
      );
    }
    throw error;
  }
}
