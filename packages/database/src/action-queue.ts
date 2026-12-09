import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type {
  ApiTransactionalQueuePort,
  CoordinatorActionClaim,
  CoordinatorActionQueuePort,
  QueueSqlExecutor,
} from '@agentdb/application';
import { assumeQueueRole, bindNewQueueDispatches } from './queue-delivery/bind-new.js';
import { assertOriginalDeadline, type QueueDeadline } from './queue-delivery/transaction.js';
import { CommandError, queryOne } from './sql.js';
import { rollbackForReuse } from './connection-recovery.js';

type ActionKind = 'dispatch' | 'reconcile';

function required(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new CommandError('validation_failed', name);
  }
  return value;
}

function number(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new CommandError('validation_failed', name);
  }
  return value;
}

function sqlExecutor(client: PoolClient): QueueSqlExecutor {
  return { executeSql: async (sql, values) => ({ rows: (await client.query(sql, values)).rows }) };
}

async function inQueueTransaction<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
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
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    discard = !(await rollbackForReuse(client, error));
    throw error;
  } finally {
    client.release(discard);
  }
}

function claimFrom(raw: Record<string, unknown>): CoordinatorActionClaim {
  const claim: CoordinatorActionClaim = {
    tenantId: required(raw['tenantId'], 'tenantId'),
    actionId: required(raw['actionId'], 'actionId'),
    attemptId: required(raw['attemptId'], 'attemptId'),
    generation: number(raw['generation'], 'generation'),
    queueName: required(raw['queueName'], 'queueName'),
    jobId: required(raw['jobId'], 'jobId'),
    deliveryGeneration: number(raw['deliveryGeneration'], 'deliveryGeneration'),
    provider: required(raw['provider'], 'provider'),
    operation: required(raw['operation'], 'operation'),
    credentialAccount: required(raw['credentialAccount'], 'credentialAccount'),
    idempotencyKey: required(raw['idempotencyKey'], 'idempotencyKey'),
    inputSha256: required(raw['inputSha256'], 'inputSha256'),
    ...(typeof raw['dispatchToken'] === 'string' ? { dispatchToken: raw['dispatchToken'] } : {}),
  };
  return claim;
}

function jobSelector(data: Readonly<Record<string, unknown>>, kind: ActionKind) {
  if (data['kind'] !== kind) throw new CommandError('validation_failed', 'action job kind');
  const tenantId = required(data['tenantId'], 'tenantId');
  const actionId = required(data['actionId'], 'actionId');
  const transitionVersion = required(data['transitionVersion'], 'transitionVersion');
  if (
    !/^[0-9a-f-]{36}$/i.test(tenantId) ||
    !/^[0-9a-f-]{36}$/i.test(actionId) ||
    !/^\d+$/.test(transitionVersion)
  ) {
    throw new CommandError('validation_failed', 'action job selector');
  }
  return { tenantId, actionId, transitionVersion };
}

