import { messageTransactions, type AdmissionLimits } from './limits.js';
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type {
  ApiTransactionalQueuePort,
  QueueSqlExecutor,
  RequestIdentity,
} from '@agentdb/application';
import {
  rfc8785,
  parseMessageIntent,
  propagatingTracer,
  type MessageIntent,
  type MessageTracer,
} from '@agentdb/application';
import {
  deliveryFailureCode,
  notifyAttempt,
  type DeliveryAttempt,
  type DeliveryObserver,
} from './delivery-observer.js';

type DeliveryAttemptResult = DeliveryAttempt['result'];
import { CommandError, queryOne, queryRows, type SqlClient } from '../sql.js';
import { RETENTION_PURGE_BATCH } from './retention.js';
import {
  assertOriginalDeadline,
  lockedQueueDeadline,
  withBatchTransaction,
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
    /**
     * priorAttempt: an earlier attempt of this delivery was already made (it may have committed).
     * traceparent: this attempt's span, a child of the context the message was admitted under.
     */
    context?: { priorAttempt: boolean; traceparent?: string },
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
  traceparent?: string | null;
};
/** One message of an admission batch, already validated for its recipient. */
export interface BatchAdmissionEntry {
  intent: MessageIntent;
  traceparent?: string;
}
/** One row of core.admit_message_batch (migration 260). */
export interface BatchAdmissionRow {
  status: 'accepted' | 'replay' | 'conflict' | 'invalid' | 'overloaded';
  reason: string | null;
  delivery_id: string;
  job_id: string;
  task_id: string;
  context_id: string;
  outcome: string;
  receipt: Record<string, unknown> | null;
  traceparent: string | null;
}
export type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
/** A claimed attempt: the obligation is marked attempted and its pg-boss job is active. */
export interface BatchClaim {
  jobId: string;
  retryCount: number;
  deliveryId: string;
  recipientId: string;
  messageId: string;
  intent: MessageIntent;
  receipt: Record<string, unknown> | null;
  traceparent: string | null;
  priorAttempt: boolean;
}
type DeliverResult = Awaited<ReturnType<MessagePeer['deliver']>>;
/** The outcome of one attempt, ready for settlement. */
export interface BatchAttempt {
  claim: BatchClaim;
  result: DeliverResult | undefined;
  failure: unknown;
  durationMs: number;
  span: ReturnType<MessageTracer['start']>;
}
type ClaimRow = {
  job_id: string;
  status: string;
  delivery_id: string | null;
  recipient_id: string | null;
  message_id: string | null;
  intent: MessageIntent | null;
  receipt: Record<string, unknown> | null;
  traceparent: string | null;
  prior_attempt: boolean | null;
};
/** Errors one message can cause on its own; a batch failing with one is retried per message. */
export function entryScopedFailure(error: unknown): boolean {
  return (
    error instanceof CommandError &&
    [
      'permission_denied',
      'validation_failed',
      'idempotency_conflict',
      'not_found',
      'route_not_found',
      'version_conflict',
    ].includes(error.code)
  );
}
/**
 * The caller's own rows, stated explicitly as $1 (tenant) and $2 (principal). Row-level
 * security already limits every query to them (message_outbound_scope) and still applies,
 * but only an explicit predicate lets Postgres use the (tenant_id, principal_id, …)
 * indexes instead of scanning all retained rows.
 */
const OWN = 'tenant_id=$1::uuid AND principal_id=$2::uuid';

export interface OutboxOptions {
  /** Creates one `message.deliver` span per attempt; defaults to propagation only. */
  tracer?: MessageTracer;
  /** Called once per attempt after settlement; an observer that throws never affects delivery. */
  observer?: DeliveryObserver;
  /**
   * Called after a new (not replayed) message commits, so a delivery host can wake its
   * sleeping workers instead of waiting for the next poll. A listener that throws never
   * affects admission.
   */
  onEnqueued?: () => void;
}

