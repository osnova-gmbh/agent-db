import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { RequestIdentity } from '@agentdb/application';
import { claimQueueItem } from '../commands/worker.js';
import { CommandError } from '../sql.js';
import { withQueueTransaction } from './transaction.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function claimKey(key: string): string {
  return `queue-${createHash('sha256').update(key).digest('hex')}`;
}

/**
 * Claims the next ready core.queue row for the definitions deployed to the worker's pool,
 * `FOR UPDATE SKIP LOCKED` in core.cmd_claim_work. Undefined when nothing is ready.
 */
export async function claimQueueWork(
  pool: Pool,
  identity: RequestIdentity,
  poolId: string | undefined,
  idempotencyKey: string,
): Promise<unknown | undefined> {
  if (identity.scope !== 'worker' || !poolId || !UUID.test(poolId) || !idempotencyKey) {
    throw new CommandError('permission_denied', 'worker claim');
  }
  // A worker claims only for the pool its credential is enrolled in.
  if (identity.workerPoolId && identity.workerPoolId !== poolId) {
    throw new CommandError('permission_denied', 'pool membership');
  }
  return withQueueTransaction(pool, identity, async ({ client }) => {
    const key = claimKey(`${poolId}:${idempotencyKey}`);
    const hash = createHash('sha256').update(`queue-claim-v2:${poolId}`).digest();
    // Lock, replay and claim go out as one statement; the lock serializes one key so a
    // concurrent retry replays the committed claim.
    return (
      (await claimQueueItem(client, {
        idempotencyKey: key,
        requestHash: hash,
        lockKey: `${identity.principalId}:${key}`,
      })) ?? undefined
    );
  });
}
