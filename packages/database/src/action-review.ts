import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { ApiActionReviewPort, ApiTransactionalQueuePort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/application';
import { bindNewQueueDispatches } from './queue-delivery/bind-new.js';
import {
  assertOriginalDeadline,
  lockedQueueDeadline,
  withQueueTransaction,
} from './queue-delivery/transaction.js';
import { CommandError, queryOne } from './sql.js';

const REVIEW_KEY_PREFIX = 'action-review-';

function reviewKey(raw: string): string {
  return REVIEW_KEY_PREFIX + createHash('sha256').update(raw).digest('hex');
}

function requireTenant(identity: RequestIdentity): void {
  if (identity.scope !== 'tenant' || !identity.tenantId) {
    throw new CommandError('permission_denied', 'tenant action approver');
  }
}

async function lockKey(
  query: (sql: string, values: unknown[]) => Promise<unknown>,
  identity: RequestIdentity,
  kind: 'claim' | 'decision',
  key: string,
): Promise<void> {
  await query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
    `${identity.tenantId}:${identity.principalId}:${kind}:${key}`,
  ]);
}

/** The queue name comes from the authenticated tenant and action.approve grant. */
export function createApiActionReview(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
): ApiActionReviewPort {
  return {
    capability: 'api-action-review',
    async claim(identity, idempotencyKey) {
      requireTenant(identity);
      const key = reviewKey(idempotencyKey);
      return withQueueTransaction(pool, identity, async ({ client, db }) => {
        await lockKey((sql, values) => client.query(sql, values), identity, 'claim', key);
        const named = await queryOne<{ name: string }>(
          client,
          'SELECT core.action_review_queue_name() AS name',
        );
        if (!named?.name) throw new CommandError('permission_denied', 'review queue');
        const replay = await queryOne<{ claim: Record<string, unknown> | null }>(
          client,
          'SELECT core.queue_replay_action_review_claim($1) AS claim',
          [key],
        );
        if (replay?.claim) return replay.claim;
        await queue.ensureQueue(named.name);
        const job = await queue.fetch(named.name, db);
        if (!job) return undefined;
        const deadline = await lockedQueueDeadline(client, named.name, job.id, job.retryCount);
        const claimed = await queryOne<{ claim: Record<string, unknown> }>(
          client,
          'SELECT core.queue_claim_action_review($1::uuid,$2::integer,$3) AS claim',
          [job.id, job.retryCount, key],
        );
        if (!claimed?.claim) throw new CommandError('not_found', 'review delivery');
        if (claimed.claim['disposition'] === 'settled') {
          await assertOriginalDeadline(client, deadline);
          if ((await queue.complete(named.name, job.id, db)) !== 1) {
            throw new CommandError('stale_attempt', 'review acknowledgement');
          }
          return undefined;
        }
        if (claimed.claim['disposition'] !== 'claimed') {
          throw new CommandError('invalid_transition', 'review disposition');
        }
        await assertOriginalDeadline(client, deadline);
        return Object.fromEntries(
          Object.entries(claimed.claim).filter(([name]) => name !== 'disposition'),
        );
      });
    },
    async decide(identity, jobId, deliveryGeneration, decision, idempotencyKey) {
      requireTenant(identity);
      const key = reviewKey(idempotencyKey);
      const hash = createHash('sha256')
        .update(
          JSON.stringify({
            contract: 'action-review-decision-v1',
            jobId,
            deliveryGeneration,
            decision,
          }),
        )
        .digest();
      return withQueueTransaction(pool, identity, async ({ client, db }) => {
        await lockKey((sql, values) => client.query(sql, values), identity, 'decision', key);
        const replay = await queryOne<{ result: Record<string, unknown> | null }>(
          client,
          'SELECT core.queue_replay_action_review_decision($1,$2) AS result',
          [key, hash],
        );
        if (replay?.result) return replay.result;
        await client.query('SELECT set_config($1,$2,true)', [
          'agentdb.queue_transaction_nonce',
          randomUUID(),
        ]);
        const named = await queryOne<{ name: string }>(
          client,
          'SELECT core.action_review_queue_name() AS name',
        );
        if (!named?.name) throw new CommandError('permission_denied', 'review queue');
        const deadline = await lockedQueueDeadline(client, named.name, jobId, deliveryGeneration);
        const result = await queryOne<{ result: Record<string, unknown> }>(
          client,
          `SELECT core.queue_decide_action_review($1::uuid,$2::integer,$3,$4,$5)
            AS result`,
          [jobId, deliveryGeneration, decision, key, hash],
        );
        if (!result?.result) throw new CommandError('not_found', 'review decision');
        await bindNewQueueDispatches(client, queue, 'agentdb_queue_api');
        await assertOriginalDeadline(client, deadline);
        if ((await queue.complete(named.name, jobId, db)) !== 1) {
          throw new CommandError('stale_attempt', 'review acknowledgement');
        }
        return result.result;
      });
    },
  };
}
