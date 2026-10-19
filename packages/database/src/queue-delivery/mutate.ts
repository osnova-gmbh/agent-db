import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { ApiQueueDeliveryPort, ApiTransactionalQueuePort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/application';
import { createCommandPort } from '../commands/dispatch.js';
import { CommandError, queryOne } from '../sql.js';
import { bindNewQueueDispatches } from './bind-new.js';
import {
  assertOriginalDeadline,
  field,
  integer,
  type QueueDeadline,
  withQueueTransaction,
} from './transaction.js';

type Action = Parameters<ApiQueueDeliveryPort['mutate']>[1];

interface DeliveryTarget extends QueueDeadline, Record<string, unknown> {
  queueName: string;
  jobId: string;
  retryCount: number;
  attemptGeneration: number;
}

async function businessMutation(
  client: import('pg').PoolClient,
  identity: RequestIdentity,
  action: Action,
  attemptId: string,
  input: Readonly<Record<string, unknown>>,
  idempotencyKey: string,
): Promise<unknown> {
  const generation = integer(input, 'generation');
  if (action === 'fail' || (action === 'processing.outcome' && input['outcome'] === 'retry')) {
    const reason = action === 'fail' ? 'worker_failed' : field(input, 'reasonCode');
    const artifact = action === 'fail' ? null : field(input, 'resultArtifactId');
    const row = await queryOne<{ result: unknown }>(
      client,
      action === 'processing.outcome'
        ? 'SELECT core.queue_fail_processing_attempt($1::uuid,$2,$3,$4,$5::uuid) AS result'
        : 'SELECT core.queue_fail_attempt($1::uuid,$2,$3,$4,$5::uuid) AS result',
      [attemptId, generation, identity.attemptToken, reason, artifact],
    );
    return row?.result;
  }
  if (action === 'park') {
    const row = await queryOne<{ result: unknown }>(
      client,
      'SELECT core.queue_park_attempt($1::uuid,$2,$3,$4::uuid) AS result',
      [attemptId, generation, identity.attemptToken, field(input, 'checkpointId')],
    );
    return row?.result;
  }
  const command = action === 'processing.outcome' ? action : `worker.${action}`;
  return createCommandPort(client).execute({
    name: command,
    input: { ...input, attemptId, idempotencyKey },
  });
}

export async function mutateQueueDelivery(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
  identity: RequestIdentity,
  action: Action,
  attemptId: string,
  input: Readonly<Record<string, unknown>>,
  idempotencyKey: string,
): Promise<unknown> {
  if (
    identity.scope !== 'worker' ||
    identity.attemptId !== attemptId ||
    !identity.attemptToken ||
    !idempotencyKey
  ) {
    throw new CommandError('authentication_required', 'queue attempt');
  }
  return withQueueTransaction(pool, identity, async ({ client, db }) => {
    await client.query('SELECT set_config($1,$2,true)', [
      'agentdb.queue_transaction_nonce',
      randomUUID(),
    ]);
    const hash = createHash('sha256').update(JSON.stringify({ action, attemptId, input })).digest();
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `${identity.principalId}:${action}:${idempotencyKey}`,
    ]);
    const prior = await queryOne<{ receipt: { result: unknown } | null }>(
      client,
      'SELECT core.queue_mutation_replay($1::uuid,$2::uuid,$3,$4,$5,$6) AS receipt',
      [attemptId, identity.principalId, identity.attemptToken, action, idempotencyKey, hash],
    );
    if (prior?.receipt) {
      if (action === 'heartbeat') {
        const current = await queryOne<{ target: DeliveryTarget }>(
          client,
          'SELECT core.queue_delivery_target($1::uuid,$2::uuid,$3) AS target',
          [attemptId, identity.principalId, identity.attemptToken],
        );
        if (!current?.target) throw new CommandError('stale_attempt', 'queue delivery');
        await assertOriginalDeadline(client, current.target);
        const affected = await queue.touch(
          field(current.target, 'queueName'),
          field(current.target, 'jobId'),
          db,
        );
        if (affected !== 1) throw new CommandError('stale_attempt', 'queue heartbeat');
        await assertOriginalDeadline(client, current.target);
      }
      return prior.receipt.result;
    }
    const row = await queryOne<{ target: DeliveryTarget }>(
      client,
      'SELECT core.queue_delivery_target($1::uuid,$2::uuid,$3) AS target',
      [attemptId, identity.principalId, identity.attemptToken],
    );
    if (!row?.target || integer(row.target, 'attemptGeneration') !== integer(input, 'generation')) {
      throw new CommandError('stale_attempt', 'generation');
    }
    const target = row.target;
    await queryOne(client, 'SELECT core.queue_reserve_mutation($1::uuid,$2::uuid,$3,$4,$5,$6)', [
      attemptId,
      identity.principalId,
      identity.attemptToken,
      action,
      idempotencyKey,
      hash,
    ]);
    const result = await businessMutation(
      client,
      identity,
      action,
      attemptId,
      input,
      idempotencyKey,
    );
    await bindNewQueueDispatches(client, queue, 'agentdb_queue_api');
    await queryOne(
      client,
      'SELECT core.queue_finish_mutation($1::uuid,$2::uuid,$3,$4,$5,$6::jsonb)',
      [attemptId, identity.principalId, action, idempotencyKey, hash, JSON.stringify(result)],
    );
    await assertOriginalDeadline(client, target);
    const queueName = field(target, 'queueName');
    const jobId = field(target, 'jobId');
    const affected =
      action === 'heartbeat'
        ? await queue.touch(queueName, jobId, db)
        : action === 'fail' || (action === 'processing.outcome' && input['outcome'] === 'retry')
          ? await queue.fail(queueName, jobId, db)
          : await queue.complete(queueName, jobId, db);
    if (affected !== 1) throw new CommandError('stale_attempt', 'queue settlement');
    await assertOriginalDeadline(client, target);
    return result;
  });
}
