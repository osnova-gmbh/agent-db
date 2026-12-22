import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { ApiTransactionalQueuePort } from '@agentdb/application';
import {
  DEFAULT_PG_POOL_MAX,
  createRuntimePools,
} from '../../packages/platform-runtime/src/index.ts';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  AUTH_REVOCATION_CHANNEL,
  createApiRequestUnitOfWork,
  createAttemptCredentialVerifier,
  createPrincipalMembershipDirectory,
  executeWorkerStep,
  hashAttemptToken,
  readOnlyUnitOfWork,
  withQueueTransaction,
  type TransactionContextIdentity,
} from '../../packages/database/src/index.ts';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const password = 'hotpath-throughput-canary';
const port = 55447;

async function waitUntil(
  predicate: () => boolean | Promise<boolean>,
  timeoutMs = 5_000,
  stepMs = 25,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, stepMs));
  }
  throw new Error(`condition not met within ${timeoutMs}ms`);
}

function createCountingQueue(): ApiTransactionalQueuePort & {
  ensureQueue: ReturnType<typeof vi.fn>;
  send: ReturnType<typeof vi.fn>;
} {
  return {
    capability: 'api-transactional-queue',
    start: vi.fn(async () => undefined),
    ensureQueue: vi.fn(async () => undefined),
    send: vi.fn(async () => randomUUID()),
    fetch: vi.fn(async () => undefined),
    sendMany: vi.fn(async () => undefined),
    fetchMany: vi.fn(async () => []),
    completeMany: vi.fn(async () => 0),
    touch: vi.fn(async () => 1),
    complete: vi.fn(async () => 1),
    fail: vi.fn(async () => 1),
    cancel: vi.fn(async () => 1),
    schedule: vi.fn(async () => undefined),
  };
}

