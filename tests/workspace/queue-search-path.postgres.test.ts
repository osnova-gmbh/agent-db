import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createCoordinatorActionQueue,
  createCoordinatorTimerQueue,
} from '../../packages/database/src/index.ts';
import { bindNewQueueDispatches } from '../../packages/database/src/queue-delivery/bind-new.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';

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
            {
              tenantId: randomUUID(),
              actionId: randomUUID(),
              kind: 'dispatch',
              transitionVersion: '1',
              businessKey: `action:${randomUUID()}`,
            },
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
});
