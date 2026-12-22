import { boundAdmissions } from './limits.js';
import type { Pool, PoolClient } from 'pg';
import type {
  ApiMessagingPort,
  ApiTransactionalQueuePort,
  RequestIdentity,
} from '@agentdb/application';
import {
  parseMessageIntent,
  type MessageIntent,
  type MessageRequestContext,
  type MessageTask,
} from '@agentdb/application';
import { CommandError, queryOne } from '../sql.js';
import {
  admitCrossCallerOutboxEntries,
  createMessageOutbox,
  notifyEnqueued,
  entryScopedFailure,
  validateOutboundLimits,
  type BatchAdmissionEntry,
  type BatchAdmissionRow,
  type BatchAttempt,
  type BatchClaim,
  type OutboxClaimOptions,
  type OutboundLimits,
  type OutboxOptions,
} from './outbound.js';
import { createCoalescer } from './coalescer.js';
import {
  outboxContextFromIdentity,
  readOutboxDelivery,
  withOutboxTransaction,
  type OutboxDeliveryRecord,
} from '../commands/message-outbox.js';
import {
  readMessageObligations,
  readMessageSpend,
  type MessageObligationSnapshot,
  type MessageSpendSnapshot,
} from './metrics.js';
import { deliveryReceiptAsync, type ReceiptSigner, type SignedReceipt } from './receipts.js';

/** Default shared cross-caller admission batching window (ms). */
export const DEFAULT_SHARED_OUTBOX_ADMIT_WINDOW_MS = 2;
/** Default maximum messages coalesced into a single shared outbox batch transaction. */
export const DEFAULT_SHARED_OUTBOX_ADMIT_BATCH = 128;
/** Single shared coalescer lane key grouping concurrent admissions across all callers. */
export const SHARED_OUTBOX_COALESCER_KEY = 'shared-outbox';

export interface ExternalMessageRecipient {
  id: string;
  destinationId: string;
  operations: readonly string[];
  validate(input: Record<string, unknown>, operation: string): Record<string, unknown>;
  /**
   * Must return the same native identity for a retried message, and inspect its current state.
   * Throw an error with `rejected: true` and a known `code` to refuse a new message finally.
   */
  acceptOrInspect(
    identity: RequestIdentity,
    intent: MessageIntent,
    signal: AbortSignal,
    previous?: Record<string, unknown> | null,
    /**
     * receipt: AgentDB's ML-DSA-65 signed delivery receipt, when a signer is configured.
     * traceparent: the delivery attempt's span, to forward to the recipient as a header.
     */
    delivery?: { receipt?: SignedReceipt; traceparent?: string },
  ): Promise<Record<string, unknown>>;
}

/** Error codes a recipient may report as a known, final refusal of a new message. */
const KNOWN_REJECTIONS = new Set(['policy_denied', 'validation_failed', 'permission_denied']);

/**
 * A recipient reports a known rejection by throwing an error carrying
 * `rejected: true` and one of KNOWN_REJECTIONS as `code`. It settles the delivery
 * as rejected without retries. It is honoured only for a truly first attempt: once
 * a peer receipt exists or an earlier attempt was made (it may have committed at
 * the peer, for example after a timeout), errors stay retryable and can only end
 * as uncertain.
 */
export function externalDelivery(
  recipient: ExternalMessageRecipient,
  identity: RequestIdentity,
  signer?: ReceiptSigner,
) {
  return async (
    intent: MessageIntent,
    signal: AbortSignal,
    previous?: Record<string, unknown> | null,
    context?: { priorAttempt: boolean; traceparent?: string },
  ): Promise<
    { accepted: true; receipt: Record<string, unknown> } | { accepted: false; reason: string }
  > => {
    try {
      return {
        accepted: true,
        receipt: await recipient.acceptOrInspect(identity, intent, signal, previous, {
          ...(signer ? { receipt: await deliveryReceiptAsync(signer, intent) } : {}),
          ...(context?.traceparent ? { traceparent: context.traceparent } : {}),
        }),
      };
    } catch (error) {
      const record = (typeof error === 'object' && error !== null ? error : {}) as {
        rejected?: unknown;
        code?: unknown;
      };
      if (
        !previous &&
        context?.priorAttempt !== true &&
        record.rejected === true &&
        typeof record.code === 'string' &&
        KNOWN_REJECTIONS.has(record.code)
      )
        return { accepted: false, reason: record.code };
      throw error;
    }
  };
}

