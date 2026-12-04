import { messageTransactions, type AdmissionLimits } from './limits.js';
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { ApiTransactionalQueuePort, RequestIdentity } from '@agentdb/application';
import { rfc8785, parseMessageIntent, type MessageIntent } from '@agentdb/application';
import { CommandError, queryOne, type SqlClient } from '../sql.js';
import {
  assertOriginalDeadline,
  lockedQueueDeadline,
  type QueueTransaction,
} from '../queue-delivery/transaction.js';

export interface MessagePeer {
  recipientId: string;
  /** SHA-256 of the enrolled destination configuration, never a secret value. */
  destinationId: string;
  waitForResult?: boolean;
  /** Fixed, authenticated destination. Must reject redirects and private-address fetches. */
  deliver(
    intent: MessageIntent,
    signal: AbortSignal,
    previousReceipt?: Record<string, unknown> | null,
    /** priorAttempt: an earlier attempt of this delivery was already made (it may have committed). */
    context?: { priorAttempt: boolean },
  ): Promise<
    { accepted: true; receipt: Record<string, unknown> } | { accepted: false; reason: string }
  >;
}
export interface OutboundLimits extends AdmissionLimits {
  retryLimit: number;
  retryDelaySeconds: number;
  timeoutMs: number;
  maxTtlSeconds: number;
  retentionSeconds: number;
  maxPayloadBytes: number;
  maxPending: number;
}
type Delivery = Record<string, unknown> & {
  delivery_id: string;
  destination_id: string | null;
  recipient_id: string;
  message_id: string;
  intent: MessageIntent;
  intent_sha256: Buffer;
  outcome: string;
  receipt: Record<string, unknown> | null;
  expires_at: Date;
  job_id: string;
  attempted: boolean;
};

/**
 * Expiry is decided by the database clock, the same clock the SQL transition
 * guards in migration 000222 use. A host clock that differs from the database
 * server must not make the worker attempt a transition the database refuses.
 */
async function expiredAtDatabase(client: SqlClient, expiresAt: Date | string): Promise<boolean> {
  const row = await queryOne<{ expired: boolean }>(
    client,
    'SELECT $1::timestamptz<=clock_timestamp() AS expired',
    [expiresAt],
  );
  return row?.expired === true;
}

async function millisecondsUntil(client: SqlClient, expiresAt: string): Promise<number> {
  const row = await queryOne<{ ms: number }>(
    client,
    'SELECT (extract(epoch FROM ($1::timestamptz-clock_timestamp()))*1000)::float8 AS ms',
    [expiresAt],
  );
  return Number(row?.ms ?? 0);
}

