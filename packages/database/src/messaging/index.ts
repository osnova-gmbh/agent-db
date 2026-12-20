import { parseAcceptQueryRequest, parseAdmitProcessingIntakeRequest } from '@agentdb/application';
import { messageTransactions, boundAdmissions, type AdmissionLimits } from './limits.js';
import {
  requireTenant,
  asPrincipal,
  authorize,
  authorizeRead,
  readTaskBinding,
  find,
  taskBinding,
  project as projectNative,
  type Binding,
} from './native-support.js';
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type {
  ApiMessagingPort,
  ApiTransactionalQueuePort,
  RequestIdentity,
} from '@agentdb/application';
import {
  parseMessageIntent,
  rfc8785,
  type MessageIntent,
  type MessageRequestContext,
} from '@agentdb/application';
import { createQueryPort } from '../commands/dispatch.js';
import { CommandError, queryOne, type SqlClient } from '../sql.js';
import { readOnlyUnitOfWork } from '../unit-of-work.js';
import { admitQueueWorkInTransaction } from '../queue-delivery/admission.js';
import {
  notifySpend,
  recordMessageSpendSuspension,
  reserveMessageSpend,
  SpendRefusal,
  type SpendObserver,
} from './spend.js';
import { cancelQueueRun } from '../queue-delivery/cancel.js';
import { DEFAULT_RETENTION_PURGE_INTERVAL_MS, RETENTION_PURGE_BATCH } from './retention.js';

