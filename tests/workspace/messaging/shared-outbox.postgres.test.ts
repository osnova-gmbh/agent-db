import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiTransactionalQueuePort, RequestIdentity } from '@agentdb/application';
import { createExternalMessageBackend } from '@agentdb/database';
import { RELEASE_MANIFEST } from '../../../packages/platform-runtime/src/release-manifest.ts';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../../packages/db-core/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../../packages/queue-boundary/src/install.ts';
import {
  COMPLETED_JOB_RETENTION_SECONDS,
  createPgBossAdapters,
} from '../../../packages/queue-pgboss/src/index.ts';
import { composePaths, composeQuery, composeReset, composeUp } from '../../../scripts/compose.mjs';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const paths = composePaths(repoRoot);
const CANARY = 'CANARY_shared_outbox_do_not_print';
const PORT = 55441;
const DESTINATION_PIN = 'b'.repeat(64);

function isolatedEnv() {
  return {
    ...process.env,
    [ROLE_CANARY_ENV]: CANARY,
    AGENTDB_COMPOSE_PROJECT: 'agentdb-shared-outbox',
    POSTGRES_HOST_PORT: String(PORT),
    AGENTDB_PG_VOLUME: 'agentdb_shared_outbox_pg',
    AGENTDB_PG_NETWORK: 'agentdb_shared_outbox_net',
  };
}

function makePool(user: string, max = 20): pg.Pool {
  return new pg.Pool({
    host: '127.0.0.1',
    port: PORT,
    user,
    password: CANARY,
    database: 'agentdb',
    max,
    connectionTimeoutMillis: 10_000,
  });
}

function extractPlanNodes(node: Record<string, unknown>, acc: Record<string, unknown>[] = []) {
  acc.push(node);
  const children = node['Plans'];
  if (Array.isArray(children)) {
    for (const child of children) {
      if (child && typeof child === 'object') {
        extractPlanNodes(child as Record<string, unknown>, acc);
      }
    }
  }
  return acc;
}