export function createMessageOutbox(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
  identity: RequestIdentity,
  peers: readonly MessagePeer[],
  limits: OutboundLimits,
) {
  if (identity.scope !== 'tenant' || !identity.tenantId)
    throw new Error('outbound tenant identity required');
  if (limits.timeoutMs > 60000) throw new Error('outbound timeout must not exceed 60000ms');
  // Enumerate the contract, not the supplied properties: omitted bounds must fail closed.
  const required: Record<keyof OutboundLimits, number> = {
    maxConcurrentAdmissions: limits.maxConcurrentAdmissions,
    admissionTimeoutMs: limits.admissionTimeoutMs,
    retryLimit: limits.retryLimit,
    retryDelaySeconds: limits.retryDelaySeconds,
    timeoutMs: limits.timeoutMs,
    maxTtlSeconds: limits.maxTtlSeconds,
    retentionSeconds: limits.retentionSeconds,
    maxPayloadBytes: limits.maxPayloadBytes,
    maxPending: limits.maxPending,
  };
  for (const [key, n] of Object.entries(required))
    if (!Number.isSafeInteger(n) || n < 1) throw new Error('outbound limit required: ' + key);
  if (limits.retentionSeconds < limits.maxTtlSeconds)
    throw new Error('retention must cover retry horizon');
  const transact = messageTransactions(pool, limits);
  const registry = new Map(peers.map((p) => [p.recipientId, p]));
  if (registry.size !== peers.length) throw new Error('duplicate outbound recipient');
  for (const peer of peers)
    if (!/^[a-f0-9]{64}$/.test(peer.destinationId ?? ''))
      throw new Error('outbound destination fingerprint required');
  const name =
    'agentdb.message.outbound.' +
    createHash('sha256')
      .update(rfc8785([identity.tenantId, identity.principalId]))
      .digest('hex');

  async function enqueueInTransaction(tx: QueueTransaction, raw: MessageIntent) {
    const intent = parseMessageIntent(raw);
    const peer = registry.get(intent.recipientId);
    if (!peer) throw new CommandError('permission_denied', 'outbound recipient');
    const encoded = rfc8785(intent);
    if (Buffer.byteLength(encoded) > limits.maxPayloadBytes)
      throw new CommandError('validation_failed', 'outbound payload');
    const hash = createHash('sha256').update(encoded).digest();
    await queryOne(tx.client, "SELECT core.require_message_capability($1,'send')", [
      intent.recipientId,
    ]);
    await queryOne(tx.client, 'SELECT pg_advisory_xact_lock(hashtextextended($1,218))', [name]);
    const old = await queryOne<Delivery>(
      tx.client,
      'SELECT * FROM core.message_outbound WHERE recipient_id=$1 AND message_id=$2',
      [intent.recipientId, intent.messageId],
    );
    if (old) {
      if (old.destination_id !== peer.destinationId)
        throw new CommandError('idempotency_conflict', 'outbound destination changed');
      if (!old.intent_sha256.equals(hash))
        throw new CommandError('idempotency_conflict', 'outbound message changed');
      return { deliveryId: old.delivery_id, outcome: old.outcome, receipt: old.receipt };
    }
    const ttl = await millisecondsUntil(tx.client, intent.expiresAt);
    if (ttl <= 0 || ttl > limits.maxTtlSeconds * 1000)
      throw new CommandError('validation_failed', 'outbound expiry');
    const count = await queryOne<{ count: string }>(
      tx.client,
      "SELECT count(*)::text AS count FROM core.message_outbound WHERE outcome='pending'",
    );
    if (Number(count?.count ?? 0) >= limits.maxPending)
      throw new CommandError('overloaded', 'outbound backlog');
    await queue.ensureQueue(name);
    const deliveryId = randomUUID();
    const job = await queue.send(
      name,
      { deliveryId },
      { retryLimit: limits.retryLimit, retryDelay: limits.retryDelaySeconds },
      tx.db,
    );
    await queryOne(
      tx.client,
      'SELECT core.enqueue_message_delivery($1::uuid,$2::uuid,$3::uuid,$4,$5,$6::jsonb,$7,$8,$9::uuid,$10::timestamptz,$11::integer,$12::text)',
      [
        identity.tenantId,
        identity.principalId,
        deliveryId,
        intent.recipientId,
        intent.messageId,
        encoded,
        hash,
        name,
        job,
        intent.expiresAt,
        limits.retentionSeconds,
        peer.destinationId,
      ],
    );
    return { deliveryId, outcome: 'pending', receipt: null };
  }

  let activeEnqueues = 0;
  return {
    enqueueInTransaction,
    async reconcile(): Promise<number> {
      return transact(identity, async (tx) => {
        await queue.ensureQueue(name);
        const rows = await tx.client.query<Delivery & { broker_state: string | null }>(
          'SELECT * FROM core.lock_message_recovery($1)',
          [name],
        );
        for (const row of rows.rows) {
          if (row.broker_state !== null || (await expiredAtDatabase(tx.client, row.expires_at))) {
            await queryOne(tx.client, 'SELECT core.reconcile_message_outcome($1::uuid,$2)', [
              row.delivery_id,
              row.attempted ? 'uncertain' : 'expired',
            ]);
            if (row.broker_state !== null) await queue.cancel(name, row.job_id, tx.db);
          } else {
            await queryOne(tx.client, "SELECT core.require_message_capability($1,'send')", [
              row.recipient_id,
            ]);
            const job = await queue.send(
              name,
              { deliveryId: row.delivery_id },
              { retryLimit: limits.retryLimit, retryDelay: limits.retryDelaySeconds },
              tx.db,
            );
            await queryOne(tx.client, 'SELECT core.rebind_message_delivery($1::uuid,$2::uuid)', [
              row.delivery_id,
              job,
            ]);
          }
        }
        // Tenant-wide: also purges messages sent by principals that are not delivery principals.
        await queryOne(tx.client, 'SELECT core.purge_tenant_message_retention(100)');
        return rows.rows.length;
      });
    },
    async enqueue(intent: MessageIntent) {
      if (activeEnqueues >= limits.maxConcurrentAdmissions)
        throw new CommandError('overloaded', 'outbound admission capacity');
      activeEnqueues++;
      try {
        return await transact(identity, (tx) => enqueueInTransaction(tx, intent));
      } finally {
        activeEnqueues--;
      }
    },
    async inspect(deliveryId: string) {
      return transact(identity, async (tx) => {
        const row = await queryOne<Delivery>(
          tx.client,
          'SELECT * FROM core.message_outbound WHERE delivery_id=$1::uuid',
          [deliveryId],
        );
        if (!row) throw new CommandError('not_found', 'outbound message');
        await queryOne(tx.client, "SELECT core.require_message_capability($1,'read')", [
          row.recipient_id,
        ]);
        return { deliveryId: row.delivery_id, outcome: row.outcome, receipt: row.receipt };
      });
    },
    async runOne(): Promise<boolean> {
      const claim = await transact(identity, async (tx) => {
        await queue.ensureQueue(name);
        const job = await queue.fetch(name, tx.db);
        if (!job) return undefined;
        const deadline = await lockedQueueDeadline(tx.client, name, job.id, job.retryCount);
        const row = await queryOne<Delivery>(
          tx.client,
          'SELECT * FROM core.lock_message_delivery($1::uuid)',
          [job.id],
        );
        if (!row) throw new CommandError('not_found', 'outbound obligation');
        await queryOne(tx.client, "SELECT core.require_message_capability($1,'send')", [
          row.recipient_id,
        ]);
        if (row.outcome !== 'pending') {
          await queue.complete(name, job.id, tx.db);
          return undefined;
        }
        const expired = await expiredAtDatabase(tx.client, row.expires_at);
        if (expired) {
          await queryOne(tx.client, 'SELECT core.reconcile_message_outcome($1::uuid,$2)', [
            row.delivery_id,
            row.attempted ? 'uncertain' : 'expired',
          ]);
          await queue.complete(name, job.id, tx.db);
          return undefined;
        }
        // Roll back the claim before any I/O when enrollment changed after acceptance.
        const peer = registry.get(row.recipient_id);
        if (!peer || row.destination_id !== peer.destinationId)
          throw new CommandError('permission_denied', 'outbound destination changed or unpinned');
        await queryOne(tx.client, 'SELECT core.mark_message_attempted($1::uuid)', [
          row.delivery_id,
        ]);
        await assertOriginalDeadline(tx.client, deadline);
        // row.attempted was read before this claim marked the attempt.
        return { job, row, priorAttempt: row.attempted };
      });
      if (!claim) return false;
      const peer = registry.get(claim.row.recipient_id);
      let result: Awaited<ReturnType<MessagePeer['deliver']>> | undefined;
      if (peer) {
        try {
          const signal = AbortSignal.timeout(limits.timeoutMs);
          result = await Promise.race([
            peer.deliver(claim.row.intent, signal, claim.row.receipt, {
              priorAttempt: claim.priorAttempt,
            }),
            new Promise<never>((_resolve, reject) =>
              signal.addEventListener('abort', () => reject(new Error('delivery deadline')), {
                once: true,
              }),
            ),
          ]);
        } catch {
          /* Acceptance may have committed; retry the identical identity. */
        }
      }
      if (result?.accepted && Buffer.byteLength(rfc8785(result.receipt)) > limits.maxPayloadBytes) {
        result = { accepted: false, reason: 'invalid_remote_receipt' };
      }
      await transact(identity, async (tx) => {
        const deadline = await lockedQueueDeadline(
          tx.client,
          name,
          claim.job.id,
          claim.job.retryCount,
        );
        const exhausted =
          claim.job.retryCount >= limits.retryLimit ||
          (await expiredAtDatabase(tx.client, claim.row.expires_at));
        const pending =
          peer?.waitForResult &&
          result?.accepted &&
          !['completed', 'failed', 'cancelled'].includes(String(result.receipt['state']));
        if (pending && !exhausted) {
          // A successful status read is not a failed delivery. Schedule a short
          // follow-up with pg-boss, retaining the original identity and deadline.
          if ((await queue.complete(name, claim.job.id, tx.db)) !== 1)
            throw new CommandError('stale_attempt', 'outbound inspection');
          const next = await queue.send(
            name,
            { deliveryId: claim.row.delivery_id },
            {
              retryLimit: limits.retryLimit,
              retryDelay: limits.retryDelaySeconds,
              startAfter: new Date(Date.now() + limits.retryDelaySeconds * 1000).toISOString(),
            },
            tx.db,
          );
          await queryOne(
            tx.client,
            'SELECT core.poll_message_delivery($1::uuid,$2::jsonb,$3::uuid,$4::uuid,$5::integer)',
            [
              claim.row.delivery_id,
              JSON.stringify(result && result.accepted ? result.receipt : null),
              next,
              claim.job.id,
              claim.job.retryCount,
            ],
          );
        } else if (result || exhausted) {
          const outcome = pending
            ? 'uncertain'
            : result
              ? result.accepted
                ? 'accepted'
                : 'rejected'
              : 'uncertain';
          const receipt = result
            ? result.accepted
              ? result.receipt
              : { reason: result.reason }
            : null;
          if (receipt && Buffer.byteLength(rfc8785(receipt)) > limits.maxPayloadBytes)
            throw new CommandError('validation_failed', 'outbound receipt');
          await queryOne(
            tx.client,
            'SELECT core.settle_message_delivery($1::uuid,$2,$3::jsonb,$4::uuid,$5::integer)',
            [
              claim.row.delivery_id,
              outcome,
              receipt ? JSON.stringify(receipt) : null,
              claim.job.id,
              claim.job.retryCount,
            ],
          );
          if ((await queue.complete(name, claim.job.id, tx.db)) !== 1)
            throw new CommandError('stale_attempt', 'outbound completion');
        } else if ((await queue.fail(name, claim.job.id, tx.db)) !== 1)
          throw new CommandError('stale_attempt', 'outbound retry');
        await assertOriginalDeadline(tx.client, deadline);
      });
      return true;
    },
  };
}
