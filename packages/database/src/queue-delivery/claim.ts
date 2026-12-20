import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { ApiTransactionalQueuePort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/application';
import { CommandError, queryOne } from '../sql.js';
import {
  assertOriginalDeadline,
  field,
  lockedQueueDeadline,
  withQueueTransaction,
} from './transaction.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function claimKey(key: string): string {
  return `queue-${createHash('sha256').update(key).digest('hex')}`;
}

export async function claimQueueWork(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
  identity: RequestIdentity,
  poolId: string | undefined,
  idempotencyKey: string,
): Promise<unknown | undefined> {
  if (identity.scope !== 'worker' || !poolId || !UUID.test(poolId) || !idempotencyKey) {
    throw new CommandError('permission_denied', 'worker claim');
  }
  return withQueueTransaction(pool, identity, async ({ client, db }) => {
    // Membership is checked before replay and before touching a delivery.
    const row = await queryOne<{ names: string[] }>(
      client,
      'SELECT core.worker_queue_names($1::uuid) AS names',
      [poolId],
    );
    const key = claimKey(`${poolId}:${idempotencyKey}`);
    const hash = createHash('sha256').update(`queue-claim-v2:${poolId}`).digest();
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `${identity.principalId}:${key}`,
    ]);
    const replay = await queryOne<{ claim: Record<string, unknown> | null }>(
      client,
      'SELECT core.queue_replay_claim($1,$2) AS claim',
      [key, hash],
    );
    if (replay?.claim) return replay.claim;
    for (const queueName of row?.names ?? []) {
      await queue.ensureQueue(queueName);
      // Bound cleanup of broker retries left by earlier server versions.
      for (let drained = 0; drained < 8; drained++) {
        const job = await queue.fetch(queueName, db);
        if (!job) break;
        const dispatchId = field(job.data, 'dispatchId');
        if (!UUID.test(dispatchId)) throw new CommandError('validation_failed', 'queue target');
        const deadline = await lockedQueueDeadline(client, queueName, job.id, job.retryCount);
        const claimed = await queryOne<{ claim: Record<string, unknown> }>(
          client,
          `SELECT core.queue_claim_delivery($1::uuid,$2::uuid,$3,$4,$5) AS claim`,
          [dispatchId, job.id, job.retryCount, key, hash],
        );
        await assertOriginalDeadline(client, deadline);
        if (!claimed?.claim) throw new CommandError('not_found', 'queue claim');
        if (claimed.claim['settled'] === true) {
          if ((await queue.complete(queueName, job.id, db)) !== 1)
            throw new CommandError('stale_attempt', 'queue settlement');
          continue;
        }
        return claimed.claim;
      }
    }
    return undefined;
  });
}