describe('shared cross-caller outbox messaging and 15-minute pg-boss retention (PG17)', () => {
  const env = isolatedEnv();
  let apiPool: pg.Pool;
  let queueApiPool: pg.Pool;
  let outboxPool: pg.Pool;
  let tenantA: string;
  let tenantB: string;
  let callers: RequestIdentity[];
  let workerPrincipalId: string;

  beforeAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
    await composeUp({ paths, env });
    for (const sql of provisionRoleStatements(env)) {
      await composeQuery(sql, { paths, env });
    }
    for (const sql of databaseHardenStatements()) {
      await composeQuery(sql, { paths, env });
    }
    const migrated = await runCoreMigrations(
      repoRoot,
      {
        host: '127.0.0.1',
        port: PORT,
        user: 'agentdb_migrator',
        password: CANARY,
        database: 'agentdb',
      },
      { mode: 'up' },
    );
    expect(migrated.applied.map((row) => row.identity)).toEqual(RELEASE_MANIFEST.core.migrations);

    for (const sql of queueInstallPreludeStatements()) {
      await composeQuery(sql, { paths, env });
    }
    const installed = await installQueueSchema({
      host: '127.0.0.1',
      port: PORT,
      user: 'agentdb_queue_migrator',
      password: CANARY,
      database: 'agentdb',
    });
    expect(installed.schemaVersion).toBe(37);
    for (const sql of queueOwnershipAndGrantStatements()) {
      await composeQuery(sql, { paths, env });
    }

    apiPool = makePool('agentdb_api', 24);
    queueApiPool = makePool('agentdb_queue_api', 8);
    // The message host's role: the outbox writes only through its core.outbox_* commands.
    outboxPool = makePool('agentdb_queue_api', 24);

    // Seed two tenants and 50 distinct caller principals + 1 delivery worker principal.
    // The runtime roles cannot write tenants or principals directly; the migrator seeds them.
    const seedPool = makePool('agentdb_migrator', 1);
    const seed = await seedPool.connect();
    try {
      await seed.query('BEGIN');
      await seed.query("SELECT set_config('agentdb.scope', 'platform', true)");
      const tA = await seed.query<{ tenant_id: string }>(
        `INSERT INTO core.tenants (slug, display_name) VALUES ('outbox-a', 'Outbox Tenant A') RETURNING tenant_id`,
      );
      const tB = await seed.query<{ tenant_id: string }>(
        `INSERT INTO core.tenants (slug, display_name) VALUES ('outbox-b', 'Outbox Tenant B') RETURNING tenant_id`,
      );
      tenantA = tA.rows[0]!.tenant_id;
      tenantB = tB.rows[0]!.tenant_id;

      const workerRow = await seed.query<{ principal_id: string }>(
        `INSERT INTO core.principals (kind, display_name) VALUES ('service', 'Outbox Delivery Worker') RETURNING principal_id`,
      );
      workerPrincipalId = workerRow.rows[0]!.principal_id;

      const principalRows = await seed.query<{ principal_id: string }>(
        `INSERT INTO core.principals (kind, display_name)
         SELECT 'agent', 'Caller ' || gs::text
         FROM generate_series(1, 50) AS gs
         RETURNING principal_id`,
      );
      callers = principalRows.rows.map((row, index) => ({
        scope: 'tenant' as const,
        tenantId: index < 35 ? tenantA : tenantB,
        principalId: row.principal_id,
        requestId: randomUUID(),
        correlationId: randomUUID(),
      }));
      // Every caller is an active member holding the recipient's send and read grants, which
      // outbox admission requires of each caller in the batch.
      await seed.query(
        `INSERT INTO core.memberships (tenant_id, principal_id, role_name)
         SELECT t, p, 'member' FROM unnest($1::uuid[], $2::uuid[]) AS c(t, p)`,
        [callers.map((c) => c.tenantId), callers.map((c) => c.principalId)],
      );
      await seed.query(
        `INSERT INTO core.capability_grants (tenant_id, principal_id, capability, scope)
         SELECT t, p, a, '{"recipientId":"partner-peer"}'::jsonb
         FROM unnest($1::uuid[], $2::uuid[]) AS c(t, p)
         CROSS JOIN unnest(ARRAY['messages.send', 'messages.read']) AS a`,
        [callers.map((c) => c.tenantId), callers.map((c) => c.principalId)],
      );
      await seed.query('COMMIT');
    } catch (error) {
      await seed.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      seed.release();
      await seedPool.end();
    }
  }, 180_000);

  afterAll(async () => {
    await apiPool?.end().catch(() => undefined);
    await queueApiPool?.end().catch(() => undefined);
    await outboxPool?.end().catch(() => undefined);
    await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('coalesces 50 concurrent callers into batched inserts and delivers every message exactly once via FOR UPDATE SKIP LOCKED without FOR SHARE locks or pg-boss', async () => {
    const insertBatchSizes: number[] = [];
    const observedSql: string[] = [];

    // Instrument pool queries without changing PostgreSQL execution (wrap each pooled client once).
    const instrumentedClients = new WeakSet<object>();
    const instrumentedPool = new Proxy(outboxPool, {
      get(target, prop, receiver) {
        if (prop === 'connect') {
          return async () => {
            const client = await target.connect();
            if (!instrumentedClients.has(client)) {
              instrumentedClients.add(client);
              const originalQuery = client.query.bind(client);
              client.query = ((...args: unknown[]) => {
                const first = args[0];
                const text =
                  typeof first === 'string'
                    ? first
                    : typeof first === 'object' && first !== null && 'text' in first
                      ? String((first as { text: unknown }).text)
                      : '';
                const values =
                  typeof first === 'string'
                    ? (args[1] as unknown[] | undefined)
                    : typeof first === 'object' && first !== null && 'values' in first
                      ? ((first as { values?: unknown[] }).values ?? undefined)
                      : undefined;
                observedSql.push(text);
                if (text.includes('core.outbox_admit_pending(')) {
                  const tenants = Array.isArray(values?.[0]) ? values[0] : [];
                  insertBatchSizes.push(tenants.length);
                }
                return (originalQuery as (...q: unknown[]) => unknown)(...args);
              }) as typeof client.query;
            }
            return client;
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    // Outbound message admission and delivery must bypass pg-boss completely.
    const forbiddenQueue = new Proxy(
      {},
      {
        get(_target, prop) {
          throw new Error(`pg-boss must not be used for outbound messaging: ${String(prop)}`);
        },
      },
    ) as ApiTransactionalQueuePort;

    const delivered: { tenantId?: string; principalId: string; messageId: string }[] = [];
    const backend = createExternalMessageBackend(
      instrumentedPool,
      forbiddenQueue,
      [
        {
          id: 'partner-peer',
          destinationId: DESTINATION_PIN,
          operations: ['notify.v1'],
          validate: (input) => input,
          acceptOrInspect: async (identity, intent) => {
            delivered.push({
              ...(identity.tenantId ? { tenantId: identity.tenantId } : {}),
              principalId: identity.principalId,
              messageId: intent.messageId,
            });
            return { state: 'completed', acceptedBy: 'partner-peer', messageId: intent.messageId };
          },
        },
      ],
      {
        maxConcurrentAdmissions: 512,
        admissionTimeoutMs: 15_000,
        retryLimit: 2,
        retryDelaySeconds: 1,
        timeoutMs: 5_000,
        maxTtlSeconds: 300,
        retentionSeconds: 600,
        maxPayloadBytes: 65_536,
        maxPending: 100,
      },
    );

    const expiresAt = new Date(Date.now() + 120_000).toISOString();

    // Wave 1: 50 concurrent callers each send 1 message simultaneously across 2 tenants.
    const wave1 = await Promise.all(
      callers.map((caller, index) =>
        backend.accept(caller, {
          recipientId: 'partner-peer',
          messageId: `w1-caller-${index}`,
          operation: 'notify.v1',
          input: { wave: 1, caller: index },
          expiresAt,
        }),
      ),
    );
    expect(wave1).toHaveLength(50);
    expect(new Set(wave1.map((t) => t.taskId)).size).toBe(50);
    const wave1Batches = [...insertBatchSizes];
    // 50 concurrent callers must coalesce into far fewer than 50 transactions.
    expect(wave1Batches.length).toBeGreaterThanOrEqual(1);
    expect(wave1Batches.length).toBeLessThanOrEqual(4);
    expect(wave1Batches.reduce((sum, n) => sum + n, 0)).toBe(50);

    // Wave 2: 50 concurrent callers x 4 messages = 200 messages (tests 128-row batch cap).
    insertBatchSizes.length = 0;
    const wave2 = await Promise.all(
      callers.flatMap((caller, c) =>
        Array.from({ length: 4 }, (_, m) =>
          backend.accept(caller, {
            recipientId: 'partner-peer',
            messageId: `w2-caller-${c}-msg-${m}`,
            operation: 'notify.v1',
            input: { wave: 2, caller: c, msg: m },
            expiresAt,
          }),
        ),
      ),
    );
    expect(wave2).toHaveLength(200);
    expect(new Set(wave2.map((t) => t.taskId)).size).toBe(200);
    expect(Math.max(...insertBatchSizes)).toBeLessThanOrEqual(128);
    expect(insertBatchSizes.length).toBeLessThanOrEqual(6);
    expect(insertBatchSizes.reduce((sum, n) => sum + n, 0)).toBe(200);

    // Idempotent replay returns same taskId with replay=true; conflicting payload fails cleanly.
    const replayContext: { replay?: boolean } = {};
    const replayed = await backend.accept(
      callers[0]!,
      {
        recipientId: 'partner-peer',
        messageId: 'w1-caller-0',
        operation: 'notify.v1',
        input: { wave: 1, caller: 0 },
        expiresAt,
      },
      replayContext,
    );
    expect(replayed.taskId).toBe(wave1[0]!.taskId);
    expect(replayContext.replay).toBe(true);
    await expect(
      backend.accept(callers[0]!, {
        recipientId: 'partner-peer',
        messageId: 'w1-caller-0',
        operation: 'notify.v1',
        input: { wave: 1, caller: 999 },
        expiresAt,
      }),
    ).rejects.toMatchObject({ code: 'idempotency_conflict' });

    // Verify EXPLAIN uses the partial pending index + LockRows (FOR UPDATE SKIP LOCKED)
    // and check pg_locks inside an active claim transaction for zero FOR SHARE catalog locks.
    const probeClient = await apiPool.connect();
    try {
      await probeClient.query('BEGIN');
      await probeClient.query("SELECT set_config('agentdb.scope', 'platform', true)");
      await probeClient.query('SET LOCAL enable_seqscan = off');
      const explain = await probeClient.query<{
        'QUERY PLAN': Array<{ Plan: Record<string, unknown> }>;
      }>(
        `EXPLAIN (FORMAT JSON)
         SELECT partition_tier, tenant_id, delivery_id
         FROM core.message_outbound
         WHERE partition_tier = 'hot'
           AND outcome = 'pending'
           AND available_at <= clock_timestamp()
         ORDER BY available_at ASC, created_at ASC, delivery_id ASC
         LIMIT 16
         FOR UPDATE SKIP LOCKED`,
      );
      const nodes = extractPlanNodes(explain.rows[0]!['QUERY PLAN'][0]!.Plan);
      expect(nodes.some((n) => n['Index Name'] === 'message_outbound_hot_pending_idx')).toBe(true);
      expect(nodes.some((n) => n['Node Type'] === 'LockRows')).toBe(true);

      // Lock 1 row via FOR UPDATE SKIP LOCKED and confirm zero RowShareLock on catalog tables.
      await probeClient.query(
        `SELECT partition_tier, tenant_id, delivery_id
         FROM core.message_outbound
         WHERE partition_tier = 'hot'
           AND outcome = 'pending'
           AND available_at <= clock_timestamp()
         ORDER BY available_at ASC, created_at ASC, delivery_id ASC
         LIMIT 1
         FOR UPDATE SKIP LOCKED`,
      );
      const catalogLocks = await probeClient.query<{ relname: string; mode: string }>(
        `SELECT c.relname, l.mode
         FROM pg_locks l
         JOIN pg_class c ON c.oid = l.relation
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE l.pid = pg_backend_pid()
           AND n.nspname = 'core'
           AND c.relname IN ('recovery_state', 'tenants', 'principals', 'capability_grants')
           AND l.mode = 'RowShareLock'`,
      );
      expect(catalogLocks.rows).toEqual([]);
      await probeClient.query('ROLLBACK');
    } finally {
      probeClient.release();
    }

    // Spawn 10 concurrent claimers draining all 250 pending rows via FOR UPDATE SKIP LOCKED.
    const platformWorker: RequestIdentity = {
      scope: 'platform',
      principalId: workerPrincipalId,
      requestId: randomUUID(),
      correlationId: randomUUID(),
    };

    const claimedByWorkers = await Promise.all(
      Array.from({ length: 10 }, async (_, workerIdx) => {
        const owned: Awaited<ReturnType<typeof backend.claimBatch>> = [];
        const workerId = `worker-${workerIdx}`;
        for (;;) {
          const batch = await backend.claimBatch(platformWorker, 16, { workerId });
          if (batch.length === 0) break;
          owned.push(...batch);
        }
        return owned;
      }),
    );

    const allClaims = claimedByWorkers.flat();
    expect(allClaims).toHaveLength(250);
    expect(new Set(allClaims.map((c) => c.deliveryId)).size).toBe(250);

    // Every SQL statement observed across all admits and claims must have zero FOR SHARE locks.
    expect(observedSql.some((sql) => /\bFOR\s+SHARE\b/i.test(sql))).toBe(false);
    expect(observedSql.some((sql) => sql.includes('queue_require_recovery_active'))).toBe(false);

    // Deliver and settle all 250 claims directly into core.message_outbound (zero pg-boss).
    const attempts = await Promise.all(
      allClaims.map((claim) => backend.attempt(platformWorker, claim)),
    );
    const stale = await backend.settleBatch(platformWorker, attempts);
    expect(stale).toBe(0);
    expect(delivered).toHaveLength(250);
    expect(
      new Set(delivered.map((d) => `${d.tenantId}:${d.principalId}:${d.messageId}`)).size,
    ).toBe(250);

    // Verify all 250 rows are settled as accepted in core.message_outbound.
    const verifyClient = await apiPool.connect();
    try {
      await verifyClient.query('BEGIN');
      await verifyClient.query("SELECT set_config('agentdb.scope', 'platform', true)");
      const counts = await verifyClient.query<{ outcome: string; n: number }>(
        `SELECT outcome, count(*)::int AS n FROM core.message_outbound GROUP BY outcome`,
      );
      expect(counts.rows).toEqual([{ outcome: 'accepted', n: 250 }]);
      await verifyClient.query('COMMIT');
    } finally {
      verifyClient.release();
    }

    // Verify lease reconciliation and stale settlement fencing.
    const leaseTask = await backend.accept(callers[0]!, {
      recipientId: 'partner-peer',
      messageId: 'lease-reclaim-1',
      operation: 'notify.v1',
      input: { lease: true },
      expiresAt,
    });
    const firstClaim = await backend.claimBatch(platformWorker, 4, {
      workerId: 'stale-worker',
      leaseSeconds: 60,
    });
    expect(firstClaim).toHaveLength(1);
    expect(firstClaim[0]!.deliveryId).toBe(leaseTask.taskId);

    // Backdate lease_expires_at via privileged test connection to simulate worker crash.
    await composeQuery(
      `UPDATE core.message_outbound
       SET lease_expires_at = clock_timestamp() - interval '5 seconds'
       WHERE delivery_id = '${leaseTask.taskId}'::uuid;`,
      { paths, env },
    );

    const recovered = await backend.reconcile(platformWorker);
    expect(recovered).toBe(1);

    const reclaimed = await backend.claimBatch(platformWorker, 4, { workerId: 'fresh-worker' });
    expect(reclaimed).toHaveLength(1);
    expect(reclaimed[0]!.deliveryId).toBe(leaseTask.taskId);
    expect(reclaimed[0]!.priorAttempt).toBe(true);

    // Stale worker trying to settle its superseded claim is rejected as stale (count = 1).
    const staleAttempt = await backend.attempt(platformWorker, firstClaim[0]!);
    expect(await backend.settleBatch(platformWorker, [staleAttempt])).toBe(1);

    // Fresh worker settles cleanly.
    const freshAttempt = await backend.attempt(platformWorker, reclaimed[0]!);
    expect(await backend.settleBatch(platformWorker, [freshAttempt])).toBe(0);

    await backend.drain();
  }, 120_000);

  it('enforces 15-minute (900s) pg-boss completed job retention on new, existing, and enqueued jobs', async () => {
    expect(COMPLETED_JOB_RETENTION_SECONDS).toBe(900);

    const apiAdapters = createPgBossAdapters({
      host: '127.0.0.1',
      port: PORT,
      user: 'agentdb_queue_api',
      password: CANARY,
      database: 'agentdb',
    });
    const coordinatorAdapters = createPgBossAdapters({
      host: '127.0.0.1',
      port: PORT,
      user: 'agentdb_queue_coordinator',
      password: CANARY,
      database: 'agentdb',
    });

    const workQueue = `agentdb.work.${randomUUID()}`;
    const outboundQueue = `agentdb.message.outbound.${'c'.repeat(64)}`;

    try {
      const apiQueue = apiAdapters.createTransactionalApiQueue();
      const coordinatorQueue = coordinatorAdapters.createCoordinatorQueue();

      await coordinatorQueue.start();
      await apiQueue.ensureQueue('agentdb.timer');
      await apiQueue.ensureQueue(workQueue);
      await apiQueue.ensureQueue(outboundQueue);

      const queueRetention = async (name: string): Promise<number | undefined> => {
        const res = await queueApiPool.query<{ deletion_seconds: number }>(
          'SELECT deletion_seconds FROM pgboss.queue WHERE name = $1',
          [name],
        );
        return res.rows[0]?.deletion_seconds;
      };

      expect(await queueRetention('agentdb.work')).toBe(900);
      expect(await queueRetention('agentdb.timer')).toBe(900);
      expect(await queueRetention(workQueue)).toBe(900);
      expect(await queueRetention(outboundQueue)).toBe(900);

      // Verify a job sent through the adapter carries 900s deletion_seconds.
      const db = {
        executeSql: async (sql: string, values?: unknown[]) => ({
          rows: (await queueApiPool.query(sql, values)).rows,
        }),
      };
      const jobId = await apiQueue.send(
        workQueue,
        { dispatchId: randomUUID(), businessKey: `work:${randomUUID()}` },
        { retryLimit: 2, retryDelay: 5 },
        db,
      );
      const jobRow = await queueApiPool.query<{ deletion_seconds: number }>(
        'SELECT deletion_seconds FROM pgboss.job WHERE name = $1 AND id = $2::uuid',
        [workQueue, jobId],
      );
      expect(jobRow.rows[0]?.deletion_seconds).toBe(900);

      // Simulate a pre-existing queue configured with pg-boss's 7-day (604800s) default and
      // verify a fresh adapter updates it to 900s on ensureQueue.
      await queueApiPool.query(
        'UPDATE pgboss.queue SET deletion_seconds = 604800 WHERE name = $1',
        [workQueue],
      );
      expect(await queueRetention(workQueue)).toBe(604800);

      const freshAdapters = createPgBossAdapters({
        host: '127.0.0.1',
        port: PORT,
        user: 'agentdb_queue_api',
        password: CANARY,
        database: 'agentdb',
      });
      try {
        await freshAdapters.createTransactionalApiQueue().ensureQueue(workQueue);
        expect(await queueRetention(workQueue)).toBe(900);
      } finally {
        await freshAdapters.stop();
      }
    } finally {
      await apiAdapters.stop();
      await coordinatorAdapters.stop();
    }
  }, 120_000);
});
