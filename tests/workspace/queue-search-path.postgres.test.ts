import { randomUUID } from 'node:crypto';
import pg from 'pg';
import type { ApiRequestUnitOfWorkPort } from '@agentdb/application';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createApiQueueDelivery,
  createApiRequestUnitOfWork,
  createCoordinatorActionQueue,
  createCoordinatorTimerQueue,
} from '../../packages/database/src/index.ts';
import { bindNewQueueDispatches } from '../../packages/database/src/queue-delivery/bind-new.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { createAdminHttpServer } from '../../services/api/src/http.ts';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';

describe('pg-boss SQL in core-pool transactions', () => {
  let stack: GovernanceStack;
  let coordinatorPool: pg.Pool;
  let apiPool: pg.Pool;
  let adapters: ReturnType<typeof createPgBossAdapters>;

  beforeAll(async () => {
    stack = await startGovernanceStack('queue_search_path', 18891);
    coordinatorPool = new pg.Pool({
      ...stack.apiConnection,
      user: 'agentdb_coordinator',
      options: '-c search_path=core,pg_catalog',
    });
    apiPool = new pg.Pool({
      ...stack.apiConnection,
      user: 'agentdb_api',
      options: '-c search_path=core,pg_catalog',
    });
    adapters = createPgBossAdapters({
      host: String(stack.apiConnection.host),
      port: Number(stack.apiConnection.port),
      database: String(stack.apiConnection.database),
      user: 'agentdb_queue_coordinator',
      password: String(stack.apiConnection.password),
    });
  }, 120_000);

  afterAll(async () => {
    await adapters?.stop();
    await coordinatorPool?.end();
    await apiPool?.end();
    await stack?.stop();
  }, 120_000);

  it('fetches empty action dispatch and reconcile queues under the coordinator queue role', async () => {
    const queue = adapters.createTransactionalApiQueue();
    const actions = createCoordinatorActionQueue(coordinatorPool, queue);
    expect(await actions.claim('dispatch')).toBeUndefined();
    expect(await actions.claim('reconcile')).toBeUndefined();
  });

  it('fetches an empty timer queue under the coordinator queue role', async () => {
    const queue = adapters.createTransactionalApiQueue();
    const timers = createCoordinatorTimerQueue(coordinatorPool, queue);
    expect(await timers.releaseDue()).toBe(0);
  });

  it.each([
    ['agentdb_api', 'agentdb_queue_api'],
    ['agentdb_coordinator', 'agentdb_queue_coordinator'],
  ] as const)(
    'bindNewQueueDispatches removes core.now shadowing for %s',
    async (coreRole, queueRole) => {
      const pool = coreRole === 'agentdb_api' ? apiPool : coordinatorPool;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('agentdb.queue_transaction_nonce',$1,true)", [
          randomUUID(),
        ]);
        const queue = adapters.createTransactionalApiQueue();
        await bindNewQueueDispatches(client, queue, queueRole);
        const selected = await client.query(
          "SELECT current_user AS role,current_setting('search_path') AS path,now() AS now",
        );
        expect(selected.rows[0]).toMatchObject({
          role: queueRole,
          path: 'pg_catalog, pgboss',
        });
        expect(selected.rows[0]?.now).toBeInstanceOf(Date);
        // The real pg-boss send uses the same checked-out core-pool transaction.
        const db = {
          executeSql: async (sql: string, values?: unknown[]) => ({
            rows: (await client.query(sql, values)).rows,
          }),
        };
        await queue.ensureQueue('agentdb.action.dispatch');
        expect(
          await queue.send(
            'agentdb.action.dispatch',
            { kind: 'queue-search-path-smoke' },
            { retryLimit: 1, retryDelay: 60 },
            db,
          ),
        ).toMatch(/^[0-9a-f-]{36}$/);
      } finally {
        await client.query('ROLLBACK').catch(() => undefined);
        client.release();
      }
    },
  );

  async function withQueueClient(
    role: 'agentdb_queue_api' | 'agentdb_queue_coordinator',
    action: (client: pg.PoolClient) => Promise<void>,
    nonce: string = randomUUID(),
  ): Promise<void> {
    const pool = role === 'agentdb_queue_api' ? apiPool : coordinatorPool;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('agentdb.queue_transaction_nonce',$1,true)", [nonce]);
      await client.query(`SET LOCAL ROLE ${role}`);
      await client.query('SET LOCAL search_path = pg_catalog, pgboss');
      await action(client);
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
    }
  }

  it.each(['agentdb_queue_api', 'agentdb_queue_coordinator'] as const)(
    'binds an empty target set for %s',
    async (role) => {
      await withQueueClient(role, async (client) => {
        const queue = adapters.createTransactionalApiQueue();
        expect(await bindNewQueueDispatches(client, queue, role)).toBe(0);
      });
    },
  );

  it.each(['agentdb_queue_api', 'agentdb_queue_coordinator'] as const)(
    'rejects a missing transaction nonce for %s',
    async (role) => {
      await withQueueClient(
        role,
        async (client) => {
          const queue = adapters.createTransactionalApiQueue();
          await expect(bindNewQueueDispatches(client, queue, role)).rejects.toMatchObject({
            code: 'permission_denied',
          });
        },
        '',
      );
    },
  );

  it.each(['agentdb_queue_api', 'agentdb_queue_coordinator'] as const)(
    'rejects target collection during recovery freeze for %s',
    async (role) => {
      await stack.ownerQuery(
        "UPDATE core.recovery_state SET mode='freeze' WHERE state_key='singleton'",
      );
      try {
        await withQueueClient(role, async (client) => {
          const queue = adapters.createTransactionalApiQueue();
          await expect(bindNewQueueDispatches(client, queue, role)).rejects.toMatchObject({
            code: 'permission_denied',
          });
        });
      } finally {
        await stack.ownerQuery(
          "UPDATE core.recovery_state SET mode='active' WHERE state_key='singleton'",
        );
      }
    },
  );

  it('reads active and frozen recovery status through a read-only API-role connection', async () => {
    const readOnlyPool = new pg.Pool({
      ...stack.apiConnection,
      user: 'agentdb_api',
      options: '-c default_transaction_read_only=on',
    });
    try {
      const readOnly = await readOnlyPool.query('SHOW default_transaction_read_only');
      expect(readOnly.rows[0]?.default_transaction_read_only).toBe('on');
      const unitOfWork = createApiRequestUnitOfWork(readOnlyPool);
      for (const mode of ['active', 'freeze']) {
        await stack.ownerQuery(
          "UPDATE core.recovery_state SET mode=$1 WHERE state_key='singleton'",
          [mode],
        );
        expect(await unitOfWork.readRecoveryStatus!()).toEqual({
          mode,
          dispatchFrozen: mode === 'freeze',
        });
      }
    } finally {
      await stack.ownerQuery(
        "UPDATE core.recovery_state SET mode='active' WHERE state_key='singleton'",
      );
      await readOnlyPool.end();
    }
  });

  it('rejects a real HTTP claim when recovery freezes after the read-only preflight', async () => {
    const queuePool = new pg.Pool({ ...stack.apiConnection, user: 'agentdb_queue_api' });
    const unitOfWork = createApiRequestUnitOfWork(apiPool);
    let preflightObserved = false;
    const racingUnitOfWork: ApiRequestUnitOfWorkPort = {
      ...unitOfWork,
      async readRecoveryStatus() {
        const status = await unitOfWork.readRecoveryStatus!();
        expect(status.dispatchFrozen).toBe(false);
        await stack.ownerQuery(
          "UPDATE core.recovery_state SET mode='freeze' WHERE state_key='singleton'",
        );
        preflightObserved = true;
        return status;
      },
    };
    const server = createAdminHttpServer({
      port: 0,
      unitOfWork: racingUnitOfWork,
      queueDelivery: createApiQueueDelivery(queuePool, adapters.createTransactionalApiQueue()),
      auth: createIntegrationTestAuthPorts(apiPool),
    });
    try {
      await server.listen();
      const response = await fetch(`${server.address()}/v1/worker/claims`, {
        method: 'POST',
        headers: { ...stack.worker('worker-1', randomUUID()), 'content-type': 'application/json' },
        body: JSON.stringify({ poolId: stack.ids.pool }),
        signal: AbortSignal.timeout(10_000),
      });
      expect(preflightObserved).toBe(true);
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ code: 'permission_denied', retryable: true });
    } finally {
      await stack.ownerQuery(
        "UPDATE core.recovery_state SET mode='active' WHERE state_key='singleton'",
      );
      await server.close().catch(() => undefined);
      await queuePool.end();
    }
  });

  it('rolls back request-context writes after an empty HTTP claim', async () => {
    const queuePool = new pg.Pool({ ...stack.apiConnection, user: 'agentdb_queue_api' });
    const requestId = randomUUID();
    const auth = createIntegrationTestAuthPorts(apiPool);
    const worker = await auth.poolWorkerCredential.verify({
      authorizationHeader: 'Bearer worker-secret',
      requestId,
      correlationId: requestId,
    });
    const readContexts = () =>
      stack.ownerQuery(
        `SELECT backend_pid,xact_id::text,scope,tenant_id,principal_id,request_id,correlation_id,attempt_id,established_at
       FROM core.request_contexts WHERE principal_id=$1::uuid ORDER BY backend_pid,request_id`,
        [worker.workerPrincipalId],
      );
    const before = await readContexts();
    const server = createAdminHttpServer({
      port: 0,
      unitOfWork: createApiRequestUnitOfWork(apiPool),
      queueDelivery: createApiQueueDelivery(queuePool, adapters.createTransactionalApiQueue()),
      auth,
    });
    try {
      await server.listen();
      const response = await fetch(`${server.address()}/v1/worker/claims`, {
        method: 'POST',
        headers: {
          ...stack.worker('worker-1', randomUUID()),
          'x-agentdb-request-id': requestId,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ poolId: stack.ids.pool }),
        signal: AbortSignal.timeout(10_000),
      });
      expect(response.status).toBe(204);
      expect((await readContexts()).rows).toEqual(before.rows);
    } finally {
      await server.close().catch(() => undefined);
      await queuePool.end();
    }
  });
});