export function notifyEnqueued(listener: (() => void) | undefined): void {
  try {
    listener?.();
  } catch {
    // Waking is an optimisation; the poll interval still bounds pickup latency.
  }
}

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
  options: OutboxOptions = {},
) {
  const tracer = options.tracer ?? propagatingTracer;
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

  async function enqueueInTransaction(
    tx: QueueTransaction,
    raw: MessageIntent,
    traceparent?: string,
  ) {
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
    // Refuse a new message from a caller at its backlog limit before taking the caller's
    // lock, so refusals neither queue behind admissions nor hold the lock. The locked
    // check below stays authoritative; a replay of a known message is never refused here.
    const early = await queryOne<{ pending: string; known: boolean }>(
      tx.client,
      `SELECT (SELECT count(*) FROM core.message_outbound WHERE ${OWN} AND outcome='pending')::text AS pending,
              EXISTS(SELECT 1 FROM core.message_outbound WHERE ${OWN} AND recipient_id=$3 AND message_id=$4) AS known`,
      [identity.tenantId, identity.principalId, intent.recipientId, intent.messageId],
    );
    if (early && !early.known && Number(early.pending) >= limits.maxPending)
      throw new CommandError('overloaded', 'outbound backlog');
    await queryOne(tx.client, 'SELECT pg_advisory_xact_lock(hashtextextended($1,218))', [name]);
    const old = await queryOne<Delivery>(
      tx.client,
      `SELECT * FROM core.message_outbound WHERE ${OWN} AND recipient_id=$3 AND message_id=$4`,
      [identity.tenantId, identity.principalId, intent.recipientId, intent.messageId],
    );
    if (old) {
      if (old.destination_id !== peer.destinationId)
        throw new CommandError('idempotency_conflict', 'outbound destination changed');
      if (!old.intent_sha256.equals(hash))
        throw new CommandError('idempotency_conflict', 'outbound message changed');
      return {
        deliveryId: old.delivery_id,
        outcome: old.outcome,
        receipt: old.receipt,
        replay: true,
      };
    }
    const ttl = await millisecondsUntil(tx.client, intent.expiresAt);
    if (ttl <= 0 || ttl > limits.maxTtlSeconds * 1000)
      throw new CommandError('validation_failed', 'outbound expiry');
    const count = await queryOne<{ count: string }>(
      tx.client,
      `SELECT count(*)::text AS count FROM core.message_outbound WHERE ${OWN} AND outcome='pending'`,
      [identity.tenantId, identity.principalId],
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
      'SELECT core.enqueue_message_delivery($1::uuid,$2::uuid,$3::uuid,$4,$5,$6::jsonb,$7,$8,$9::uuid,$10::timestamptz,$11::integer,$12::text,$13::text)',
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
        traceparent ?? null,
      ],
    );
    return { deliveryId, outcome: 'pending', receipt: null, replay: false };
  }

  const destinations = Object.fromEntries(peers.map((p) => [p.recipientId, p.destinationId]));
  // Single statements on the pool, outside any transaction: no request context, no xid.
  const autocommit: QueueSqlExecutor = {
    executeSql: async (sql, values) => ({ rows: (await pool.query(sql, values)).rows }),
  };
  const batchPolicy = { retryLimit: limits.retryLimit, retryDelay: limits.retryDelaySeconds };

  /**
   * Admit a batch inside the caller's transaction: one core.admit_message_batch call and one
   * pg-boss insert of the accepted jobs. Returns one result per entry, in order; an entry the
   * database refused never fails the others.
   */
  async function admitBatch(
    tx: QueueTransaction,
    entries: readonly BatchAdmissionEntry[],
  ): Promise<Settled<BatchAdmissionRow>[]> {
    const results: (Settled<BatchAdmissionRow> | undefined)[] = [];
    const messages: Record<string, unknown>[] = [];
    const positions: number[] = [];
    entries.forEach((entry, index) => {
      try {
        const intent = parseMessageIntent(entry.intent);
        const peer = registry.get(intent.recipientId);
        if (!peer) throw new CommandError('permission_denied', 'outbound recipient');
        const encoded = rfc8785(intent);
        if (Buffer.byteLength(encoded) > limits.maxPayloadBytes)
          throw new CommandError('validation_failed', 'outbound payload');
        messages.push({
          recipientId: intent.recipientId,
          messageId: intent.messageId,
          intent: JSON.parse(encoded) as unknown,
          sha256: createHash('sha256').update(encoded).digest('hex'),
          expiresAt: intent.expiresAt,
          destinationId: peer.destinationId,
          ...(entry.traceparent ? { traceparent: entry.traceparent } : {}),
          ...(intent.contextId ? { contextId: intent.contextId } : {}),
        });
        positions.push(index);
        results.push(undefined);
      } catch (error) {
        results.push({ ok: false, error });
      }
    });
    if (messages.length) {
      const rows = await queryRows<BatchAdmissionRow & Record<string, unknown>>(
        tx.client,
        'SELECT * FROM core.admit_message_batch($1::jsonb,$2::integer,$3::integer)',
        [
          JSON.stringify({ retentionSeconds: limits.retentionSeconds, messages }),
          limits.maxPending,
          limits.maxTtlSeconds,
        ],
      );
      if (rows.length !== messages.length) throw new CommandError('internal_error');
      const accepted = rows.filter((row) => row.status === 'accepted');
      if (accepted.length) {
        await queue.ensureQueue(name);
        await queue.sendMany(
          name,
          accepted.map((row) => ({ id: row.job_id, data: { deliveryId: row.delivery_id } })),
          batchPolicy,
          tx.db,
        );
      }
      rows.forEach((row, i) => {
        const at = positions[i]!;
        if (row.status === 'accepted' || row.status === 'replay')
          results[at] = { ok: true, value: row };
        else
          results[at] = {
            ok: false,
            error: new CommandError(
              row.status === 'conflict'
                ? 'idempotency_conflict'
                : row.status === 'overloaded'
                  ? 'overloaded'
                  : 'validation_failed',
              row.reason ?? undefined,
              row.status === 'overloaded',
            ),
          };
      });
    }
    return results as Settled<BatchAdmissionRow>[];
  }

  /**
   * Fetch up to `limit` jobs and claim them in one transaction. Jobs whose obligation is
   * settled, missing or past its expiry are completed; a revoked or re-enrolled recipient's
   * job is failed back to pg-boss for a later retry. Only claimed attempts are returned.
   */
  async function claimBatch(limit: number): Promise<BatchClaim[]> {
    // An idle caller's poll, or a wake for a job another claim already took, finds nothing.
    // Ask pg-boss first with one read-only statement, so such a poll costs no request
    // context, recovery check or commit. The claim itself is unchanged: it fetches with
    // SKIP LOCKED and checks identity, recovery and capability inside its transaction.
    if (!(await queue.hasReady(name, autocommit))) return [];
    const { claims, closed } = await withBatchTransaction(
      pool,
      identity,
      async (tx) => {
        await queue.ensureQueue(name);
        const jobs = await queue.fetchMany(name, limit, tx.db);
        if (!jobs.length) return { claims: [], closed: [] };
        const retry = new Map(jobs.map((job) => [job.id, job.retryCount]));
        const rows = await queryRows<ClaimRow & Record<string, unknown>>(
          tx.client,
          'SELECT * FROM core.claim_message_batch($1::jsonb)',
          [
            JSON.stringify({
              jobs: jobs.map((job) => ({ id: job.id, retryCount: job.retryCount })),
              destinations,
            }),
          ],
        );
        const finish = rows.filter((row) =>
          ['settled', 'missing', 'expired', 'uncertain'].includes(row.status),
        );
        if (finish.length) {
          const completed = await queue.completeMany(
            name,
            finish.map((row) => row.job_id),
            tx.db,
          );
          if (completed !== finish.length)
            throw new CommandError('stale_attempt', 'outbound completion');
        }
        for (const row of rows)
          if (row.status === 'denied' || row.status === 'unpinned')
            await queue.fail(name, row.job_id, tx.db);
        return {
          claims: rows
            .filter((row) => row.status === 'claimed')
            .map(
              (row): BatchClaim => ({
                jobId: row.job_id,
                retryCount: retry.get(row.job_id) ?? 0,
                deliveryId: row.delivery_id!,
                recipientId: row.recipient_id!,
                messageId: row.message_id!,
                intent: row.intent!,
                receipt: row.receipt,
                traceparent: row.traceparent,
                priorAttempt: row.prior_attempt === true,
              }),
            ),
          closed: rows
            .filter((row) => row.status === 'expired' || row.status === 'uncertain')
            .map((row) => ({ row, attempt: (retry.get(row.job_id) ?? 0) + 1 })),
        };
      },
      { timeoutMs: limits.admissionTimeoutMs },
    );
    for (const { row, attempt } of closed)
      notifyAttempt(options.observer, {
        recipientId: row.recipient_id!,
        messageId: row.message_id!,
        deliveryId: row.delivery_id!,
        attempt,
        result: row.status === 'uncertain' ? 'uncertain' : 'expired',
        code: 'deadline',
        durationMs: 0,
      });
    return claims;
  }

  /** One adapter call for a claimed attempt, bounded by limits.timeoutMs. Never throws. */
  async function attempt(claim: BatchClaim): Promise<BatchAttempt> {
    const peer = registry.get(claim.recipientId);
    let result: DeliverResult | undefined;
    let failure: unknown;
    const started = performance.now();
    const span = tracer.start('message.deliver', claim.traceparent ?? undefined, {
      'cogit.recipient_id': claim.recipientId,
      'cogit.message_id': claim.messageId,
      'cogit.delivery_id': claim.deliveryId,
      'cogit.attempt': claim.retryCount + 1,
    });
    if (peer) {
      const signal = AbortSignal.timeout(limits.timeoutMs);
      try {
        result = await Promise.race([
          peer.deliver(claim.intent, signal, claim.receipt, {
            priorAttempt: claim.priorAttempt,
            traceparent: span.traceparent,
          }),
          new Promise<never>((_resolve, reject) =>
            signal.addEventListener('abort', () => reject(new Error('delivery deadline')), {
              once: true,
            }),
          ),
        ]);
      } catch (error) {
        /* Acceptance may have committed; retry the identical identity. */
        failure = error;
      }
    }
    if (result?.accepted && Buffer.byteLength(rfc8785(result.receipt)) > limits.maxPayloadBytes)
      result = { accepted: false, reason: 'invalid_remote_receipt' };
    return { claim, result, failure, durationMs: performance.now() - started, span };
  }

  function plan(item: BatchAttempt) {
    const { claim, result } = item;
    const peer = registry.get(claim.recipientId);
    const exhausted = claim.retryCount >= limits.retryLimit;
    const pending =
      peer?.waitForResult === true &&
      result?.accepted === true &&
      !['completed', 'failed', 'cancelled'].includes(String(result.receipt['state']));
    const outcome: 'accepted' | 'rejected' | 'uncertain' | 'retry' | 'poll' = pending
      ? exhausted
        ? 'uncertain'
        : 'poll'
      : result
        ? result.accepted
          ? 'accepted'
          : 'rejected'
        : exhausted
          ? 'uncertain'
          : 'retry';
    const receipt = result ? (result.accepted ? result.receipt : { reason: result.reason }) : null;
    return { outcome, receipt };
  }

  /**
   * Settle attempts in one transaction: core.settle_message_batch, then one completeMany for
   * settled and polled jobs, a pg-boss failure for each retry and the follow-up job of each
   * poll through core.poll_message_delivery. Returns how many settlements were stale.
   */
  async function settleBatch(items: readonly BatchAttempt[]): Promise<number> {
    const planned = items.map((item) => ({ item, ...plan(item) }));
    const statuses = await withBatchTransaction(
      pool,
      identity,
      async (tx) => {
        const rows = await queryRows<{ delivery_id: string; job_id: string; status: string }>(
          tx.client,
          'SELECT * FROM core.settle_message_batch($1::jsonb)',
          [
            JSON.stringify({
              settlements: planned.map((p) => ({
                deliveryId: p.item.claim.deliveryId,
                jobId: p.item.claim.jobId,
                retryCount: p.item.claim.retryCount,
                outcome: p.outcome,
                ...(p.receipt ? { receipt: p.receipt } : {}),
              })),
            }),
          ],
        );
        if (rows.length !== planned.length) throw new CommandError('internal_error');
        const complete = rows.filter((row) =>
          ['accepted', 'rejected', 'uncertain', 'poll'].includes(row.status),
        );
        if (complete.length) {
          const completed = await queue.completeMany(
            name,
            complete.map((row) => row.job_id),
            tx.db,
          );
          if (completed !== complete.length)
            throw new CommandError('stale_attempt', 'outbound completion');
        }
        for (const row of rows)
          if (row.status === 'retry' && (await queue.fail(name, row.job_id, tx.db)) !== 1)
            throw new CommandError('stale_attempt', 'outbound retry');
        const polls = rows
          .map((row, i) => ({ row, p: planned[i]!, next: randomUUID() }))
          .filter(({ row }) => row.status === 'poll');
        if (polls.length) {
          await queue.sendMany(
            name,
            polls.map(({ row, next }) => ({ id: next, data: { deliveryId: row.delivery_id } })),
            {
              ...batchPolicy,
              startAfter: new Date(Date.now() + limits.retryDelaySeconds * 1000).toISOString(),
            },
            tx.db,
          );
          for (const { row, p, next } of polls)
            await queryOne(
              tx.client,
              'SELECT core.poll_message_delivery($1::uuid,$2::jsonb,$3::uuid,$4::uuid,$5::integer)',
              [
                row.delivery_id,
                JSON.stringify(p.receipt),
                next,
                row.job_id,
                p.item.claim.retryCount,
              ],
            );
        }
        return rows.map((row) => row.status);
      },
      { timeoutMs: limits.admissionTimeoutMs },
    ).catch((error: unknown) => {
      for (const item of items) item.span.end({ 'cogit.result': 'error' }, true);
      throw error;
    });
    let stale = 0;
    statuses.forEach((status, i) => {
      const { item } = planned[i]!;
      if (status === 'stale') {
        stale++;
        item.span.end({ 'cogit.result': 'error' }, true);
        return;
      }
      const attemptResult = status === 'poll' ? 'pending' : (status as DeliveryAttemptResult);
      const code =
        item.result && !item.result.accepted
          ? deliveryFailureCode({ code: item.result.reason })
          : item.result
            ? undefined
            : deliveryFailureCode(item.failure);
      item.span.end(
        { 'cogit.result': attemptResult, ...(code ? { 'cogit.code': code } : {}) },
        attemptResult === 'retry' || attemptResult === 'uncertain',
      );
      notifyAttempt(options.observer, {
        recipientId: item.claim.recipientId,
        messageId: item.claim.messageId,
        deliveryId: item.claim.deliveryId,
        attempt: item.claim.retryCount + 1,
        result: attemptResult,
        ...(code ? { code } : {}),
        durationMs: item.durationMs,
        traceId: item.span.traceId,
      });
    });
    return stale;
  }

  let activeEnqueues = 0;
  return {
    enqueueInTransaction,
    admitBatch,
    claimBatch,
    attempt,
    settleBatch,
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
        return rows.rows.length;
      });
    },
    /**
     * One retention batch, tenant-wide: also purges messages sent by principals that are
     * not delivery principals. The delivery host schedules it; never per delivery turn.
     */
    async purgeRetention(): Promise<number> {
      return transact(identity, async (tx) => {
        const row = await queryOne<{ removed: number }>(
          tx.client,
          'SELECT core.purge_tenant_message_retention($1) AS removed',
          [RETENTION_PURGE_BATCH],
        );
        return Number(row?.removed ?? 0);
      });
    },
    async enqueue(intent: MessageIntent, traceparent?: string) {
      if (activeEnqueues >= limits.maxConcurrentAdmissions)
        throw new CommandError('overloaded', 'outbound admission capacity');
      activeEnqueues++;
      try {
        const result = await transact(identity, (tx) =>
          enqueueInTransaction(tx, intent, traceparent),
        );
        if (!result.replay) notifyEnqueued(options.onEnqueued);
        return result;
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
        return {
          deliveryId: row.delivery_id,
          outcome: row.outcome,
          receipt: row.receipt,
          traceparent: row.traceparent ?? undefined,
        };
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
          return { expired: row, attempt: (job.retryCount ?? 0) + 1 };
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
      if ('expired' in claim) {
        notifyAttempt(options.observer, {
          recipientId: claim.expired.recipient_id,
          messageId: claim.expired.message_id,
          deliveryId: claim.expired.delivery_id,
          attempt: claim.attempt ?? 1,
          result: claim.expired.attempted ? 'uncertain' : 'expired',
          code: 'deadline',
          durationMs: 0,
        });
        return false;
      }
      const peer = registry.get(claim.row.recipient_id);
      let result: Awaited<ReturnType<MessagePeer['deliver']>> | undefined;
      let failure: unknown;
      const started = performance.now();
      const span = tracer.start('message.deliver', claim.row.traceparent ?? undefined, {
        'cogit.recipient_id': claim.row.recipient_id,
        'cogit.message_id': claim.row.message_id,
        'cogit.delivery_id': claim.row.delivery_id,
        'cogit.attempt': (claim.job.retryCount ?? 0) + 1,
      });
      if (peer) {
        try {
          const signal = AbortSignal.timeout(limits.timeoutMs);
          result = await Promise.race([
            peer.deliver(claim.row.intent, signal, claim.row.receipt, {
              priorAttempt: claim.priorAttempt,
              traceparent: span.traceparent,
            }),
            new Promise<never>((_resolve, reject) =>
              signal.addEventListener('abort', () => reject(new Error('delivery deadline')), {
                once: true,
              }),
            ),
          ]);
        } catch (error) {
          /* Acceptance may have committed; retry the identical identity. */
          failure = error;
        }
      }
      const durationMs = performance.now() - started;
      let attemptResult: 'accepted' | 'pending' | 'rejected' | 'retry' | 'uncertain' = 'retry';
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
        attemptResult = pending
          ? exhausted
            ? 'uncertain'
            : 'pending'
          : result
            ? result.accepted
              ? 'accepted'
              : 'rejected'
            : exhausted
              ? 'uncertain'
              : 'retry';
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
      }).catch((error: unknown) => {
        span.end({ 'cogit.result': 'error' }, true);
        throw error;
      });
      const code =
        result && !result.accepted
          ? deliveryFailureCode({ code: result.reason })
          : result
            ? undefined
            : deliveryFailureCode(failure);
      span.end(
        { 'cogit.result': attemptResult, ...(code ? { 'cogit.code': code } : {}) },
        attemptResult === 'retry' || attemptResult === 'uncertain',
      );
      notifyAttempt(options.observer, {
        recipientId: claim.row.recipient_id,
        messageId: claim.row.message_id,
        deliveryId: claim.row.delivery_id,
        attempt: (claim.job.retryCount ?? 0) + 1,
        result: attemptResult,
        ...(code ? { code } : {}),
        durationMs,
        traceId: span.traceId,
      });
      return true;
    },
  };
}