/** Production coordinator action work starts only with a fetched pg-boss job. */
export function createCoordinatorActionQueue(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
): CoordinatorActionQueuePort {
  return {
    capability: 'coordinator-action-queue',
    async claim(kind) {
      return inQueueTransaction(pool, async (client) => {
        const db = sqlExecutor(client);
        const queueName = `agentdb.action.${kind}`;
        await queue.ensureQueue(queueName);
        const fetched = await queue.fetch(queueName, db);
        if (!fetched) return undefined;
        const { tenantId, actionId, transitionVersion } = jobSelector(fetched.data, kind);
        const row = await queryOne<{ claim: Record<string, unknown> }>(
          client,
          `SELECT core.queue_claim_action_delivery($1::uuid,$2::uuid,$3,
            $4::bigint,$5::uuid,$6::integer) AS claim`,
          [tenantId, actionId, kind, transitionVersion, fetched.id, fetched.retryCount],
        );
        const result = row?.claim ?? {};
        if (result['disposition'] === 'claimed') return claimFrom(result);
        if (result['disposition'] === 'reconcile') {
          await bindNewQueueDispatches(client, queue, 'agentdb_queue_coordinator');
        }
        const affected =
          result['disposition'] === 'defer'
            ? await queue.fail(queueName, fetched.id, db)
            : await queue.complete(queueName, fetched.id, db);
        if (affected !== 1) throw new CommandError('stale_attempt', 'action queue claim');
        return undefined;
      });
    },
    async heartbeat(claim) {
      await inQueueTransaction(pool, async (client) => {
        const row = await queryOne<{ target: QueueDeadline }>(
          client,
          'SELECT core.queue_action_delivery_target($1::uuid) AS target',
          [claim.attemptId],
        );
        const delivery = row?.target;
        if (
          !delivery ||
          delivery['queueName'] !== claim.queueName ||
          delivery['jobId'] !== claim.jobId ||
          delivery['retryCount'] !== claim.deliveryGeneration
        ) {
          throw new CommandError('stale_attempt', 'action queue heartbeat');
        }
        const affected = await queue.touch(claim.queueName, claim.jobId, sqlExecutor(client));
        if (affected !== 1) throw new CommandError('stale_attempt', 'action queue heartbeat');
        // Touch must not revive a delivery that expired while this transaction ran.
        await assertOriginalDeadline(client, delivery);
      });
    },
    async settle(claim, kind, result) {
      if (claim.queueName !== `agentdb.action.${kind}`) {
        throw new CommandError('validation_failed', 'action queue kind');
      }
      await inQueueTransaction(pool, async (client) => {
        const db = sqlExecutor(client);
        const target = await queryOne<{ target: Record<string, unknown> }>(
          client,
          'SELECT core.queue_action_delivery_target($1::uuid) AS target',
          [claim.attemptId],
        );
        const delivery = target?.target;
        if (
          !delivery ||
          delivery['jobId'] !== claim.jobId ||
          delivery['retryCount'] !== claim.deliveryGeneration
        ) {
          throw new CommandError('stale_attempt', 'action queue settlement');
        }
        const settled = await queryOne<{ settled: Record<string, unknown> }>(
          client,
          `SELECT core.queue_record_action_delivery(
            $1::uuid,$2::uuid,$3::uuid,$4::integer,$5,$6) AS settled`,
          [claim.tenantId, claim.actionId, claim.attemptId, claim.generation, kind, result],
        );
        const effectiveOutcome = settled?.settled['queueOutcome'];
        if (typeof effectiveOutcome !== 'string') {
          throw new CommandError('invalid_transition', 'action queue outcome');
        }
        await bindNewQueueDispatches(client, queue, 'agentdb_queue_coordinator');
        const deadlines = await queryOne<{ live: boolean }>(
          client,
          `SELECT clock_timestamp()< $1::timestamptz
            AND ($2::timestamptz IS NULL OR clock_timestamp()< $2::timestamptz) AS live`,
          [delivery['expirationDeadline'], delivery['heartbeatDeadline']],
        );
        if (!deadlines?.live) throw new CommandError('stale_attempt', 'action queue deadline');
        const affected =
          kind === 'reconcile' && effectiveOutcome === 'unknown'
            ? await queue.fail(claim.queueName, claim.jobId, db)
            : await queue.complete(claim.queueName, claim.jobId, db);
        if (affected !== 1) throw new CommandError('stale_attempt', 'action queue settlement');
      });
    },
    async releaseIfDead(claim) {
      // Fenced on the fetched job id and delivery generation; the SQL closes the
      // attempt only when that pg-boss job is terminal, missing or expired at its
      // last retry, and returns not_dead for a live delivery.
      await inQueueTransaction(pool, async (client) => {
        await client.query(
          'SELECT core.queue_release_dead_action_delivery($1::uuid,$2::uuid,$3::integer)',
          [claim.attemptId, claim.jobId, claim.deliveryGeneration],
        );
      });
    },
  };
}