export interface NativeMessageAdmission {
  command: 'queries.accept' | 'processing.admit';
  input: Readonly<Record<string, unknown>>;
}
export interface MessageRecipient {
  id: string;
  installationId: string;
  operations: readonly string[];
  projectResult?: (native: Readonly<Record<string, unknown>>) => unknown;
  /** Validate provenance and prepare native input; this runs outside SQL transactions. */
  prepare(identity: RequestIdentity, intent: MessageIntent): Promise<NativeMessageAdmission>;
  continue?: (identity: RequestIdentity, intent: MessageIntent) => Promise<NativeMessageAdmission>;
}
export interface MessagingLimits extends AdmissionLimits {
  maxPayloadBytes: number;
  maxPendingPerCaller: number;
  maxTtlSeconds: number;
  retentionSeconds: number;
  maxPageSize: number;
}
export function createApiMessaging(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
  recipients: readonly MessageRecipient[],
  limits: MessagingLimits,
  options: {
    /** Core API pool for tenant reads. Queue mutations retain their separate role. */
    readPool?: Pool;
    spendObserver?: SpendObserver;
    /** Minimum time between admission-triggered retention purges per tenant (default 1 hour). */
    retentionPurgeIntervalMs?: number;
  } = {},
): ApiMessagingPort {
  // Enumerate the contract, not the supplied properties: omitted bounds must fail closed.
  const required: Record<keyof MessagingLimits, number> = {
    maxConcurrentAdmissions: limits.maxConcurrentAdmissions,
    admissionTimeoutMs: limits.admissionTimeoutMs,
    maxPayloadBytes: limits.maxPayloadBytes,
    maxPendingPerCaller: limits.maxPendingPerCaller,
    maxTtlSeconds: limits.maxTtlSeconds,
    retentionSeconds: limits.retentionSeconds,
    maxPageSize: limits.maxPageSize,
  };
  for (const [name, n] of Object.entries(required))
    if (!Number.isSafeInteger(n) || n < 1) throw new Error('messaging limit required: ' + name);
  if (limits.retentionSeconds < limits.maxTtlSeconds)
    throw new Error('retention must cover retry horizon');
  const transact = messageTransactions(pool, limits);
  const registry = new Map(recipients.map((r) => [r.id, r]));
  if (registry.size !== recipients.length) throw new Error('duplicate message recipient');
  const project = async (db: SqlClient, row: Binding, identity: RequestIdentity) => {
    const task = await projectNative(
      db,
      row,
      identity,
      registry.get(String(row['recipient_id']))?.projectResult,
    );
    if (
      task.result !== undefined &&
      Buffer.byteLength(JSON.stringify(task.result)) > limits.maxPayloadBytes
    )
      throw new CommandError('validation_failed', 'projected result too large');
    return task;
  };
  const noteTrace = (row: Binding, context?: MessageRequestContext): Binding => {
    if (context && typeof row['traceparent'] === 'string')
      context.messageTraceparent = row['traceparent'];
    return row;
  };
  const read = <T>(identity: RequestIdentity, work: (db: SqlClient) => Promise<T>) => {
    requireTenant(identity);
    return transact(identity, (tx) => work(tx.client));
  };
  const readTasks = <T>(
    identity: RequestIdentity,
    recipientId: string,
    work: (db: SqlClient) => Promise<T>,
  ) => {
    requireTenant(identity);
    return readOnlyUnitOfWork(
      options.readPool ?? pool,
      identity,
      async ({ client }) => {
        await authorizeRead(client, recipientId);
        return work(client);
      },
      { statementTimeoutMs: limits.admissionTimeoutMs },
    );
  };
  const api = boundAdmissions(
    {
      capability: 'api-messaging',
      async accept(identity, raw, messageContext) {
        requireTenant(identity);
        const intent = parseMessageIntent(raw);
        const encoded = rfc8785(intent);
        if (Buffer.byteLength(encoded) > limits.maxPayloadBytes)
          throw new CommandError('validation_failed', 'message too large');
        const hash = createHash('sha256').update(encoded).digest();
        const replay = await read(identity, async (db) => {
          await authorize(db, intent.recipientId, 'send');
          await authorize(db, intent.recipientId, 'read');
          const row = await find(db, intent.recipientId, intent.messageId);
          if (row && !row.intent_sha256.equals(hash))
            throw new CommandError('idempotency_conflict', 'message changed');
          return row
            ? project(db, await taskBinding(db, intent.recipientId, row.task_id), identity)
            : undefined;
        });
        if (replay) {
          if (messageContext) messageContext.replay = true;
          return replay;
        }
        const recipient = registry.get(intent.recipientId);
        if (!recipient || !recipient.operations.includes(intent.operation))
          throw new CommandError('route_not_found', 'message operation');
        const ttl = Date.parse(intent.expiresAt) - Date.now();
        if (ttl <= 0 || ttl > limits.maxTtlSeconds * 1000)
          throw new CommandError('validation_failed', 'message expiry');
        if (intent.taskId && !recipient.continue)
          throw new CommandError('invalid_transition', 'continuation unavailable');
        if (intent.taskId)
          await read(identity, async (db) => {
            await authorize(db, intent.recipientId, 'read');
            const current = await project(
              db,
              await taskBinding(db, intent.recipientId, intent.taskId!),
              identity,
            );
            if (intent.contextId !== undefined && intent.contextId !== current.contextId)
              throw new CommandError('idempotency_conflict', 'task context');
            if (current.state !== 'waiting' || intent.expectedVersion !== current.version)
              throw new CommandError('version_conflict', 'continuation state');
          });
        const prepared = await (intent.taskId ? recipient.continue! : recipient.prepare)(
          identity,
          intent,
        );
        let nativeInput: Readonly<Record<string, unknown>>;
        if (prepared.command === 'queries.accept') {
          const parsed = parseAcceptQueryRequest(prepared.input);
          nativeInput = {
            installationId: parsed.installationId,
            caseId: parsed.caseId,
            taskId: parsed.taskId,
            inputText: parsed.input.text,
            inputSha256: parsed.input.sha256,
            inputAttachments: parsed.inputAttachments,
            ...(parsed.modelSpend ? { modelSpend: parsed.modelSpend } : {}),
          };
        } else
          nativeInput = parseAdmitProcessingIntakeRequest(prepared.input) as unknown as Readonly<
            Record<string, unknown>
          >;
        if (prepared.input['installationId'] !== recipient.installationId)
          throw new CommandError('permission_denied', 'recipient route');
        return transact(identity, async (tx) => {
          const db = tx.client;
          await authorize(db, intent.recipientId, 'send');
          await queryOne(db, 'SELECT pg_advisory_xact_lock(hashtextextended($1,217))', [
            rfc8785([identity.tenantId, identity.principalId, intent.recipientId]),
          ]);
          const existing = await find(db, intent.recipientId, intent.messageId);
          if (existing) {
            if (!existing.intent_sha256.equals(hash))
              throw new CommandError('idempotency_conflict', 'message changed');
            if (messageContext) messageContext.replay = true;
            return project(
              db,
              await taskBinding(db, intent.recipientId, existing.task_id),
              identity,
            );
          }
          if (Date.parse(intent.expiresAt) <= Date.now())
            throw new CommandError('validation_failed', 'message expired');
          if (intent.taskId) {
            const current = await project(
              db,
              await taskBinding(db, intent.recipientId, intent.taskId),
              identity,
            );
            if (intent.contextId !== undefined && intent.contextId !== current.contextId)
              throw new CommandError('idempotency_conflict', 'task context');
            if (current.state !== 'waiting' || current.version !== intent.expectedVersion)
              throw new CommandError('version_conflict', 'continuation state');
          }
          const pending = await queryOne<{ count: string }>(
            db,
            'SELECT core.message_pending_count($1)::text AS count',
            [intent.recipientId],
          );
          if (Number(pending?.count ?? 0) >= limits.maxPendingPerCaller)
            throw new CommandError('overloaded', 'message backlog');
          const key =
            'message-' +
            createHash('sha256')
              .update(
                rfc8785([
                  identity.tenantId,
                  identity.principalId,
                  intent.recipientId,
                  intent.messageId,
                ]),
              )
              .digest('hex');
          const delegated = await queryOne<{ principal: string }>(
            db,
            'SELECT core.message_admission_principal($1,$2::uuid,$3) AS principal',
            [intent.recipientId, recipient.installationId, prepared.command],
          );
          if (!delegated?.principal)
            throw new CommandError('permission_denied', 'recipient admission principal');
          const native = (await asPrincipal(db, identity, delegated.principal, () =>
            admitQueueWorkInTransaction(queue, tx, prepared.command, nativeInput, key),
          )) as Record<string, unknown>;
          const runId = String(native['runId'] ?? '');
          if (!runId) throw new CommandError('invalid_transition', 'native run missing');
          // Cost before work: reserve the run's worst case against every budget of the caller.
          const reservation = await reserveMessageSpend(db, runId);
          notifySpend(options.spendObserver, {
            event: 'reserved',
            tenantId: identity.tenantId!,
            principalId: identity.principalId,
            recipientId: intent.recipientId,
            messageId: intent.messageId,
            ...(intent.contextId ? { contextId: intent.contextId } : {}),
            runId,
            amount: reservation.amount,
            currency: reservation.currency,
          });
          const root = intent.taskId ?? runId;
          const context =
            intent.contextId ??
            (intent.taskId
              ? (await taskBinding(db, intent.recipientId, root)).context_id
              : randomUUID());
          const row = await queryOne<Binding>(
            db,
            'SELECT * FROM core.bind_message($1::uuid,$2::uuid,$3,$4,$5,$6::uuid,$7,$8::uuid,$9::uuid,$10::uuid,$11::timestamptz,$12::integer,$13::uuid,$14::text)',
            [
              identity.tenantId,
              identity.principalId,
              intent.recipientId,
              intent.messageId,
              hash,
              root,
              context,
              runId,
              native['processingId'] ?? null,
              recipient.installationId,
              intent.expiresAt,
              limits.retentionSeconds,
              delegated.principal,
              messageContext?.traceparent ?? null,
            ],
          );
          if (!row) throw new CommandError('internal_error');
          if (messageContext) messageContext.replay = false;
          await queryOne(db, 'SELECT core.record_message_admission($1,$2)', [
            intent.recipientId,
            intent.messageId,
          ]);
          return project(db, row, identity);
        });
      },
      get: (identity, recipientId, taskId, context) =>
        readTasks(identity, recipientId, async (db) => {
          return project(
            db,
            noteTrace(await readTaskBinding(db, recipientId, taskId), context),
            identity,
          );
        }),
      list: (identity, recipientId, limit, after) =>
        readTasks(identity, recipientId, async (db) => {
          if (!Number.isSafeInteger(limit) || limit < 1 || limit > limits.maxPageSize)
            throw new CommandError('validation_failed', 'message page');
          const rows = await db.query<{ task_id: string }>(
            `SELECT DISTINCT task_id FROM core.message_bindings WHERE tenant_id=core.current_tenant_id()
              AND principal_id=core.current_principal_id() AND recipient_id=$1
              AND ($2::uuid IS NULL OR task_id>$2::uuid) ORDER BY task_id LIMIT $3`,
            [recipientId, after ?? null, limit + 1],
          );
          const tasks = [];
          for (const r of rows.rows.slice(0, limit))
            tasks.push(
              await project(db, await readTaskBinding(db, recipientId, r.task_id), identity),
            );
          const total = await queryOne<{ count: string }>(
            db,
            `SELECT count(DISTINCT task_id)::text AS count FROM core.message_bindings
              WHERE tenant_id=core.current_tenant_id() AND principal_id=core.current_principal_id()
              AND recipient_id=$1`,
            [recipientId],
          );
          return {
            totalSize: Number(total?.count ?? 0),
            tasks,
            ...(rows.rows.length > limit ? { nextCursor: tasks[tasks.length - 1]!.taskId } : {}),
          };
        }),
      async cancel(identity, recipientId, taskId, messageId, context) {
        const current = await read(identity, async (db) => {
          await authorize(db, recipientId, 'cancel');
          await authorize(db, recipientId, 'read');
          const row = await taskBinding(db, recipientId, taskId);
          const native = (await asPrincipal(db, identity, row.admission_principal_id, () =>
            createQueryPort(db).execute({ name: 'runs.get', input: { runId: row.run_id } }),
          )) as Record<string, unknown>;
          return {
            row,
            task: await project(db, row, identity),
            nativeVersion: Number(native['version']),
          };
        });
        if (['completed', 'failed', 'cancelled'].includes(current.task.state)) {
          noteTrace(current.row, context);
          return current.task;
        }
        const effectIdentity = { ...identity, principalId: current.row.admission_principal_id };
        await cancelQueueRun(
          pool,
          queue,
          effectIdentity,
          current.row.run_id,
          current.nativeVersion,
          'message-cancel-' +
            createHash('sha256')
              .update(
                rfc8785([identity.tenantId, identity.principalId, recipientId, taskId, messageId]),
              )
              .digest('hex'),
          {
            timeoutMs: limits.admissionTimeoutMs,
            authorize: (db) =>
              asPrincipal(db, effectIdentity, identity.principalId, async () => {
                await authorize(db, recipientId, 'cancel');
                await authorize(db, recipientId, 'read');
                await queryOne(db, 'SELECT pg_advisory_xact_lock(hashtextextended($1,217))', [
                  rfc8785([identity.tenantId, identity.principalId, recipientId]),
                ]);
                const latest = await taskBinding(db, recipientId, taskId);
                if (latest.run_id !== current.row.run_id)
                  throw new CommandError('version_conflict', 'message advanced');
              }),
            record: (db) =>
              asPrincipal(db, effectIdentity, identity.principalId, async () => {
                await queryOne(db, 'SELECT core.record_message_cancellation($1,$2::uuid,$3)', [
                  recipientId,
                  taskId,
                  messageId,
                ]);
              }),
          },
        );
        return read(identity, async (db) => {
          await authorize(db, recipientId, 'read');
          return project(
            db,
            noteTrace(await taskBinding(db, recipientId, taskId), context),
            identity,
          );
        });
      },
    },
    limits.maxConcurrentAdmissions,
  );
  // Tenants without a configured delivery principal have no delivery host to run the
  // scheduled purge. A committed native admission therefore also runs the same
  // tenant-wide, purge-only retention path (best effort, after commit), at most once
  // per tenant per interval: each purge scans the tenant's retained messages.
  const purgeInterval = options.retentionPurgeIntervalMs ?? DEFAULT_RETENTION_PURGE_INTERVAL_MS;
  if (!Number.isSafeInteger(purgeInterval) || purgeInterval < 0)
    throw new Error('retention purge interval must be a non-negative integer');
  const lastPurge = new Map<string, number>();
  const purgeDue = (tenantId: string): boolean => {
    const now = Date.now();
    const last = lastPurge.get(tenantId);
    if (last !== undefined && now - last < purgeInterval) return false;
    if (lastPurge.size >= 10_000) lastPurge.clear();
    lastPurge.set(tenantId, now);
    return true;
  };
  const accept = api.accept.bind(api);
  api.accept = async (identity, raw, messageContext) => {
    let result: Awaited<ReturnType<typeof accept>>;
    try {
      result = await accept(identity, raw, messageContext);
    } catch (error) {
      if (error instanceof SpendRefusal) {
        const intent = raw as MessageIntent;
        notifySpend(options.spendObserver, {
          event: error.code as 'budget_exhausted' | 'caller_suspended',
          tenantId: identity.tenantId ?? '',
          principalId: identity.principalId,
          recipientId: String(intent.recipientId ?? ''),
          messageId: String(intent.messageId ?? ''),
          ...(intent.contextId ? { contextId: intent.contextId } : {}),
        });
        if (error.suspendBudgetId) {
          await transact(identity, (tx) =>
            recordMessageSpendSuspension(tx.client, error.suspendBudgetId!),
          );
          notifySpend(options.spendObserver, {
            event: 'suspension_recorded',
            tenantId: identity.tenantId ?? '',
            principalId: identity.principalId,
            recipientId: String(intent.recipientId ?? ''),
            messageId: String(intent.messageId ?? ''),
          });
        }
      }
      throw error;
    }
    if (purgeDue(identity.tenantId ?? ''))
      await transact(identity, (tx) =>
        queryOne(tx.client, 'SELECT core.purge_tenant_message_retention($1)', [
          RETENTION_PURGE_BATCH,
        ]),
      ).catch(() => undefined);
    return result;
  };
  return api;
}