type ExternalBinding = Record<string, unknown> & {
  task_id: string;
  context_id: string;
  delivery_id: string;
};

/** Shared cross-caller batched admission settings; defaults to 2 ms window and 128 messages. */
export interface ExternalBatching {
  /** How long the first message waits for other callers, 0-5 ms (default 2). */
  admitWindowMs?: number;
  /** Most messages in one shared admission transaction, 1-256 (default 128). */
  admitBatch?: number;
  /** Called once per committed batch per caller that admitted a new message. */
  onAdmitted?(identity: RequestIdentity): void;
}

type Delivery = { outcome: string; receipt: Record<string, unknown> | null };

function projectTask(row: ExternalBinding, delivery: Delivery): MessageTask {
  const receipt = delivery.receipt;
  const allowed = ['queued', 'running', 'waiting', 'completed', 'failed', 'cancelled'];
  let state =
    receipt && allowed.includes(String(receipt['state'])) ? String(receipt['state']) : 'queued';
  let reason = receipt && typeof receipt['reason'] === 'string' ? receipt['reason'] : undefined;
  if (['rejected', 'expired', 'uncertain'].includes(delivery.outcome)) {
    state = 'failed';
    reason = 'delivery_' + delivery.outcome;
  }
  const result: MessageTask = {
    taskId: row.task_id,
    contextId: row.context_id,
    state: state as MessageTask['state'],
    version: receipt && Number.isSafeInteger(receipt['version']) ? Number(receipt['version']) : 1,
  };
  if (reason) result.reason = reason;
  if (receipt && typeof receipt['nativeWorkId'] === 'string')
    result.nativeWorkId = receipt['nativeWorkId'];
  if (receipt && receipt['result'] !== undefined) result.result = receipt['result'];
  return result;
}

