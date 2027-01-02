import { messageKeys, sealed } from '../message-encryption.fixture.ts';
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
import { withTenantGucTransaction } from '../../../packages/database/src/signals.ts';
import {
  composePaths,
  composeQuery,
  composeReset,
  composeUp,
  testFixtureNames,
} from '../../../scripts/compose.mjs';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const paths = composePaths(repoRoot);
const CANARY = 'CANARY_shared_outbox_do_not_print';
const PORT = 55441;
const DESTINATION_PIN = 'b'.repeat(64);

function isolatedEnv() {
  return {
    ...process.env,
    [ROLE_CANARY_ENV]: CANARY,
    ...testFixtureNames('shared-outbox', 'fixed'),
    POSTGRES_HOST_PORT: String(PORT),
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

describe('shared cross-caller outbox messaging, dead letter and retention (PG17)', () => {
  const env = isolatedEnv();
  let apiPool: pg.Pool;
  let queueApiPool: pg.Pool;
  let outboxPool: pg.Pool;
  let tenantA: string;
  let tenantB: string;
  let callers: RequestIdentity[];
  let workerPrincipalId: string;
  let operatorPrincipalId: string;
  let tenantAdminId: string;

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

      const operatorRow = await seed.query<{ principal_id: string }>(
        `INSERT INTO core.principals (kind, display_name) VALUES ('platform_admin', 'Outbox Operator') RETURNING principal_id`,
      );
      operatorPrincipalId = operatorRow.rows[0]!.principal_id;
      const adminRow = await seed.query<{ principal_id: string }>(
        `INSERT INTO core.principals (kind, display_name) VALUES ('user', 'Outbox Tenant Admin') RETURNING principal_id`,
      );
      tenantAdminId = adminRow.rows[0]!.principal_id;
      await seed.query(
        `INSERT INTO core.memberships (tenant_id, principal_id, role_name) VALUES ($1, $2, 'tenant_admin')`,
        [tenantA, tenantAdminId],
      );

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
          messageKeys,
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
    const firstWire = sealed(callers[0]!, {
      recipientId: 'partner-peer',
      messageId: 'w1-caller-0',
      operation: 'notify.v1',
      input: { wave: 1, caller: 0 },
      expiresAt,
    });
    const wave1 = await Promise.all(
      callers.map((caller, index) =>
        backend.accept(
          caller,
          index === 0
            ? firstWire
            : sealed(caller, {
                recipientId: 'partner-peer',
                messageId: `w1-caller-${index}`,
                operation: 'notify.v1',
                input: { wave: 1, caller: index },
                expiresAt,
              }),
        ),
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
          backend.accept(
            caller,
            sealed(caller, {
              recipientId: 'partner-peer',
              messageId: `w2-caller-${c}-msg-${m}`,
              operation: 'notify.v1',
              input: { wave: 2, caller: c, msg: m },
              expiresAt,
            }),
          ),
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
    const replayed = await backend.accept(callers[0]!, firstWire, replayContext);
    expect(replayed.taskId).toBe(wave1[0]!.taskId);
    expect(replayContext.replay).toBe(true);
    await expect(
      backend.accept(
        callers[0]!,
        sealed(callers[0]!, {
          recipientId: 'partner-peer',
          messageId: 'w1-caller-0',
          operation: 'notify.v1',
          input: { wave: 1, caller: 999 },
          expiresAt,
        }),
      ),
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
    const leaseTask = await backend.accept(
      callers[0]!,
      sealed(callers[0]!, {
        recipientId: 'partner-peer',
        messageId: 'lease-reclaim-1',
        operation: 'notify.v1',
        input: { lease: true },
        expiresAt,
      }),
    );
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

  const asPlatform = <T>(work: (c: pg.PoolClient) => Promise<T>) =>
    withTenantGucTransaction(
      outboxPool,
      { scope: 'platform', principalId: operatorPrincipalId },
      work,
    );
  const asTenantAdmin = <T>(work: (c: pg.PoolClient) => Promise<T>) =>
    withTenantGucTransaction(
      outboxPool,
      { scope: 'tenant', tenantId: tenantA, principalId: tenantAdminId },
      work,
    );
  const asCaller = <T>(caller: RequestIdentity, work: (c: pg.PoolClient) => Promise<T>) =>
    withTenantGucTransaction(
      outboxPool,
      { scope: 'tenant', tenantId: caller.tenantId!, principalId: caller.principalId },
      work,
    );
  const outboundState = (deliveryId: string) =>
    asPlatform(
      async (c) =>
        (
          await c.query(
            `SELECT outcome, attempt_count, dead_reason, discarded_at IS NOT NULL AS discarded,
                    partition_tier
               FROM core.message_outbound WHERE delivery_id = $1`,
            [deliveryId],
          )
        ).rows[0],
    );

  // Admits one delivery for caller 0 (tenant A) and returns its delivery id.
  const admitOne = (messageId: string, who = 0) =>
    asCaller(
      callers[who]!,
      async (c) =>
        (
          await c.query(
            `SELECT delivery_id FROM core.outbox_admit_pending(
               ARRAY[$1]::uuid[], ARRAY[$2]::uuid[], ARRAY['partner-peer'], ARRAY[$3::text],
               ARRAY[$4::text], ARRAY['{"op":"notify.v1"}'::jsonb],
               ARRAY[sha256(convert_to($3::text, 'UTF8'))],
               ARRAY[NULL]::text[], ARRAY[now() + interval '1 hour'],
               ARRAY[now() + interval '2 hours'])`,
            [callers[who]!.tenantId, callers[who]!.principalId, messageId, DESTINATION_PIN],
          )
        ).rows[0].delivery_id as string,
    );
  const claimOne = (deliveryId: string, who = 0) =>
    asPlatform(async (c) => {
      const rows = (
        await c.query(
          `SELECT delivery_id, attempt_count FROM core.outbox_claim(8, 'dead-worker', 60, $1, $2)`,
          [tenantA, callers[who]!.principalId],
        )
      ).rows;
      const row = rows.find((r) => r.delivery_id === deliveryId);
      expect(row).toBeDefined();
      return row.attempt_count as number;
    });
  const settleRetry = (deliveryId: string, attempt: number) =>
    asPlatform(
      async (c) =>
        (
          await c.query(
            `SELECT status FROM core.outbox_settle(ARRAY[1], ARRAY[$1]::uuid[], ARRAY[$2]::uuid[],
               ARRAY[$3]::integer[], ARRAY[NULL]::text[], ARRAY['retry'], ARRAY[NULL]::jsonb[], 0)`,
            [tenantA, deliveryId, attempt],
          )
        ).rows[0].status as string,
    );

  it('moves a poison delivery to dead at max attempts without blocking the next, then lists, redrives and discards it', async () => {
    const poison = await admitOne('poison-1');
    const next = await admitOne('after-poison', 1);
    // max_attempts defaults to 5: four retries return it to pending, the fifth makes it dead.
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      expect(await claimOne(poison)).toBe(attempt);
      expect(await settleRetry(poison, attempt)).toBe('retry');
      expect((await outboundState(poison)).outcome).toBe('pending');
    }
    expect(await claimOne(poison)).toBe(5);
    expect(await settleRetry(poison, 5)).toBe('dead');
    expect(await outboundState(poison)).toMatchObject({
      outcome: 'dead',
      attempt_count: 5,
      dead_reason: 'attempts_exhausted',
      discarded: false,
    });

    // The delivery behind the dead one is still claimable.
    expect(await claimOne(next, 1)).toBe(1);
    expect(await settleRetry(next, 1)).toBe('retry');

    // Only a tenant administrator of the tenant or an operator lists, redrives or discards.
    await expect(
      asCaller(callers[0]!, (c) =>
        c.query('SELECT * FROM core.outbox_list_dead($1, 10)', [tenantA]),
      ),
    ).rejects.toMatchObject({ message: 'permission_denied' });
    const listed = await asTenantAdmin((c) =>
      c.query('SELECT delivery_id, dead_reason FROM core.outbox_list_dead($1, 10)', [tenantA]),
    );
    expect(listed.rows).toEqual([{ delivery_id: poison, dead_reason: 'attempts_exhausted' }]);
    // A tenant administrator cannot reach another tenant's dead letters.
    await expect(
      asTenantAdmin((c) => c.query('SELECT * FROM core.outbox_list_dead($1, 10)', [tenantB])),
    ).rejects.toMatchObject({ message: 'tenant_scope_violation' });

    // Redrive needs a reason, resets the attempt budget and is audited.
    await expect(
      asTenantAdmin((c) =>
        c.query('SELECT core.outbox_redrive($1, $2, $3)', [tenantA, poison, ' ']),
      ),
    ).rejects.toMatchObject({ message: 'validation_failed' });
    await asTenantAdmin((c) =>
      c.query('SELECT core.outbox_redrive($1, $2, $3)', [tenantA, poison, 'peer fixed']),
    );
    expect(await outboundState(poison)).toMatchObject({
      outcome: 'pending',
      attempt_count: 0,
      dead_reason: null,
    });
    await expect(
      asTenantAdmin((c) =>
        c.query('SELECT core.outbox_redrive($1, $2, $3)', [tenantA, poison, 'again']),
      ),
    ).rejects.toMatchObject({ message: 'not_found' });

    // The redriven delivery fails again, is killed, and the operator discards it for good.
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      expect(await claimOne(poison)).toBe(attempt);
      await settleRetry(poison, attempt);
    }
    expect((await outboundState(poison)).outcome).toBe('dead');
    await asPlatform((c) =>
      c.query('SELECT core.outbox_discard($1, $2, $3)', [tenantA, poison, 'poison confirmed']),
    );
    expect(await outboundState(poison)).toMatchObject({ outcome: 'dead', discarded: true });
    expect(
      (
        await asTenantAdmin((c) =>
          c.query('SELECT * FROM core.outbox_list_dead($1, 10)', [tenantA]),
        )
      ).rows,
    ).toEqual([]);

    const audit = await withTenantGucTransaction(
      apiPool,
      { scope: 'platform', principalId: operatorPrincipalId },
      (c) =>
        c.query(
          `SELECT event_type FROM core.events
          WHERE tenant_id = $1 AND event_type LIKE 'message.outbox_%' ORDER BY seq`,
          [tenantA],
        ),
    );
    expect(audit.rows.map((r) => r.event_type)).toEqual([
      'message.outbox_redriven',
      'message.outbox_discarded',
    ]);
  }, 60_000);

  it('archives settled deliveries and deletes archived, discarded and expired ones in batches', async () => {
    const settled = await admitOne('retention-settled', 2);
    const claimedAttempt = await claimOne(settled, 2);
    await asPlatform((c) =>
      c.query(
        `SELECT * FROM core.outbox_settle(ARRAY[1], ARRAY[$1]::uuid[], ARRAY[$2]::uuid[],
           ARRAY[$3]::integer[], ARRAY[NULL]::text[], ARRAY['accepted'], ARRAY[NULL]::jsonb[], 0)`,
        [tenantA, settled, claimedAttempt],
      ),
    );
    const pending = await admitOne('retention-pending', 3);
    const dead = await admitOne('retention-dead', 4);
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await claimOne(dead, 4);
      await settleRetry(dead, attempt);
    }
    expect((await outboundState(dead)).outcome).toBe('dead');

    // Nothing is old enough yet: a sweep with the default windows touches nothing.
    expect(
      (await asPlatform((c) => c.query('SELECT * FROM core.sweep_outbox_retention(1000)'))).rows,
    ).toEqual([{ archived: 0, deleted: 0 }]);

    // Settled rows older than the hot window move to the archive partition.
    const archived = await asPlatform((c) =>
      c.query("SELECT * FROM core.sweep_outbox_retention(1000, interval '0 seconds')"),
    );
    // Other settled deliveries of this suite are archived too; ours must be among them.
    expect(archived.rows[0]).toMatchObject({ archived: expect.any(Number), deleted: 0 });
    expect(archived.rows[0].archived).toBeGreaterThanOrEqual(1);
    expect(await outboundState(settled)).toMatchObject({
      outcome: 'accepted',
      partition_tier: 'archive',
    });
    expect((await outboundState(pending)).partition_tier).toBe('hot');

    // Retention has not passed (retain_until is two hours out), so the archive row stays.
    // Age it and the undiscarded dead row: only the archived row and discarded dead rows go.
    await composeQuery(
      `BEGIN;
       SET LOCAL session_replication_role = replica;
       UPDATE core.message_outbound SET updated_at = clock_timestamp() - interval '1 hour',
         created_at = clock_timestamp() - interval '4 hours',
         retain_until = clock_timestamp() - interval '210 minutes',
         expires_at = clock_timestamp() - interval '220 minutes'
       WHERE delivery_id = '${settled}'::uuid;
       COMMIT;`,
      { paths, env },
    );
    const keptDead = await asPlatform((c) =>
      c.query("SELECT * FROM core.sweep_outbox_retention(1000, interval '0 seconds')"),
    );
    expect(keptDead.rows[0]).toMatchObject({ deleted: 1 });
    expect(await outboundState(settled)).toBeUndefined();
    // An undiscarded dead delivery and a pending one are never deleted automatically.
    expect((await outboundState(dead)).outcome).toBe('dead');
    expect((await outboundState(pending)).outcome).toBe('pending');

    // Once discarded, the dead delivery is removed after the dead window.
    await asTenantAdmin((c) =>
      c.query('SELECT core.outbox_discard($1, $2, $3)', [tenantA, dead, 'cleanup']),
    );
    const early = await asPlatform((c) =>
      c.query(
        "SELECT * FROM core.sweep_outbox_retention(1000, interval '1 day', interval '7 days')",
      ),
    );
    expect(early.rows[0]).toMatchObject({ deleted: 0 });
    expect((await outboundState(dead)).discarded).toBe(true);
    const removed = await asPlatform((c) =>
      c.query(
        "SELECT * FROM core.sweep_outbox_retention(1000, interval '1 day', interval '0 seconds')",
      ),
    );
    // The earlier discarded poison delivery goes with it.
    expect(removed.rows[0]).toMatchObject({ deleted: 2 });
    expect(await outboundState(dead)).toBeUndefined();

    // A tenant request cannot run the sweep.
    await expect(
      asTenantAdmin((c) => c.query('SELECT * FROM core.sweep_outbox_retention(10)')),
    ).rejects.toMatchObject({ message: expect.any(String) });
  }, 60_000);
});
