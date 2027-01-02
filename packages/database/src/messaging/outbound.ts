import { checkMessage, type MessageKeySource } from './encryption.js';
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { ApiTransactionalQueuePort, RequestIdentity } from '@agentdb/application';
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
import type { AdmissionLimits } from './limits.js';
import { CommandError, type SqlClient } from '../sql.js';
import {
  admitSharedOutboxBatch,
  claimSharedOutboxBatch,
  outboxContextFromIdentity,
  readOutboxDelivery,
  reconcileSharedOutboxLeases,
  settleSharedOutboxBatch,
  withOutboxTransaction,
  type OutboxTransactionContext,
  type SharedOutboxAdmissionInput,
  type SharedOutboxAdmissionRow,
} from '../commands/message-outbox.js';
import type { QueueTransaction } from '../queue-delivery/transaction.js';

type DeliveryAttemptResult = DeliveryAttempt['result'];

export interface MessagePeer extends MessageKeySource {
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

/** One message of an admission batch, already validated for its recipient. */
export interface BatchAdmissionEntry {
  intent: MessageIntent;
  traceparent?: string;
  /** Admitting caller identity when coalescing across multiple callers. */
  identity?: RequestIdentity;
}

/** One row returned from shared outbox batch admission. */
export type BatchAdmissionRow = SharedOutboxAdmissionRow;

export type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };

/** A claimed outbox attempt directly leased from core.message_outbound (zero pg-boss). */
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
  tenantId?: string;
  principalId?: string;
  claimedBy?: string;
  attemptCount?: number;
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

export interface OutboxClaimOptions {
  workerId?: string;
  leaseSeconds?: number;
  /** Claim across all callers in scope (default true for shared outbox). */
  allCallers?: boolean;
  principalId?: string;
}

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
  /** Explicit worker identifier recorded in `core.message_outbound.claimed_by`. */
  workerId?: string;
  /** Lease duration in seconds for claimed rows (defaults to max(30, ceil(timeoutMs / 1000) * 2)). */
  leaseSeconds?: number;
}

export function notifyEnqueued(listener: (() => void) | undefined): void {
  try {
    listener?.();
  } catch {
    // Waking is an optimisation; the poll interval still bounds pickup latency.
  }
}

export function outboxLeaseSeconds(limits: OutboundLimits, override?: number): number {
  if (override !== undefined) {
    if (!Number.isFinite(override) || override <= 0) {
      throw new Error('outbound leaseSeconds must be positive');
    }
    return override;
  }
  return Math.max(30, Math.ceil(limits.timeoutMs / 1000) * 2);
}

export function validateOutboundLimits(pool: Pool, limits: OutboundLimits): void {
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
  if (!(Number(pool.options.connectionTimeoutMillis) > 0)) {
    throw new Error('bounded admission and pool connection timeout required');
  }
}

