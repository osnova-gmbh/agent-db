import { messageTransactions, boundAdmissions } from './limits.js';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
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
  createMessageOutbox,
  notifyEnqueued,
  type OutboundLimits,
  type OutboxOptions,
} from './outbound.js';
import {
  readMessageObligations,
  readMessageSpend,
  type MessageObligationSnapshot,
  type MessageSpendSnapshot,
} from './metrics.js';
import { deliveryReceipt, type ReceiptSigner, type SignedReceipt } from './receipts.js';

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
          ...(signer ? { receipt: deliveryReceipt(signer, intent) } : {}),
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
export function createExternalMessageBackend(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
  recipients: readonly ExternalMessageRecipient[],
  limits: OutboundLimits,
  options: { receiptSigner?: ReceiptSigner } & OutboxOptions = {},
): ApiMessagingPort & {
  runOne(identity: RequestIdentity): Promise<boolean>;
  reconcile(identity: RequestIdentity): Promise<number>;
  purgeRetention(identity: RequestIdentity): Promise<number>;
  obligations(identity: RequestIdentity): Promise<MessageObligationSnapshot>;
  spend(identity: RequestIdentity): Promise<MessageSpendSnapshot>;
} {
  const transact = messageTransactions(pool, limits);
  const registry = new Map(recipients.map((r) => [r.id, r]));
  if (registry.size !== recipients.length) throw new Error('duplicate external recipient');
  if (recipients.some((r) => !/^[a-f0-9]{64}$/.test(r.destinationId ?? '')))
    throw new Error('external destination fingerprint required');
  if (recipients.some((r) => typeof r.validate !== 'function'))
    throw new Error('external domain validator required');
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
      },
    );
  async function binding(
    identity: RequestIdentity,
    recipientId: string,
    taskId: string,
  ): Promise<ExternalBinding> {
    return transact(identity, async (tx) => {
      await queryOne(tx.client, "SELECT core.require_message_capability($1,'read')", [recipientId]);
      const row = await queryOne<ExternalBinding>(
        tx.client,
        'SELECT * FROM core.external_message_bindings WHERE recipient_id=$1 AND task_id=$2::uuid',
        [recipientId, taskId],
      );
      if (!row) throw new CommandError('not_found', 'external message');
      return row;
    });
  }
  async function project(
    identity: RequestIdentity,
    row: ExternalBinding,
    context?: MessageRequestContext,
  ): Promise<MessageTask> {
    const delivery = await outbox(identity).inspect(row.delivery_id);
    if (context && delivery.traceparent) context.messageTraceparent = delivery.traceparent;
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
        let enqueued = false;
        const row = await transact(identity, async (tx) => {
          await queryOne(tx.client, "SELECT core.require_message_capability($1,'read')", [
            intent.recipientId,
          ]);
          const delivery = await outbox(identity).enqueueInTransaction(
            tx,
            intent,
            context?.traceparent,
          );
          enqueued = !delivery.replay;
          if (context) context.replay = delivery.replay;
          const old = await queryOne<ExternalBinding>(
            tx.client,
            'SELECT * FROM core.external_message_bindings WHERE recipient_id=$1 AND message_id=$2',
            [intent.recipientId, intent.messageId],
          );
          if (old) return old;
          const taskId = randomUUID();
          const created = await queryOne<ExternalBinding>(
            tx.client,
            'SELECT * FROM core.bind_external_message($1::uuid,$2::uuid,$3,$4,$5::uuid,$6,$7::uuid)',
            [
              identity.tenantId,
              identity.principalId,
              intent.recipientId,
              intent.messageId,
              taskId,
              intent.contextId ?? randomUUID(),
              delivery.deliveryId,
            ],
          );
          if (!created) throw new CommandError('internal_error');
          return created;
        });
        // After commit, so a woken delivery worker can see the new job.
        if (enqueued) notifyEnqueued(options.onEnqueued);
        return project(identity, row);
      },
      get: async (identity, recipientId, taskId, context) =>
        project(identity, await binding(identity, recipientId, taskId), context),
      async list(identity, recipientId, limit, after) {
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
          throw new CommandError('validation_failed', 'page size');
        const rows = await transact(identity, async (tx) => {
          await queryOne(tx.client, "SELECT core.require_message_capability($1,'read')", [
            recipientId,
          ]);
          const total = await queryOne<{ count: string }>(
            tx.client,
            'SELECT count(*)::text AS count FROM core.external_message_bindings WHERE recipient_id=$1',
            [recipientId],
          );
          const page = await tx.client.query<ExternalBinding>(
            'SELECT * FROM core.external_message_bindings WHERE recipient_id=$1 AND ($2::uuid IS NULL OR task_id>$2::uuid) ORDER BY task_id LIMIT $3',
            [recipientId, after ?? null, limit + 1],
          );
          return { rows: page.rows, totalSize: Number(total?.count ?? 0) };
        });
        // Project sequentially: each projection opens a pooled transaction, so a
        // parallel fan-out would let one page of 100 hold the whole shared pool.
        const tasks: MessageTask[] = [];
        for (const r of rows.rows.slice(0, limit)) tasks.push(await project(identity, r));
        return {
          totalSize: rows.totalSize,
          tasks,
          ...(rows.rows.length > limit ? { nextCursor: tasks[tasks.length - 1]!.taskId } : {}),
        };
      },
      async cancel(identity, recipientId, taskId, _messageId, context) {
        await transact(identity, (tx) =>
          queryOne(tx.client, "SELECT core.require_message_capability($1,'cancel')", [recipientId]),
        );
        const row = await binding(identity, recipientId, taskId);
        const task = await project(identity, row, context);
        if (['completed', 'failed', 'cancelled'].includes(task.state)) return task;
        throw new CommandError('invalid_transition', 'external cancellation unavailable');
      },
      runOne: (identity) => outbox(identity).runOne(),
      reconcile: (identity) => outbox(identity).reconcile(),
      purgeRetention: (identity) => outbox(identity).purgeRetention(),
      obligations: (identity) =>
        transact(identity, (tx) => readMessageObligations(tx.client, identity)),
      spend: (identity) => transact(identity, (tx) => readMessageSpend(tx.client)),
    },
    limits.maxConcurrentAdmissions,
  );
}
