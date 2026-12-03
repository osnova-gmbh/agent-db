import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type {
  ApiTransactionalQueuePort,
  CoordinatorTimerQueuePort,
  QueueSqlExecutor,
} from '@agentdb/application';
import { assumeQueueRole, bindNewQueueDispatches } from './queue-delivery/bind-new.js';
import { assertOriginalDeadline, lockedQueueDeadline } from './queue-delivery/transaction.js';
import { CommandError, queryOne } from './sql.js';
import { rollbackForReuse } from './connection-recovery.js';

const TIMER_QUEUE = 'agentdb.timer';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuid(value: unknown, name: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new CommandError('validation_failed', name);
  }
  return value;
}

function sqlExecutor(client: PoolClient): QueueSqlExecutor {
  return { executeSql: async (sql, values) => ({ rows: (await client.query(sql, values)).rows }) };
}

/** Each call fetches and settles at most one trusted delayed timer delivery. */
export function createCoordinatorTimerQueue(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
): CoordinatorTimerQueuePort {
  return {
    capability: 'coordinator-timer-queue',
    async releaseDue() {
      const client = await pool.connect();
      let discard = false;
      try {
        await client.query('BEGIN');
        await client.query('SELECT set_config($1,$2,true)', [
          'agentdb.queue_transaction_nonce',
          randomUUID(),
        ]);
        await assumeQueueRole(client, 'agentdb_queue_coordinator');
        await client.query('SELECT core.queue_require_recovery_active()');
        const db = sqlExecutor(client);
        await queue.ensureQueue(TIMER_QUEUE);
        const job = await queue.fetch(TIMER_QUEUE, db);
        if (!job) {
          await client.query('COMMIT');
          return 0;
        }
        const tenantId = uuid(job.data['tenantId'], 'timer tenant');
        const timerId = uuid(job.data['timerId'], 'timer id');
        const waitId = uuid(job.data['waitId'], 'timer wait');
        const deadline = await lockedQueueDeadline(client, TIMER_QUEUE, job.id, job.retryCount);
        const row = await queryOne<{ result: { fired: boolean } }>(
          client,
          `SELECT core.queue_release_timer(
            $1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::integer) AS result`,
          [tenantId, timerId, waitId, job.id, job.retryCount],
        );
        if (!row?.result || typeof row.result.fired !== 'boolean') {
          throw new CommandError('invalid_transition', 'timer release');
        }
        await bindNewQueueDispatches(client, queue, 'agentdb_queue_coordinator');
        await assertOriginalDeadline(client, deadline);
        if ((await queue.complete(TIMER_QUEUE, job.id, db)) !== 1) {
          throw new CommandError('stale_attempt', 'timer acknowledgement');
        }
        await assertOriginalDeadline(client, deadline);
        await client.query('COMMIT');
        return row.result.fired ? 1 : 0;
      } catch (error) {
        discard = !(await rollbackForReuse(client, error));
        throw error;
      } finally {
        client.release(discard);
      }
    },
  };
}