export function createExternalMessageBackend(
  pool: Pool,
  queue: ApiTransactionalQueuePort | undefined,
  recipients: readonly ExternalMessageRecipient[],
  limits: OutboundLimits,
  options: { receiptSigner?: ReceiptSigner; batching?: ExternalBatching } & OutboxOptions = {},
): ApiMessagingPort & {
  runOne(identity: RequestIdentity): Promise<boolean>;
  reconcile(identity: RequestIdentity): Promise<number>;
  purgeRetention(identity: RequestIdentity): Promise<number>;
  obligations(identity: RequestIdentity): Promise<MessageObligationSnapshot>;
  spend(identity: RequestIdentity): Promise<MessageSpendSnapshot>;
  /** Direct FOR UPDATE SKIP LOCKED claim from core.message_outbound (bypassing pg-boss). */
  claimBatch(
    identity: RequestIdentity,
    limit: number,
    claimOptions?: OutboxClaimOptions,
  ): Promise<BatchClaim[]>;
  /** One adapter call for a claimed attempt; never throws. */
  attempt(identity: RequestIdentity, claim: BatchClaim): Promise<BatchAttempt>;
  /** Settle attempts directly in core.message_outbound; returns how many were stale. */
  settleBatch(identity: RequestIdentity, attempts: readonly BatchAttempt[]): Promise<number>;
  /** Stop batched admission: refuse new messages and wait for queued batches. */
  drain(): Promise<void>;
} {
  validateOutboundLimits(pool, limits);
  const registry = new Map(recipients.map((r) => [r.id, r]));
  if (registry.size !== recipients.length) throw new Error('duplicate external recipient');
  if (recipients.some((r) => !/^[a-f0-9]{64}$/.test(r.destinationId ?? '')))
    throw new Error('external destination fingerprint required');
  if (recipients.some((r) => typeof r.validate !== 'function'))
    throw new Error('external domain validator required');
  const destinationMap = new Map(recipients.map((r) => [r.id, r.destinationId]));

  const outbox = (identity: RequestIdentity) =>
    createMessageOutbox(
      pool,
      queue,
      identity,
      recipients.map((r) => ({
        recipientId: r.id,
        destinationId: r.destinationId,
        waitForResult: true,
        deliver: externalDelivery(r, identity, options.receiptSigner),
      })),
      limits,
      {
        ...(options.tracer ? { tracer: options.tracer } : {}),
        ...(options.observer ? { observer: options.observer } : {}),
        ...(options.workerId ? { workerId: options.workerId } : {}),
        ...(options.leaseSeconds !== undefined ? { leaseSeconds: options.leaseSeconds } : {}),
      },
    );

  // Keep one outbox instance per worker/caller identity instead of building one per call.
  const outboxes = new Map<string, ReturnType<typeof outbox>>();
  const callerKey = (identity: RequestIdentity) =>
    `${identity.scope}:${identity.tenantId ?? ''}:${identity.principalId}`;
  function cachedOutbox(identity: RequestIdentity) {
    const key = callerKey(identity);
    let found = outboxes.get(key);
    if (!found) {
      found = outbox(identity);
      outboxes.set(key, found);
    }
    return found;
  }

  // Message reads follow the native contract: the caller holds an unrevoked
  // messages.read grant for exactly this recipient (core.require_message_capability)
  // and sees only the messages it admitted itself. The grant is checked inside the
  // same transaction, on every read, including empty pages.
  async function authorizeRead(client: PoolClient, recipientId: string): Promise<void> {
    await queryOne(client, 'SELECT core.require_message_capability($1,$2)', [recipientId, 'read']);
  }

  function taskFromDelivery(row: OutboxDeliveryRecord): MessageTask {
    return projectTask(
      {
        task_id: row.delivery_id,
        context_id: row.intent.contextId ?? row.delivery_id,
        delivery_id: row.delivery_id,
      },
      { outcome: row.outcome, receipt: row.receipt },
    );
  }

  async function readTask(
    identity: RequestIdentity,
    recipientId: string,
    taskId: string,
    context?: MessageRequestContext,
  ): Promise<MessageTask> {
    const row = await withOutboxTransaction(
      pool,
      outboxContextFromIdentity(identity),
      async (client) => {
        await authorizeRead(client, recipientId);
        const delivery = await readOutboxDelivery(client, taskId);
        if (
          !delivery ||
          delivery.recipient_id !== recipientId ||
          delivery.principal_id !== identity.principalId
        ) {
          throw new CommandError('not_found', 'external message');
        }
        return delivery;
      },
      { timeoutMs: limits.admissionTimeoutMs },
    );
    if (context && row.traceparent) context.messageTraceparent = row.traceparent;
    return taskFromDelivery(row);
  }

  const batching = options.batching;
  const admitWindowMs = batching?.admitWindowMs ?? DEFAULT_SHARED_OUTBOX_ADMIT_WINDOW_MS;
  const admitBatch = batching?.admitBatch ?? DEFAULT_SHARED_OUTBOX_ADMIT_BATCH;

  // Cross-caller shared admission coalescer: all callers coalesce onto one shared lane
  // (default 2 ms window, up to 128 messages per batch) writing directly into core.message_outbound.
  const coalescer = createCoalescer<
    { identity: RequestIdentity } & BatchAdmissionEntry,
    BatchAdmissionRow
  >({
    windowMs: admitWindowMs,
    maxBatch: admitBatch,
    retryAlone: entryScopedFailure,
    async run(_key, entries) {
      const results = await admitCrossCallerOutboxEntries(pool, destinationMap, limits, entries);
      let anyAccepted = false;
      const notified = new Set<string>();
      results.forEach((result, i) => {
        if (!result.ok || result.value.status !== 'accepted') return;
        anyAccepted = true;
        const caller = entries[i]!.identity;
        const key = callerKey(caller);
        if (!notified.has(key)) {
          notified.add(key);
          try {
            batching?.onAdmitted?.(caller);
          } catch {
            /* A wake-up hint never changes admission. */
          }
        }
      });
      if (anyAccepted) notifyEnqueued(options.onEnqueued);
      return results;
    },
  });

  function attemptIdentityForClaim(identity: RequestIdentity, claim: BatchClaim): RequestIdentity {
    if (
      claim.tenantId &&
      claim.principalId &&
      (claim.tenantId !== identity.tenantId || claim.principalId !== identity.principalId)
    ) {
      return {
        ...identity,
        scope: 'tenant',
        tenantId: claim.tenantId,
        principalId: claim.principalId,
      };
    }
    return identity;
  }

  return boundAdmissions(
    {
      capability: 'api-messaging',
      async accept(identity, raw, context) {
        let intent = parseMessageIntent(raw);
        const recipient = registry.get(intent.recipientId);
        if (!recipient || !recipient.operations.includes(intent.operation))
          throw new CommandError('route_not_found', 'external operation');
        intent = { ...intent, input: recipient.validate(intent.input, intent.operation) };
        if (intent.taskId)
          throw new CommandError('invalid_transition', 'external continuation unavailable');
        const admitted = await coalescer.submit(SHARED_OUTBOX_COALESCER_KEY, {
          identity,
          intent,
          ...(context?.traceparent ? { traceparent: context.traceparent } : {}),
        });
        if (context) context.replay = admitted.status === 'replay';
        return projectTask(
          {
            task_id: admitted.task_id,
            context_id: admitted.context_id,
            delivery_id: admitted.delivery_id,
          },
          { outcome: admitted.outcome, receipt: admitted.receipt },
        );
      },
      get: (identity, recipientId, taskId, context) =>
        readTask(identity, recipientId, taskId, context),
      async list(identity, recipientId, limit, after) {
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
          throw new CommandError('validation_failed', 'page size');
        // The task id of an external message is its outbox delivery id (as in readTask).
        const rows = await withOutboxTransaction(
          pool,
          outboxContextFromIdentity(identity),
          async (client) => {
            await authorizeRead(client, recipientId);
            const total = await queryOne<{ count: string }>(
              client,
              `SELECT count(*)::text AS count FROM core.message_outbound
                WHERE tenant_id=$1::uuid AND principal_id=$2::uuid AND recipient_id=$3`,
              [identity.tenantId, identity.principalId, recipientId],
            );
            const page = await client.query<OutboxDeliveryRecord>(
              `SELECT * FROM core.message_outbound
                WHERE tenant_id=$1::uuid AND principal_id=$2::uuid AND recipient_id=$3
                  AND ($4::uuid IS NULL OR delivery_id>$4::uuid)
                ORDER BY delivery_id LIMIT $5`,
              [identity.tenantId, identity.principalId, recipientId, after ?? null, limit + 1],
            );
            return { rows: page.rows, totalSize: Number(total?.count ?? 0) };
          },
          { timeoutMs: limits.admissionTimeoutMs },
        );
        const tasks = rows.rows.slice(0, limit).map(taskFromDelivery);
        return {
          totalSize: rows.totalSize,
          tasks,
          ...(rows.rows.length > limit ? { nextCursor: tasks[tasks.length - 1]!.taskId } : {}),
        };
      },
      async cancel(identity, recipientId, taskId, _messageId, context) {
        const task = await readTask(identity, recipientId, taskId, context);
        if (['completed', 'failed', 'cancelled'].includes(task.state)) return task;
        throw new CommandError('invalid_transition', 'external cancellation unavailable');
      },
      runOne: (identity) => cachedOutbox(identity).runOne(),
      claimBatch: (identity, limit, claimOptions) =>
        cachedOutbox(identity).claimBatch(limit, { allCallers: true, ...claimOptions }),
      attempt: (identity, claim) =>
        cachedOutbox(attemptIdentityForClaim(identity, claim)).attempt(claim),
      settleBatch: (identity, attempts) => cachedOutbox(identity).settleBatch(attempts),
      drain: async () => {
        await coalescer.drain();
      },
      reconcile: (identity) => cachedOutbox(identity).reconcile(),
      purgeRetention: (identity) => cachedOutbox(identity).purgeRetention(),
      obligations: (identity) =>
        withOutboxTransaction(
          pool,
          outboxContextFromIdentity(identity),
          (client) => readMessageObligations(client, identity),
          { timeoutMs: limits.admissionTimeoutMs },
        ),
      spend: (identity) =>
        withOutboxTransaction(
          pool,
          outboxContextFromIdentity(identity),
          (client) => readMessageSpend(client),
          { timeoutMs: limits.admissionTimeoutMs },
        ),
    },
    limits.maxConcurrentAdmissions,
  );
}
