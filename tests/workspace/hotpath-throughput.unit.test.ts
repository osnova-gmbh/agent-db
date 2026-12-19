import { EventEmitter } from 'node:events';
import type { Pool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { ApiTransactionalQueuePort } from '@agentdb/application';
import {
  AUTH_REVOCATION_CHANNEL,
  DEFAULT_AUTH_CACHE_TTL_MS,
  bindNewQueueDispatchesIfNeeded,
  countCreatedDispatches,
  createApiRequestUnitOfWork,
  createAttemptCredentialVerifier,
  createPrincipalMembershipDirectory,
  createReadOnlyUnitOfWork,
  executeWorkerStep,
  hashAttemptToken,
  readOnlyUnitOfWork,
  type RevocationListenerClient,
  type TransactionContextIdentity,
} from '../../packages/database/src/index.ts';

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const PRINCIPAL_A = '22222222-2222-4222-8222-222222222222';
const GROUP_1 = '33333333-3333-4333-8333-333333333333';
const GROUP_2 = '44444444-4444-4444-8444-444444444444';
const ATTEMPT_1 = '55555555-5555-4555-8555-555555555555';
const WORK_ITEM_1 = '66666666-6666-4666-8666-666666666666';
const RUN_1 = '77777777-7777-4777-8777-777777777777';
const REQUEST_1 = '88888888-8888-4888-8888-888888888888';
const CORRELATION_1 = '99999999-9999-4999-8999-999999999999';

function createMockQueue(): ApiTransactionalQueuePort & {
  ensureQueue: ReturnType<typeof vi.fn>;
  send: ReturnType<typeof vi.fn>;
} {
  return {
    capability: 'api-transactional-queue',
    start: vi.fn(async () => undefined),
    ensureQueue: vi.fn(async () => undefined),
    send: vi.fn(async () => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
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

class FakeListenerClient extends EventEmitter implements RevocationListenerClient {
  readonly queries: string[] = [];
  ended = false;

  async query(text: string): Promise<{ rows: never[] }> {
    this.queries.push(text);
    return { rows: [] };
  }

  async end(): Promise<void> {
    this.ended = true;
  }
}

describe('zero-WAL readOnlyUnitOfWork and pipelined GUC unit of work', () => {
  it('pipelines BEGIN TRANSACTION READ ONLY with the 4 transaction-local GUCs and no core.request_contexts', async () => {
    const calls: Array<{ sql: string; values?: unknown[] }> = [];
    const release = vi.fn();
    const pool = {
      connect: vi.fn(async () => ({
        query: vi.fn(async (sql: string, values?: unknown[]) => {
          calls.push({ sql, ...(values ? { values } : {}) });
          if (sql.includes('SELECT 1 AS ok')) return { rows: [{ ok: 1 }] };
          return { rows: [] };
        }),
        release,
      })),
    } as unknown as Pool;

    const identity: TransactionContextIdentity = {
      scope: 'tenant',
      tenantId: TENANT_A,
      principalId: PRINCIPAL_A,
      requestId: REQUEST_1,
      correlationId: CORRELATION_1,
      groupIds: [GROUP_1, GROUP_2],
    };

    const result = await readOnlyUnitOfWork(pool, identity, async (scope) => {
      const res = await scope.client.query<{ ok: number }>('SELECT 1 AS ok');
      return res.rows[0]?.ok;
    });

    expect(result).toBe(1);
    expect(calls[0]?.sql).toBe('BEGIN TRANSACTION READ ONLY');
    expect(calls[1]?.sql).toContain("set_config('agentdb.scope', $1, true)");
    expect(calls[1]?.sql).toContain("set_config('agentdb.tenant_id', $2, true)");
    expect(calls[1]?.sql).toContain("set_config('agentdb.principal_id', $3, true)");
    expect(calls[1]?.sql).toContain("set_config('agentdb.group_ids', $4, true)");
    expect(calls[1]?.values).toEqual(['tenant', TENANT_A, PRINCIPAL_A, `{${GROUP_1},${GROUP_2}}`]);
    expect(
      calls.some((c) => c.sql.includes('request_contexts') || c.sql.includes('begin_request')),
    ).toBe(false);
    expect(calls.at(-1)?.sql).toBe('COMMIT');
    expect(release).toHaveBeenCalledWith(false);
  });

  it('rejects writes inside readOnlyUnitOfWork and classifies PostgreSQL 25006 as permission_denied', async () => {
    const release = vi.fn();
    const pool = {
      connect: vi.fn(async () => ({
        query: vi.fn(async (sql: string) => {
          if (sql.startsWith('INSERT')) {
            throw Object.assign(new Error('cannot execute INSERT in a read-only transaction'), {
              code: '25006',
            });
          }
          return { rows: [] };
        }),
        release,
      })),
    } as unknown as Pool;

    const roUow = createReadOnlyUnitOfWork(pool);
    await expect(
      roUow.run(
        {
          scope: 'tenant',
          tenantId: TENANT_A,
          principalId: PRINCIPAL_A,
          requestId: REQUEST_1,
          correlationId: CORRELATION_1,
        },
        async (scope) => scope.client.query('INSERT INTO core.cases VALUES (1)'),
      ),
    ).rejects.toMatchObject({ code: 'permission_denied', detail: 'read-only transaction' });
    expect(release).toHaveBeenCalledWith(false);
  });

  it('pipelines BEGIN with GUC context on write unit-of-work and skips bindNewQueueDispatches when dispatchesCreated is 0', async () => {
    const calls: string[] = [];
    const queue = createMockQueue();
    const pool = {
      connect: vi.fn(async () => ({
        query: vi.fn(async (sql: string) => {
          calls.push(sql);
          return { rows: [{ result: { ok: true } }] };
        }),
        release: vi.fn(),
      })),
    } as unknown as Pool;

    const uow = createApiRequestUnitOfWork(pool, { queue });
    await uow.run(
      {
        scope: 'tenant',
        tenantId: TENANT_A,
        principalId: PRINCIPAL_A,
        requestId: REQUEST_1,
        correlationId: CORRELATION_1,
      },
      async () => ({ ok: true }),
    );

    expect(calls[0]).toBe('BEGIN');
    expect(calls[1]).toContain("set_config('agentdb.scope', $1, true)");
    expect(calls[1]).toContain("set_config('agentdb.queue_transaction_nonce', $5, true)");
    expect(calls.some((sql) => sql.includes('SET LOCAL ROLE'))).toBe(false);
    expect(calls.at(-1)).toBe('COMMIT');
    expect(queue.ensureQueue).not.toHaveBeenCalled();
    expect(queue.send).not.toHaveBeenCalled();
  });
});

describe('3-round-trip worker steps and single in-transaction attempt verification', () => {
  it('skips separate pool checkout in createAttemptCredentialVerifier for attempt-keyed routes', async () => {
    const connect = vi.fn();
    const pool = { connect } as unknown as Pool;
    const verifier = createAttemptCredentialVerifier(pool);
    const verified = await verifier.verify({
      workerPrincipalId: PRINCIPAL_A,
      attemptTokenHeader: 'worker-secret-token',
      attemptId: ATTEMPT_1,
      requestId: REQUEST_1,
      correlationId: CORRELATION_1,
    });
    expect(verified).toEqual({
      attemptId: ATTEMPT_1,
      generation: 0,
      workerPrincipalId: PRINCIPAL_A,
      requestId: REQUEST_1,
      correlationId: CORRELATION_1,
    });
    expect(connect).not.toHaveBeenCalled();
  });

  it('verifies attempt token once in-transaction with zero to_regprocedure and skips bindNewQueueDispatches when dispatchesCreated === 0', async () => {
    const token = 'secret-attempt-token-1c';
    const expectedHash = hashAttemptToken(token);
    const calls: Array<{ sql: string; values?: unknown[] }> = [];
    const queue = createMockQueue();

    const pool = {
      connect: vi.fn(async () => ({
        query: vi.fn(async (sql: string, values?: unknown[]) => {
          calls.push({ sql, ...(values ? { values } : {}) });
          if (sql.includes('core.verify_worker_attempt')) {
            expect(values?.[0]).toBe(ATTEMPT_1);
            expect(Buffer.isBuffer(values?.[1])).toBe(true);
            expect((values?.[1] as Buffer).equals(expectedHash)).toBe(true);
            return {
              rows: [
                {
                  tenantId: TENANT_A,
                  attemptId: ATTEMPT_1,
                  workItemId: WORK_ITEM_1,
                  runId: RUN_1,
                  generation: 2,
                  leaseExpiresAt: new Date(Date.now() + 60_000).toISOString(),
                },
              ],
            };
          }
          return { rows: [{ updated: true }] };
        }),
        release: vi.fn(),
      })),
    } as unknown as Pool;

    const execution = await executeWorkerStep(
      pool,
      {
        scope: 'worker',
        tenantId: TENANT_A,
        principalId: PRINCIPAL_A,
        requestId: REQUEST_1,
        correlationId: CORRELATION_1,
        attemptId: ATTEMPT_1,
        attemptToken: token,
      },
      async ({ client, verifiedAttempt }) => {
        expect(verifiedAttempt.generation).toBe(2);
        await client.query('SELECT 1 AS heartbeat');
        return { result: { ack: true }, dispatchesCreated: 0 };
      },
      { queue, expectedGeneration: 2 },
    );

    expect(execution.result).toEqual({ ack: true });
    expect(execution.dispatchesCreated).toBe(0);
    expect(calls.some((c) => c.sql.includes('to_regprocedure'))).toBe(false);
    expect(calls.some((c) => c.sql.includes('bind_worker_attempt'))).toBe(false);
    expect(calls.some((c) => c.sql.includes('queue_delivery_target'))).toBe(false);
    expect(calls.some((c) => c.sql.includes('SET LOCAL ROLE'))).toBe(false);
    expect(calls.filter((c) => c.sql.includes('core.verify_worker_attempt'))).toHaveLength(1);
    expect(calls.at(-1)?.sql).toBe('COMMIT');
    expect(queue.ensureQueue).not.toHaveBeenCalled();
  });

  it('calls bindNewQueueDispatches ONLY when dispatchesCreated > 0', async () => {
    expect(countCreatedDispatches({ ok: true })).toBe(0);
    expect(countCreatedDispatches({ dispatchesCreated: 0 })).toBe(0);
    expect(countCreatedDispatches({ dispatchesCreated: 2 })).toBe(2);
    expect(countCreatedDispatches({ dispatches: ['a', 'b'] })).toBe(2);

    const calls: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        calls.push(sql);
        return { rows: [{ targets: [] }] };
      }),
    } as unknown as PoolClient;
    const queue = createMockQueue();

    expect(await bindNewQueueDispatchesIfNeeded(client, queue, 'agentdb_queue_api', 0)).toBe(0);
    expect(calls).toHaveLength(0);

    await bindNewQueueDispatchesIfNeeded(client, queue, 'agentdb_queue_api', 1);
    expect(calls[0]).toBe('SET LOCAL ROLE agentdb_queue_api');
  });
});

describe('auth/grant 3s TTL in-process cache with LISTEN agentdb_revocation and reconnect flush', () => {
  it('caches principal/memberships/grants for 3s TTL, invalidates immediately on NOTIFY, and flushes on disconnect/reconnect', async () => {
    let nowMs = 10_000;
    let grantVersion = 1;
    let queryCount = 0;

    const listeners: FakeListenerClient[] = [];
    const pool = {
      connect: vi.fn(async () => ({
        query: vi.fn(async (sql: string) => {
          if (sql.includes('FROM matched m')) {
            queryCount += 1;
            return {
              rows: [
                {
                  principalId: PRINCIPAL_A,
                  kind: 'service',
                  status: 'active',
                  memberships: [{ tenantId: TENANT_A }],
                  grants: [
                    {
                      grantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                      tenantId: TENANT_A,
                      capability: `cases.read.v${grantVersion}`,
                      scope: {},
                    },
                  ],
                  groupIds: [GROUP_1],
                },
              ],
            };
          }
          return { rows: [] };
        }),
        release: vi.fn(),
      })),
    } as unknown as Pool;

    const directory = createPrincipalMembershipDirectory(pool, {
      cacheTtlMs: DEFAULT_AUTH_CACHE_TTL_MS,
      now: () => nowMs,
      reconnectBaseDelayMs: 20,
      reconnectMaxDelayMs: 50,
      createListenerClient: async () => {
        const client = new FakeListenerClient();
        listeners.push(client);
        return client;
      },
    });

    expect(DEFAULT_AUTH_CACHE_TTL_MS).toBe(3_000);
    await directory.startInvalidationListener();
    expect(directory.isListening()).toBe(true);
    expect(listeners[0]?.queries).toContain(`LISTEN ${AUTH_REVOCATION_CHANNEL}`);

    // First lookup hits DB; second within 3s hits in-process cache.
    const first = await directory.resolvePrincipalWithGrants('https://issuer.test', 'svc-1');
    expect(first.grants[0]?.capability).toBe('cases.read.v1');
    expect(queryCount).toBe(1);

    nowMs += 2_500;
    const cached = await directory.resolvePrincipalWithGrants('https://issuer.test', 'svc-1');
    expect(cached.grants[0]?.capability).toBe('cases.read.v1');
    expect(queryCount).toBe(1);

    // NOTIFY agentdb_revocation invalidates immediately before the 3s TTL expires.
    grantVersion = 2;
    listeners[0]?.emit('notification', {
      channel: AUTH_REVOCATION_CHANNEL,
      payload: JSON.stringify({
        table: 'capability_grants',
        op: 'UPDATE',
        principalId: PRINCIPAL_A,
        tenantId: TENANT_A,
      }),
    });

    const refreshed = await directory.resolvePrincipalWithGrants('https://issuer.test', 'svc-1');
    expect(refreshed.grants[0]?.capability).toBe('cases.read.v2');
    expect(queryCount).toBe(2);

    // Connection drop immediately flushes cache and schedules reconnect.
    expect(directory.getCacheSize()).toBeGreaterThan(0);
    listeners[0]?.emit('error', new Error('connection terminated unexpectedly'));
    expect(directory.isListening()).toBe(false);
    expect(directory.getCacheSize()).toBe(0);

    // Wait for automatic reconnect and confirm cache is still flushed after reconnect.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(directory.isListening()).toBe(true);
    expect(listeners.length).toBeGreaterThanOrEqual(2);
    expect(listeners.at(-1)?.queries).toContain(`LISTEN ${AUTH_REVOCATION_CHANNEL}`);

    // TTL expiry after 3s refetches even without NOTIFY.
    grantVersion = 3;
    const beforeExpiry = await directory.resolvePrincipalWithGrants('https://issuer.test', 'svc-1');
    expect(beforeExpiry.grants[0]?.capability).toBe('cases.read.v3');
    expect(queryCount).toBe(3);

    grantVersion = 4;
    nowMs += 3_001;
    const afterExpiry = await directory.resolvePrincipalWithGrants('https://issuer.test', 'svc-1');
    expect(afterExpiry.grants[0]?.capability).toBe('cases.read.v4');
    expect(queryCount).toBe(4);

    await directory.close();
    expect(directory.isListening()).toBe(false);
    expect(directory.getCacheSize()).toBe(0);
  });
});