describe('hot-path pool sizing, zero-WAL reads, GUC RLS, auth cache invalidation, and 3-RT worker steps on PostgreSQL 17', () => {
  it('proves zero-XID reads, GUC RLS isolation, instant NOTIFY revocation + reconnect flush, and <=3-RT worker steps', async () => {
    const env = {
      ...process.env,
      AGENTDB_DEPLOYMENT_MODE: 'test',
      AGENTDB_COMPOSE_PROJECT: 'agentdb-hotpath-throughput',
      AGENTDB_PG_VOLUME: 'agentdb_hotpath_throughput_pg',
      AGENTDB_PG_NETWORK: 'agentdb_hotpath_throughput_net',
      AGENTDB_PG_HOST: '127.0.0.1',
      POSTGRES_HOST_PORT: String(port),
      [ROLE_CANARY_ENV]: password,
      AGENTDB_PASSWORD_agentdb_api: password,
      AGENTDB_PASSWORD_agentdb_queue_api: password,
      AGENTDB_PASSWORD_agentdb_coordinator: password,
      AGENTDB_PASSWORD_agentdb_queue_coordinator: password,
    };

    await composeReset({ paths, env }).catch(() => undefined);
    const adminPool = new pg.Pool({
      host: '127.0.0.1',
      port,
      database: 'agentdb',
      user: 'agentdb_migrator',
      password,
    });
    const apiPool = new pg.Pool({
      host: '127.0.0.1',
      port,
      database: 'agentdb',
      user: 'agentdb_api',
      password,
      max: DEFAULT_PG_POOL_MAX,
      options: '-c search_path=core,pg_catalog',
    });

    try {
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) {
        await composeQuery(sql, { paths, env });
      }
      for (const sql of databaseHardenStatements()) {
        await composeQuery(sql, { paths, env });
      }
      await runCoreMigrations(repoRoot, {
        host: '127.0.0.1',
        port,
        user: 'agentdb_migrator',
        password,
        database: 'agentdb',
      });

      // 1. Verify runtime pool defaults (max = 48) and configurable override against PG 17.
      const runtimePools = createRuntimePools({ service: 'api', env });
      try {
        expect((runtimePools.core as unknown as { options?: { max?: number } }).options?.max).toBe(
          48,
        );
        expect((runtimePools.queue as unknown as { options?: { max?: number } }).options?.max).toBe(
          48,
        );
        const coreClient = await runtimePools.core.connect();
        try {
          const check = await coreClient.query('SELECT 1 AS ok');
          expect(check.rows[0]?.['ok']).toBe(1);
        } finally {
          coreClient.release();
        }
      } finally {
        await runtimePools.close();
      }

      // Seed two isolated tenants, principals, memberships, grants, groups, and an active worker attempt.
      const tenantA = randomUUID();
      const tenantB = randomUUID();
      const principalA = randomUUID();
      const principalWorker = randomUUID();
      const groupA1 = randomUUID();
      const groupA2 = randomUUID();
      const caseA = randomUUID();
      const caseB = randomUUID();
      const publisherId = randomUUID();
      const definitionId = randomUUID();
      const versionId = randomUUID();
      const installationId = randomUUID();
      const poolId = randomUUID();
      const workerId = randomUUID();
      const runId = randomUUID();
      const workItemId = randomUUID();
      const attemptId = randomUUID();
      const grantId = randomUUID();
      const issuer = 'https://auth.osnova.example';
      const subject = 'agent-hotpath-principal';
      const rawAttemptToken = 'attempt-token-secret-material-64-bytes-for-pg17-proof';
      const attemptTokenSha256 = hashAttemptToken(rawAttemptToken);
      const workerTokenSha256 = hashAttemptToken('pool-worker-token-secret');

      // The runtime roles cannot write capability grants directly; fixture changes to the
      // authority tables run on the migrator connection.
      const asAdmin = async (sql: string, params: unknown[]) => {
        const c = await adminPool.connect();
        try {
          await c.query('BEGIN');
          await c.query("SELECT set_config('agentdb.scope', 'platform', true)");
          await c.query(sql, params);
          await c.query('COMMIT');
        } catch (error) {
          await c.query('ROLLBACK').catch(() => undefined);
          throw error;
        } finally {
          c.release();
        }
      };
      const seedClient = await adminPool.connect();
      try {
        await seedClient.query('BEGIN');
        await seedClient.query("SELECT set_config('agentdb.scope', 'platform', true)");
        await seedClient.query(
          `INSERT INTO core.tenants (tenant_id, slug, display_name)
           VALUES ($1, 'tenant-alpha', 'Tenant Alpha'), ($2, 'tenant-beta', 'Tenant Beta')`,
          [tenantA, tenantB],
        );
        await seedClient.query(
          `INSERT INTO core.principals (principal_id, kind, display_name)
           VALUES ($1, 'service', 'Alpha Service'), ($2, 'service', 'Alpha Worker')`,
          [principalA, principalWorker],
        );
        await seedClient.query(
          `INSERT INTO core.principal_identities (principal_id, issuer, subject, key_id, key_algorithm)
           VALUES ($1, $2, $3, 'kid-mldsa-1', 'ML-DSA-65')`,
          [principalA, issuer, subject],
        );
        await seedClient.query(
          `INSERT INTO core.memberships (tenant_id, principal_id, role_name)
           VALUES ($1, $2, 'member')`,
          [tenantA, principalA],
        );
        await seedClient.query(
          `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability, scope)
           VALUES ($1, $2, $3, 'cases.read', '{"env":"test"}'::jsonb)`,
          [tenantA, grantId, principalA],
        );
        await seedClient.query(
          `INSERT INTO core.agent_groups (tenant_id, group_id, slug, display_name)
           VALUES ($1, $2, 'group-one', 'Group One'), ($1, $3, 'group-two', 'Group Two')`,
          [tenantA, groupA1, groupA2],
        );
        await seedClient.query(
          `INSERT INTO core.agent_group_members (tenant_id, group_id, principal_id)
           VALUES ($1, $2, $4), ($1, $3, $4)`,
          [tenantA, groupA1, groupA2, principalA],
        );
        await seedClient.query(
          `INSERT INTO core.cases (tenant_id, case_id, title)
           VALUES ($1, $2, 'Alpha Case'), ($3, $4, 'Beta Case')`,
          [tenantA, caseA, tenantB, caseB],
        );
        await seedClient.query(
          `INSERT INTO core.publishers (tenant_id, publisher_id, slug, display_name)
           VALUES ($1, $2, 'pub-alpha', 'Publisher Alpha')`,
          [tenantA, publisherId],
        );
        await seedClient.query(
          `INSERT INTO core.agent_definitions (tenant_id, definition_id, publisher_id, slug, display_name)
           VALUES ($1, $2, $3, 'def-alpha', 'Def Alpha')`,
          [tenantA, definitionId, publisherId],
        );
        await seedClient.query(
          `INSERT INTO core.agent_versions (tenant_id, version_id, definition_id, semantic_version)
           VALUES ($1, $2, $3, '1.0.0')`,
          [tenantA, versionId, definitionId],
        );
        await seedClient.query(
          `INSERT INTO core.agent_installations (tenant_id, installation_id, definition_id, version_id, principal_id)
           VALUES ($1, $2, $3, $4, $5)`,
          [tenantA, installationId, definitionId, versionId, principalA],
        );
        await seedClient.query(
          `INSERT INTO core.deployment_pools (tenant_id, pool_id, slug, display_name)
           VALUES ($1, $2, 'pool-alpha', 'Pool Alpha')`,
          [tenantA, poolId],
        );
        // The definition's work is served by pool-alpha: on the single queue a deployment
        // binds the definition and its installation to the pool.
        await seedClient.query(
          `INSERT INTO core.agent_deployments (tenant_id, definition_id, installation_id, pool_id)
           VALUES ($1, $2, $3, $4)`,
          [tenantA, definitionId, installationId, poolId],
        );
        await seedClient.query(
          `INSERT INTO core.pool_workers (tenant_id, worker_id, pool_id, principal_id, worker_name, token_sha256)
           VALUES ($1, $2, $3, $4, 'worker-1', $5)`,
          [tenantA, workerId, poolId, principalWorker, workerTokenSha256],
        );
        await seedClient.query(
          `INSERT INTO core.runs (tenant_id, run_id, case_id, installation_id, definition_id, version_id, lifecycle)
           VALUES ($1, $2, $3, $4, $5, $6, 'running')`,
          [tenantA, runId, caseA, installationId, definitionId, versionId],
        );
        await seedClient.query(
          `INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, case_id, run_id, state)
           VALUES ($1, $2, $3, $4, 'work', $5, $6, 'claimed')`,
          [tenantA, workItemId, definitionId, installationId, caseA, runId],
        );
        await seedClient.query(
          `INSERT INTO core.work_attempts (
             tenant_id, attempt_id, work_item_id, run_id, worker_id,
             generation, attempt_token_sha256, lifecycle, lease_expires_at
           )
           VALUES ($1, $2, $3, $4, $5, 1, $6, 'active', clock_timestamp() + interval '5 minutes')`,
          [tenantA, attemptId, workItemId, runId, workerId, attemptTokenSha256],
        );
        await seedClient.query('COMMIT');
      } finally {
        seedClient.release();
      }

      // 2. Zero-WAL, zero-XID GET via readOnlyUnitOfWork + strict GUC RLS tenant isolation.
      const tenantAIdentity: TransactionContextIdentity = {
        scope: 'tenant',
        tenantId: tenantA,
        principalId: principalA,
        requestId: randomUUID(),
        correlationId: randomUUID(),
        groupIds: [groupA1, groupA2],
      };
      const tenantBIdentity: TransactionContextIdentity = {
        scope: 'tenant',
        tenantId: tenantB,
        principalId: principalA,
        requestId: randomUUID(),
        correlationId: randomUUID(),
      };

      const readProof = await readOnlyUnitOfWork(apiPool, tenantAIdentity, async (scope) => {
        const meta = await scope.client.query<{
          xid: string | null;
          readOnly: string;
          scope: string;
          tenantId: string;
          principalId: string;
          groupIds: string[];
        }>(
          `SELECT pg_current_xact_id_if_assigned()::text AS xid,
                  current_setting('transaction_read_only') AS "readOnly",
                  core.current_scope() AS scope,
                  core.current_tenant_id()::text AS "tenantId",
                  core.current_principal_id()::text AS "principalId",
                  core.current_group_ids()::text[] AS "groupIds"`,
        );
        const visibleCases = await scope.client.query<{ caseId: string; title: string }>(
          'SELECT case_id AS "caseId", title FROM core.cases ORDER BY title',
        );
        const walPlan = await scope.client.query<{
          'QUERY PLAN': Array<{ Plan: { 'WAL Records'?: number; 'WAL Bytes'?: number } }>;
        }>(
          'EXPLAIN (ANALYZE, WAL, FORMAT JSON) SELECT case_id, title FROM core.cases ORDER BY title',
        );
        const xidAfterRead = await scope.client.query<{ xid: string | null }>(
          'SELECT pg_current_xact_id_if_assigned()::text AS xid',
        );
        return {
          meta: meta.rows[0],
          visibleCases: visibleCases.rows,
          walRecords: walPlan.rows[0]?.['QUERY PLAN']?.[0]?.Plan?.['WAL Records'] ?? 0,
          walBytes: walPlan.rows[0]?.['QUERY PLAN']?.[0]?.Plan?.['WAL Bytes'] ?? 0,
          xidAfterRead: xidAfterRead.rows[0]?.xid ?? null,
        };
      });

      expect(readProof.meta?.xid).toBeNull();
      expect(readProof.xidAfterRead).toBeNull();
      expect(readProof.meta?.readOnly).toBe('on');
      expect(readProof.meta?.scope).toBe('tenant');
      expect(readProof.meta?.tenantId).toBe(tenantA);
      expect(readProof.meta?.principalId).toBe(principalA);
      expect(readProof.meta?.groupIds).toEqual([groupA1, groupA2]);
      expect(readProof.visibleCases).toEqual([{ caseId: caseA, title: 'Alpha Case' }]);
      expect(readProof.walRecords).toBe(0);
      expect(readProof.walBytes).toBe(0);

      // Tenant B sees only Tenant B's rows, never Tenant A's.
      const tenantBCases = await readOnlyUnitOfWork(apiPool, tenantBIdentity, async (scope) => {
        const res = await scope.client.query<{ caseId: string; title: string }>(
          'SELECT case_id AS "caseId", title FROM core.cases ORDER BY title',
        );
        return res.rows;
      });
      expect(tenantBCases).toEqual([{ caseId: caseB, title: 'Beta Case' }]);

      // Attempting a write inside readOnlyUnitOfWork fails closed with permission_denied (25006).
      await expect(
        readOnlyUnitOfWork(apiPool, tenantAIdentity, async (scope) => {
          await scope.client.query(
            `INSERT INTO core.cases (tenant_id, title) VALUES ($1, 'Should Fail')`,
            [tenantA],
          );
        }),
      ).rejects.toMatchObject({ code: 'permission_denied', detail: 'read-only transaction' });

      // Pipelined GUC write transaction enforces RLS WITH CHECK (cannot insert into Tenant B as Tenant A).
      await expect(
        withQueueTransaction(apiPool, tenantAIdentity, async ({ client }) => {
          await client.query(
            `INSERT INTO core.cases (tenant_id, title) VALUES ($1, 'Cross Tenant')`,
            [tenantB],
          );
        }),
      ).rejects.toMatchObject({ code: '42501' });

      // Write unit-of-work succeeds cleanly with pipelined GUC context.
      const writeUow = createApiRequestUnitOfWork(apiPool);
      const uowResult = await writeUow.run(tenantAIdentity, async () => 'ok');
      expect(uowResult).toBe('ok');

      // Transaction-local GUCs are automatically cleared after COMMIT (fail-closed reuse).
      const bareClient = await apiPool.connect();
      try {
        const leaked = await bareClient.query('SELECT case_id FROM core.cases');
        expect(leaked.rows).toHaveLength(0);
      } finally {
        bareClient.release();
      }

      // 3. Auth/grant 3s TTL in-process cache + instant NOTIFY agentdb_revocation + reconnect flush.
      let directoryDbReads = 0;
      const instrumentedPool = new Proxy(apiPool, {
        get(target, prop) {
          if (prop === 'connect') {
            return async () => {
              directoryDbReads += 1;
              return target.connect();
            };
          }
          const value: unknown = Reflect.get(target, prop, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });

      const revocations: Array<{ principalId?: string; tenantId?: string }> = [];
      const directory = createPrincipalMembershipDirectory(instrumentedPool, {
        cacheTtlMs: 3_000,
        reconnectBaseDelayMs: 50,
        reconnectMaxDelayMs: 200,
        onRevocation: (event) => {
          revocations.push(event);
        },
      });

      try {
        await directory.startInvalidationListener();
        expect(directory.isListening()).toBe(true);

        const initial = await directory.resolvePrincipalWithGrants(issuer, subject);
        expect(initial.identity?.principalId).toBe(principalA);
        expect(initial.memberships).toEqual([{ tenantId: tenantA }]);
        expect(initial.grants).toHaveLength(1);
        expect(initial.grants[0]?.capability).toBe('cases.read');
        expect(initial.groupIds.slice().sort()).toEqual([groupA1, groupA2].sort());
        expect(directoryDbReads).toBe(1);

        // Second lookup within 3s TTL serves entirely from in-process cache (0 DB reads).
        const cachedHit = await directory.resolvePrincipalWithGrants(issuer, subject);
        expect(cachedHit.grants).toHaveLength(1);
        expect(directoryDbReads).toBe(1);

        // Revoke grant in PostgreSQL -> triggers NOTIFY agentdb_revocation -> instant invalidation.
        await asAdmin(
          `UPDATE core.capability_grants
              SET revoked_at = clock_timestamp()
            WHERE tenant_id = $1 AND grant_id = $2`,
          [tenantA, grantId],
        );
        await waitUntil(() => revocations.length >= 1, 3_000);

        const afterRevoke = await directory.resolvePrincipalWithGrants(issuer, subject);
        expect(afterRevoke.grants).toHaveLength(0);
        expect(directoryDbReads).toBe(2);

        // Reconnect cache flush: terminate the LISTEN backend on PG 17 and verify flush + recovery.
        expect(directory.getCacheSize()).toBeGreaterThan(0);
        await composeQuery(
          `SELECT pg_terminate_backend(pid)
             FROM pg_stat_activity
            WHERE usename = 'agentdb_api'
              AND pid <> pg_backend_pid()
              AND query ILIKE '%LISTEN ${AUTH_REVOCATION_CHANNEL}%'`,
          { paths, env },
        );
        await waitUntil(() => directory.getCacheSize() === 0, 3_000);
        await waitUntil(() => directory.isListening(), 5_000);

        // Verify post-reconnect notifications still invalidate immediately.
        const secondGrantId = randomUUID();
        const postReconnect = await directory.resolvePrincipalWithGrants(issuer, subject);
        expect(postReconnect.grants).toHaveLength(0);
        const countBeforeInsert = revocations.length;
        await asAdmin(
          `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability, scope)
           VALUES ($1, $2, $3, 'cases.write', '{}'::jsonb)`,
          [tenantA, secondGrantId, principalA],
        );
        await waitUntil(() => revocations.length > countBeforeInsert, 3_000);
        const afterGrant = await directory.resolvePrincipalWithGrants(issuer, subject);
        expect(afterGrant.grants.map((g) => g.capability)).toEqual(['cases.write']);
      } finally {
        await directory.close();
      }

      // 4. 3-Round-Trip Worker Steps: zero separate attempt-credential pool checkout,
      //    single in-tx verification, conditional bindNewQueueDispatches, <= 3 network round trips.
      let edgeCheckoutCount = 0;
      const edgeSpyPool = new Proxy(apiPool, {
        get(target, prop) {
          if (prop === 'connect') {
            return async () => {
              edgeCheckoutCount += 1;
              return target.connect();
            };
          }
          const value: unknown = Reflect.get(target, prop, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
      const edgeVerifier = createAttemptCredentialVerifier(edgeSpyPool);
      const edgeVerified = await edgeVerifier.verify({
        workerPrincipalId: principalWorker,
        attemptTokenHeader: rawAttemptToken,
        attemptId,
        requestId: randomUUID(),
        correlationId: randomUUID(),
      });
      expect(edgeVerified.attemptId).toBe(attemptId);
      expect(edgeCheckoutCount).toBe(0);

      // Measure actual wire round trips (distinct flush cycles) for executeWorkerStep.
      let roundTrips = 0;
      let batchOpen = false;
      const executedSql: string[] = [];
      const rtInstrumentedPool = new Proxy(apiPool, {
        get(target, prop) {
          if (prop === 'connect') {
            return async () => {
              const client = await target.connect();
              const originalQuery = client.query.bind(client);
              return new Proxy(client, {
                get(cTarget, cProp) {
                  if (cProp === 'query') {
                    return (...args: unknown[]) => {
                      const text =
                        typeof args[0] === 'string'
                          ? args[0]
                          : ((args[0] as { text?: string })?.text ?? '');
                      executedSql.push(text);
                      if (!batchOpen) {
                        batchOpen = true;
                        roundTrips += 1;
                        queueMicrotask(() => {
                          batchOpen = false;
                        });
                      }
                      return Reflect.apply(originalQuery, cTarget, args);
                    };
                  }
                  const val: unknown = Reflect.get(cTarget, cProp, cTarget);
                  return typeof val === 'function' ? val.bind(cTarget) : val;
                },
              });
            };
          }
          const value: unknown = Reflect.get(target, prop, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });

      const queueSpy = createCountingQueue();
      const workerIdentity: TransactionContextIdentity = {
        scope: 'worker',
        principalId: principalWorker,
        requestId: randomUUID(),
        correlationId: randomUUID(),
        attemptId,
        attemptToken: rawAttemptToken,
      };

      const stepOutcome = await executeWorkerStep(
        rtInstrumentedPool,
        workerIdentity,
        async ({ client, verifiedAttempt }) => {
          expect(verifiedAttempt.tenantId).toBe(tenantA);
          expect(verifiedAttempt.attemptId).toBe(attemptId);
          expect(verifiedAttempt.generation).toBe(1);
          const ctx = await client.query<{ scope: string; tenantId: string; caseCount: number }>(
            `SELECT core.current_scope() AS scope,
                    core.current_tenant_id()::text AS "tenantId",
                    (SELECT count(*)::int FROM core.cases) AS "caseCount"`,
          );
          expect(ctx.rows[0]).toEqual({ scope: 'worker', tenantId: tenantA, caseCount: 1 });
          return { result: { heartbeat: 'ok' }, dispatchesCreated: 0 };
        },
        { queue: queueSpy, expectedGeneration: 1 },
      );

      expect(stepOutcome.result).toEqual({ heartbeat: 'ok' });
      expect(stepOutcome.dispatchesCreated).toBe(0);
      expect(roundTrips).toBeLessThanOrEqual(3);
      expect(queueSpy.ensureQueue).not.toHaveBeenCalled();
      expect(queueSpy.send).not.toHaveBeenCalled();
      expect(executedSql.some((s) => s.includes('to_regprocedure'))).toBe(false);
      expect(executedSql.some((s) => s.includes('bind_worker_attempt'))).toBe(false);
      expect(executedSql.some((s) => s.includes('begin_request'))).toBe(false);
      expect(executedSql.filter((s) => s.includes('core.verify_worker_attempt'))).toHaveLength(1);

      // Invalid attempt token fails closed in-transaction with stale_attempt.
      await expect(
        executeWorkerStep(
          apiPool,
          { ...workerIdentity, attemptToken: 'wrong-attempt-token' },
          async () => ({ result: { neverReached: true } }),
        ),
      ).rejects.toMatchObject({ code: 'stale_attempt' });
    } finally {
      await apiPool.end().catch(() => undefined);
      await adminPool.end().catch(() => undefined);
      await composeReset({ paths, env }).catch(() => undefined);
    }
  }, 180_000);
});