function mapBatchRowToSettled(row: BatchAdmissionRow): Settled<BatchAdmissionRow> {
  if (row.status === 'accepted' || row.status === 'replay') {
    return { ok: true, value: row };
  }
  return {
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
}

function prepareAdmissionInputs(
  destinations: ReadonlyMap<string, MessageKeySource & { destinationId: string }>,
  limits: OutboundLimits,
  entries: readonly BatchAdmissionEntry[],
  fallbackIdentity?: RequestIdentity,
): {
  results: (Settled<BatchAdmissionRow> | undefined)[];
  validInputs: SharedOutboxAdmissionInput[];
  positions: number[];
} {
  const results: (Settled<BatchAdmissionRow> | undefined)[] = [];
  const validInputs: SharedOutboxAdmissionInput[] = [];
  const positions: number[] = [];

  entries.forEach((entry, index) => {
    try {
      const caller = entry.identity ?? fallbackIdentity;
      if (!caller || caller.scope !== 'tenant' || !caller.tenantId || !caller.principalId) {
        throw new CommandError('permission_denied', 'outbound tenant identity required');
      }
      const intent = parseMessageIntent(entry.intent);
      const peer = destinations.get(intent.recipientId);
      checkMessage(caller, intent, peer);
      const destinationPin = peer?.destinationId;
      if (!destinationPin) throw new CommandError('permission_denied', 'outbound recipient');
      const encoded = rfc8785(intent);
      if (Buffer.byteLength(encoded) > limits.maxPayloadBytes) {
        throw new CommandError('validation_failed', 'outbound payload');
      }
      const hash = createHash('sha256').update(encoded).digest();
      validInputs.push({
        tenantId: caller.tenantId,
        principalId: caller.principalId,
        recipientId: intent.recipientId,
        messageId: intent.messageId,
        destinationPin,
        intentJson: encoded,
        intentSha256: hash,
        expiresAt: intent.expiresAt,
        traceparent: entry.traceparent ?? null,
        contextId: intent.contextId ?? null,
      });
      positions.push(index);
      results.push(undefined);
    } catch (error) {
      results.push({ ok: false, error });
    }
  });

  return { results, validInputs, positions };
}

/**
 * Admits a coalesced cross-caller batch into `core.message_outbound` in ONE transaction.
 * Uses `scope = 'tenant'` when all entries share one tenant and `scope = 'platform'` when
 * entries span multiple tenants. Zero `FOR SHARE` catalog row locks and zero `pg-boss` writes.
 */
export async function admitCrossCallerOutboxEntries(
  pool: Pool,
  destinations: ReadonlyMap<string, MessageKeySource & { destinationId: string }>,
  limits: OutboundLimits,
  entries: readonly ({ identity: RequestIdentity } & BatchAdmissionEntry)[],
): Promise<Settled<BatchAdmissionRow>[]> {
  const { results, validInputs, positions } = prepareAdmissionInputs(destinations, limits, entries);
  if (validInputs.length === 0) return results as Settled<BatchAdmissionRow>[];

  const distinctTenants = new Set(validInputs.map((item) => item.tenantId));
  const firstCaller = entries[positions[0]!]!.identity;
  const txContext: OutboxTransactionContext =
    distinctTenants.size === 1
      ? {
          scope: 'tenant',
          tenantId: validInputs[0]!.tenantId,
          principalId: firstCaller.principalId,
        }
      : {
          scope: 'platform',
          principalId: firstCaller.principalId,
        };

  const rows = await withOutboxTransaction(
    pool,
    txContext,
    (client) =>
      admitSharedOutboxBatch(client, validInputs, {
        maxPending: limits.maxPending,
        maxTtlSeconds: limits.maxTtlSeconds,
        retentionSeconds: limits.retentionSeconds,
      }),
    { timeoutMs: limits.admissionTimeoutMs },
  );

  rows.forEach((row, i) => {
    results[positions[i]!] = mapBatchRowToSettled(row);
  });
  return results as Settled<BatchAdmissionRow>[];
}

export function createMessageOutbox(
  pool: Pool,
  _queue: ApiTransactionalQueuePort | undefined,
  identity: RequestIdentity,
  peers: readonly MessagePeer[],
  limits: OutboundLimits,
  options: OutboxOptions = {},
) {
  const tracer = options.tracer ?? propagatingTracer;
  if (identity.scope !== 'platform' && (identity.scope !== 'tenant' || !identity.tenantId)) {
    throw new Error('outbound tenant identity required');
  }
  validateOutboundLimits(pool, limits);
  const registry = new Map(peers.map((p) => [p.recipientId, p]));
  if (registry.size !== peers.length) throw new Error('duplicate outbound recipient');
  const destinationMap = new Map<string, string>();
  for (const peer of peers) {
    if (!/^[a-f0-9]{64}$/.test(peer.destinationId ?? '')) {
      throw new Error('outbound destination fingerprint required');
    }
    destinationMap.set(peer.recipientId, peer.destinationId);
  }
  const destinations = Object.fromEntries(destinationMap);
  const defaultWorkerId = options.workerId ?? `outbox-${randomUUID()}`;
  const defaultLeaseSeconds = outboxLeaseSeconds(limits, options.leaseSeconds);

  async function enqueueInTransaction(
    tx: Pick<QueueTransaction, 'client'> | { client: SqlClient },
    raw: MessageIntent,
    traceparent?: string,
  ) {
    const settled = await admitBatch(tx, [
      { identity, intent: raw, ...(traceparent ? { traceparent } : {}) },
    ]);
    const first = settled[0];
    if (!first) throw new CommandError('internal_error');
    if (!first.ok) throw first.error;
    return {
      deliveryId: first.value.delivery_id,
      outcome: first.value.outcome,
      receipt: first.value.receipt,
      replay: first.value.status === 'replay',
    };
  }

  /**
   * Admit a batch inside the supplied transaction directly into `core.message_outbound`.
   * Zero `pg-boss` writes and zero `FOR SHARE` catalog row locks.
   */
  async function admitBatch(
    tx: Pick<QueueTransaction, 'client'> | { client: SqlClient },
    entries: readonly BatchAdmissionEntry[],
  ): Promise<Settled<BatchAdmissionRow>[]> {
    const { results, validInputs, positions } = prepareAdmissionInputs(
      registry,
      limits,
      entries,
      identity,
    );
    if (validInputs.length > 0) {
      const rows = await admitSharedOutboxBatch(tx.client, validInputs, {
        maxPending: limits.maxPending,
        maxTtlSeconds: limits.maxTtlSeconds,
        retentionSeconds: limits.retentionSeconds,
      });
      if (rows.length !== validInputs.length) throw new CommandError('internal_error');
      rows.forEach((row, i) => {
        results[positions[i]!] = mapBatchRowToSettled(row);
      });
    }
    return results as Settled<BatchAdmissionRow>[];
  }

  /**
   * Claim up to `limit` pending messages directly from `core.message_outbound` via
   * `FOR UPDATE SKIP LOCKED` over `message_outbound_hot_pending_idx` (bypassing `pg-boss`).
   */
  async function claimBatch(
    limit: number,
    claimOptions: OutboxClaimOptions = {},
  ): Promise<BatchClaim[]> {
    const workerId = claimOptions.workerId ?? defaultWorkerId;
    const leaseSeconds =
      claimOptions.leaseSeconds !== undefined
        ? outboxLeaseSeconds(limits, claimOptions.leaseSeconds)
        : defaultLeaseSeconds;
    const allCallers = claimOptions.allCallers ?? true;
    const txContext = outboxContextFromIdentity(identity);
    const { claims, closed } = await withOutboxTransaction(
      pool,
      txContext,
      (client) =>
        claimSharedOutboxBatch(client, {
          limit,
          workerId,
          leaseSeconds,
          destinations,
          retryDelaySeconds: limits.retryDelaySeconds,
          tenantId: txContext.scope === 'tenant' ? txContext.tenantId : undefined,
          principalId:
            claimOptions.principalId ??
            (!allCallers && txContext.scope === 'tenant' ? txContext.principalId : undefined),
        }),
      { timeoutMs: limits.admissionTimeoutMs },
    );
    for (const row of closed) {
      notifyAttempt(options.observer, {
        recipientId: row.recipient_id,
        messageId: row.message_id,
        deliveryId: row.delivery_id,
        attempt: row.attempt_count + 1,
        result: row.outcome === 'uncertain' ? 'uncertain' : 'expired',
        code: 'deadline',
        durationMs: 0,
      });
    }
    return claims.map(
      (row): BatchClaim => ({
        jobId: row.delivery_id,
        retryCount: Math.max(0, row.attempt_count - 1),
        deliveryId: row.delivery_id,
        recipientId: row.recipient_id,
        messageId: row.message_id,
        intent: row.intent,
        receipt: row.receipt,
        traceparent: row.traceparent,
        priorAttempt: row.attempt_count > 1,
        tenantId: row.tenant_id,
        principalId: row.principal_id,
        ...(row.claimed_by ? { claimedBy: row.claimed_by } : {}),
        attemptCount: row.attempt_count,
      }),
    );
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
        if (
          !claim.tenantId ||
          !claim.principalId ||
          claim.intent.recipientId !== claim.recipientId ||
          claim.intent.messageId !== claim.messageId
        )
          throw new CommandError('validation_failed', 'invalid delivery binding');
        checkMessage(
          {
            ...identity,
            scope: 'tenant',
            tenantId: claim.tenantId,
            principalId: claim.principalId,
          },
          parseMessageIntent(claim.intent),
          peer,
        );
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
   * Settle attempts directly in `core.message_outbound` in one transaction (zero pg-boss).
   * Returns how many settlements were stale.
   */
  async function settleBatch(items: readonly BatchAttempt[]): Promise<number> {
    if (items.length === 0) return 0;
    const planned = items.map((item) => ({ item, ...plan(item) }));
    const tenantIds = new Set(
      planned.map((p) => p.item.claim.tenantId ?? identity.tenantId ?? '').filter(Boolean),
    );
    const txContext: OutboxTransactionContext =
      identity.scope === 'platform' || tenantIds.size !== 1
        ? { scope: 'platform', principalId: identity.principalId }
        : {
            scope: 'tenant',
            tenantId: [...tenantIds][0],
            principalId: identity.principalId,
          };

    const statuses = await withOutboxTransaction(
      pool,
      txContext,
      (client) =>
        settleSharedOutboxBatch(
          client,
          planned.map((p) => ({
            tenantId: p.item.claim.tenantId ?? identity.tenantId!,
            deliveryId: p.item.claim.deliveryId,
            attemptCount: p.item.claim.attemptCount ?? p.item.claim.retryCount + 1,
            claimedBy: p.item.claim.claimedBy ?? null,
            outcome: p.outcome,
            receipt: p.receipt,
          })),
          limits.retryDelaySeconds,
        ),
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
      const txContext = outboxContextFromIdentity(identity);
      return withOutboxTransaction(
        pool,
        txContext,
        (client) =>
          reconcileSharedOutboxLeases(client, {
            retryLimit: limits.retryLimit,
            tenantId: txContext.scope === 'tenant' ? txContext.tenantId : undefined,
          }),
        { timeoutMs: limits.admissionTimeoutMs },
      );
    },
    async purgeRetention(): Promise<number> {
      return 0;
    },
    async enqueue(intent: MessageIntent, traceparent?: string) {
      if (activeEnqueues >= limits.maxConcurrentAdmissions)
        throw new CommandError('overloaded', 'outbound admission capacity');
      activeEnqueues++;
      try {
        const txContext = outboxContextFromIdentity(identity);
        const result = await withOutboxTransaction(
          pool,
          txContext,
          (client) => enqueueInTransaction({ client }, intent, traceparent),
          { timeoutMs: limits.admissionTimeoutMs },
        );
        if (!result.replay) notifyEnqueued(options.onEnqueued);
        return result;
      } finally {
        activeEnqueues--;
      }
    },
    async inspect(deliveryId: string) {
      const txContext = outboxContextFromIdentity(identity);
      return withOutboxTransaction(
        pool,
        txContext,
        async (client) => {
          const row = await readOutboxDelivery(client, deliveryId);
          if (!row) throw new CommandError('not_found', 'outbound message');
          return {
            deliveryId: row.delivery_id,
            outcome: row.outcome,
            receipt: row.receipt,
            traceparent: row.traceparent ?? undefined,
          };
        },
        { timeoutMs: limits.admissionTimeoutMs },
      );
    },
    async runOne(): Promise<boolean> {
      const claims = await claimBatch(1);
      const claim = claims[0];
      if (!claim) return false;
      const attempted = await attempt(claim);
      await settleBatch([attempted]);
      return true;
    },
  };
}
