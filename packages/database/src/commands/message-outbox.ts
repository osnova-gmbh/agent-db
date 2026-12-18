import type { Pool, PoolClient } from 'pg';
import type { MessageIntent, RequestIdentity } from '@agentdb/application';
import { rollbackForReuse } from '../connection-recovery.js';
import {
  CommandError,
  postgresRequestFailure,
  queryOne,
  queryRows,
  throwIfPostgres,
  type SqlClient,
} from '../sql.js';

export interface OutboxTransactionContext {
  scope: 'tenant' | 'platform';
  tenantId?: string | undefined;
  principalId?: string | undefined;
  groupIds?: readonly string[] | undefined;
}

export interface SharedOutboxAdmissionInput {
  tenantId: string;
  principalId: string;
  recipientId: string;
  messageId: string;
  destinationPin: string;
  intentJson: string;
  intentSha256: Buffer;
  expiresAt: string;
  traceparent: string | null;
  contextId: string | null;
}

export interface SharedOutboxAdmissionRow {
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

export interface SharedOutboxClaimRow {
  tenant_id: string;
  principal_id: string;
  delivery_id: string;
  recipient_id: string;
  message_id: string;
  destination_pin: string | null;
  intent: MessageIntent;
  receipt: Record<string, unknown> | null;
  traceparent: string | null;
  outcome: string;
  attempt_count: number;
  claimed_by: string | null;
}

export interface SharedOutboxSettlementInput {
  tenantId: string;
  deliveryId: string;
  attemptCount: number;
  claimedBy: string | null;
  outcome: 'accepted' | 'rejected' | 'uncertain' | 'retry' | 'poll';
  receipt: Record<string, unknown> | null;
}

export interface OutboxDeliveryRecord extends Record<string, unknown> {
  tenant_id: string;
  principal_id: string;
  delivery_id: string;
  recipient_id: string;
  message_id: string;
  destination_pin: string | null;
  intent: MessageIntent;
  intent_sha256: Buffer;
  outcome: string;
  receipt: Record<string, unknown> | null;
  traceparent: string | null;
  expires_at: Date;
  attempt_count: number;
}

/**
 * Runs one shared-outbox transaction with pipelined BEGIN + transaction-local GUC context
 * (`agentdb.scope`, `agentdb.tenant_id`, `agentdb.principal_id`, `agentdb.group_ids`).
 * Takes zero `FOR SHARE` catalog row locks.
 */
export async function withOutboxTransaction<T>(
  pool: Pool,
  context: OutboxTransactionContext,
  work: (client: PoolClient) => Promise<T>,
  options: { timeoutMs: number },
): Promise<T> {
  if (
    !Number.isSafeInteger(options.timeoutMs) ||
    options.timeoutMs < 1 ||
    options.timeoutMs > 600_000
  ) {
    throw new CommandError('validation_failed', 'transaction deadline');
  }
  if (context.scope !== 'tenant' && context.scope !== 'platform') {
    throw new CommandError('validation_failed', 'request identity');
  }
  const client = await pool.connect();
  let discard = false;
  try {
    try {
      const groupLiteral = context.groupIds?.length ? `{${context.groupIds.join(',')}}` : '';
      const begin = client.query('BEGIN');
      const setContext = client.query(
        `SELECT set_config('statement_timeout', $1, true),
                set_config('agentdb.scope', $2, true),
                set_config('agentdb.tenant_id', $3, true),
                set_config('agentdb.principal_id', $4, true),
                set_config('agentdb.group_ids', $5, true)`,
        [
          String(options.timeoutMs),
          context.scope,
          context.tenantId ?? '',
          context.principalId ?? '',
          groupLiteral,
        ],
      );
      await Promise.all([begin, setContext]);
    } catch (error) {
      throwIfPostgres(error);
    }
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    discard = !(await rollbackForReuse(client, error));
    throw postgresRequestFailure(error) ?? error;
  } finally {
    client.release(discard);
  }
}

export function outboxContextFromIdentity(identity: RequestIdentity): OutboxTransactionContext {
  const groupIds = (identity as RequestIdentity & { groupIds?: readonly string[] }).groupIds;
  return {
    scope: identity.scope === 'platform' ? 'platform' : 'tenant',
    tenantId: identity.scope === 'platform' ? undefined : identity.tenantId,
    principalId: identity.principalId,
    groupIds,
  };
}

function dedupeKey(
  tenantId: string,
  principalId: string,
  recipientId: string,
  messageId: string,
): string {
  return `${tenantId}\0${principalId}\0${recipientId}\0${messageId}`;
}

function callerPairKey(tenantId: string, principalId: string): string {
  return `${tenantId}\0${principalId}`;
}

function compareInsertOrder(a: SharedOutboxAdmissionInput, b: SharedOutboxAdmissionInput): number {
  if (a.tenantId !== b.tenantId) return a.tenantId < b.tenantId ? -1 : 1;
  if (a.principalId !== b.principalId) return a.principalId < b.principalId ? -1 : 1;
  if (a.recipientId !== b.recipientId) return a.recipientId < b.recipientId ? -1 : 1;
  if (a.messageId !== b.messageId) return a.messageId < b.messageId ? -1 : 1;
  return 0;
}

type ExistingOutboxRow = {
  tenant_id: string;
  principal_id: string;
  recipient_id: string;
  message_id: string;
  delivery_id: string;
  destination_pin: string | null;
  intent_sha256: Buffer;
  outcome: string;
  receipt: Record<string, unknown> | null;
  traceparent: string | null;
};

async function fetchExistingOutboxRows(
  client: SqlClient,
  entries: readonly SharedOutboxAdmissionInput[],
): Promise<Map<string, ExistingOutboxRow>> {
  if (entries.length === 0) return new Map();
  const rows = await queryRows<ExistingOutboxRow & Record<string, unknown>>(
    client,
    `SELECT
       m.tenant_id,
       m.principal_id,
       m.recipient_id,
       m.message_id,
       m.delivery_id,
       m.destination_pin,
       m.intent_sha256,
       m.outcome,
       m.receipt,
       m.traceparent
     FROM unnest($1::uuid[], $2::uuid[], $3::text[], $4::text[])
       AS k(tenant_id, principal_id, recipient_id, message_id)
     JOIN core.message_outbound m
       ON m.partition_tier = 'hot'
      AND m.tenant_id = k.tenant_id
      AND m.principal_id = k.principal_id
      AND m.recipient_id = k.recipient_id
      AND m.message_id = k.message_id`,
    [
      entries.map((e) => e.tenantId),
      entries.map((e) => e.principalId),
      entries.map((e) => e.recipientId),
      entries.map((e) => e.messageId),
    ],
  );
  const byKey = new Map<string, ExistingOutboxRow>();
  for (const row of rows) {
    byKey.set(dedupeKey(row.tenant_id, row.principal_id, row.recipient_id, row.message_id), row);
  }
  return byKey;
}

function replayOrConflictRow(
  entry: SharedOutboxAdmissionInput,
  existing: ExistingOutboxRow,
): SharedOutboxAdmissionRow {
  if (existing.destination_pin !== entry.destinationPin) {
    return {
      status: 'conflict',
      reason: 'outbound destination changed',
      delivery_id: existing.delivery_id,
      job_id: existing.delivery_id,
      task_id: existing.delivery_id,
      context_id: entry.contextId ?? existing.delivery_id,
      outcome: existing.outcome,
      receipt: existing.receipt,
      traceparent: existing.traceparent,
    };
  }
  if (!existing.intent_sha256.equals(entry.intentSha256)) {
    return {
      status: 'conflict',
      reason: 'outbound message changed',
      delivery_id: existing.delivery_id,
      job_id: existing.delivery_id,
      task_id: existing.delivery_id,
      context_id: entry.contextId ?? existing.delivery_id,
      outcome: existing.outcome,
      receipt: existing.receipt,
      traceparent: existing.traceparent,
    };
  }
  return {
    status: 'replay',
    reason: null,
    delivery_id: existing.delivery_id,
    job_id: existing.delivery_id,
    task_id: existing.delivery_id,
    context_id: entry.contextId ?? existing.delivery_id,
    outcome: existing.outcome,
    receipt: existing.receipt,
    traceparent: existing.traceparent,
  };
}

/**
 * Admits a coalesced cross-caller batch directly into `core.message_outbound` (hot partition)
 * using one unnest INSERT (`ON CONFLICT DO NOTHING`) sorted deterministically by dedupe key.
 * Takes zero `FOR SHARE` catalog row locks and zero advisory locks.
 */
export async function admitSharedOutboxBatch(
  client: SqlClient,
  entries: readonly SharedOutboxAdmissionInput[],
  limits: { maxPending: number; maxTtlSeconds: number; retentionSeconds: number },
): Promise<SharedOutboxAdmissionRow[]> {
  if (entries.length === 0) return [];

  const distinctCallers = new Map<string, { tenantId: string; principalId: string }>();
  const callerBatchCounts = new Map<string, number>();
  for (const entry of entries) {
    const key = callerPairKey(entry.tenantId, entry.principalId);
    if (!distinctCallers.has(key)) {
      distinctCallers.set(key, { tenantId: entry.tenantId, principalId: entry.principalId });
    }
    callerBatchCounts.set(key, (callerBatchCounts.get(key) ?? 0) + 1);
  }
  const callerList = [...distinctCallers.values()];
  const snapshotRows = await queryRows<{
    now_ms: number;
    tenant_id: string;
    principal_id: string;
    pending: number;
  }>(
    client,
    `WITH callers AS (
       SELECT t.tenant_id, t.principal_id
       FROM unnest($1::uuid[], $2::uuid[]) AS t(tenant_id, principal_id)
     )
     SELECT
       (extract(epoch FROM clock_timestamp()) * 1000)::float8 AS now_ms,
       c.tenant_id,
       c.principal_id,
       (
         SELECT count(*)::int
         FROM core.message_outbound m
         WHERE m.partition_tier = 'hot'
           AND m.tenant_id = c.tenant_id
           AND m.principal_id = c.principal_id
           AND m.outcome = 'pending'
       ) AS pending
     FROM callers c`,
    [callerList.map((c) => c.tenantId), callerList.map((c) => c.principalId)],
  );

  const nowMs = snapshotRows[0]?.now_ms ?? Date.now();
  const pendingByCaller = new Map<string, number>();
  const nearLimitCallers = new Set<string>();
  for (const row of snapshotRows) {
    const key = callerPairKey(row.tenant_id, row.principal_id);
    const pending = Number(row.pending ?? 0);
    pendingByCaller.set(key, pending);
    if (pending + (callerBatchCounts.get(key) ?? 0) > limits.maxPending) {
      nearLimitCallers.add(key);
    }
  }

  // Pre-check existing rows for callers whose batch could exceed maxPending or entries whose
  // expiry is outside the fresh TTL window, so replays never fail as overloaded or expired.
  const precheckCandidates = entries.filter((e) => {
    if (nearLimitCallers.has(callerPairKey(e.tenantId, e.principalId))) return true;
    const expiresMs = Date.parse(e.expiresAt);
    const ttlMs = expiresMs - nowMs;
    return !Number.isFinite(expiresMs) || ttlMs <= 0 || ttlMs > limits.maxTtlSeconds * 1000;
  });
  const precheckedExisting =
    precheckCandidates.length > 0
      ? await fetchExistingOutboxRows(client, precheckCandidates)
      : new Map<string, ExistingOutboxRow>();

  const results: (SharedOutboxAdmissionRow | undefined)[] = new Array(entries.length);
  const firstSeenInBatch = new Map<
    string,
    { index: number; entry: SharedOutboxAdmissionInput; duplicates: number[] }
  >();
  const toInsert: { index: number; entry: SharedOutboxAdmissionInput; retainUntilIso: string }[] =
    [];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    const key = dedupeKey(entry.tenantId, entry.principalId, entry.recipientId, entry.messageId);

    const existing = precheckedExisting.get(key);
    if (existing) {
      results[i] = replayOrConflictRow(entry, existing);
      continue;
    }

    const earlier = firstSeenInBatch.get(key);
    if (earlier) {
      if (
        earlier.entry.destinationPin !== entry.destinationPin ||
        !earlier.entry.intentSha256.equals(entry.intentSha256)
      ) {
        results[i] = {
          status: 'conflict',
          reason:
            earlier.entry.destinationPin !== entry.destinationPin
              ? 'outbound destination changed'
              : 'outbound message changed',
          delivery_id: '',
          job_id: '',
          task_id: '',
          context_id: entry.contextId ?? '',
          outcome: '',
          receipt: null,
          traceparent: null,
        };
      } else {
        earlier.duplicates.push(i);
      }
      continue;
    }

    const expiresMs = Date.parse(entry.expiresAt);
    const ttlMs = expiresMs - nowMs;
    if (!Number.isFinite(expiresMs) || ttlMs <= 0 || ttlMs > limits.maxTtlSeconds * 1000) {
      results[i] = {
        status: 'invalid',
        reason: 'outbound expiry',
        delivery_id: '',
        job_id: '',
        task_id: '',
        context_id: entry.contextId ?? '',
        outcome: '',
        receipt: null,
        traceparent: null,
      };
      continue;
    }

    const cKey = callerPairKey(entry.tenantId, entry.principalId);
    const currentPending = pendingByCaller.get(cKey) ?? 0;
    if (currentPending >= limits.maxPending) {
      results[i] = {
        status: 'overloaded',
        reason: 'outbound backlog',
        delivery_id: '',
        job_id: '',
        task_id: '',
        context_id: entry.contextId ?? '',
        outcome: '',
        receipt: null,
        traceparent: null,
      };
      continue;
    }

    pendingByCaller.set(cKey, currentPending + 1);
    firstSeenInBatch.set(key, { index: i, entry, duplicates: [] });
    const retainUntilMs = Math.max(expiresMs, nowMs + limits.retentionSeconds * 1000);
    toInsert.push({
      index: i,
      entry,
      retainUntilIso: new Date(retainUntilMs).toISOString(),
    });
  }

  if (toInsert.length > 0) {
    // Deterministic ascending dedupe-key ordering avoids unique-index deadlocks under concurrency.
    const sorted = [...toInsert].sort((a, b) => compareInsertOrder(a.entry, b.entry));
    const insertedRows = await queryRows<{
      tenant_id: string;
      principal_id: string;
      recipient_id: string;
      message_id: string;
      delivery_id: string;
      outcome: string;
      receipt: Record<string, unknown> | null;
      traceparent: string | null;
    }>(
      client,
      `INSERT INTO core.message_outbound (
         partition_tier,
         tenant_id,
         principal_id,
         recipient_id,
         message_id,
         destination_pin,
         intent,
         intent_sha256,
         traceparent,
         outcome,
         expires_at,
         retain_until
       )
       SELECT
         'hot',
         t.tenant_id,
         t.principal_id,
         t.recipient_id,
         t.message_id,
         t.destination_pin,
         t.intent,
         t.intent_sha256,
         t.traceparent,
         'pending',
         t.expires_at,
         t.retain_until
       FROM unnest(
         $1::uuid[],
         $2::uuid[],
         $3::text[],
         $4::text[],
         $5::text[],
         $6::jsonb[],
         $7::bytea[],
         $8::text[],
         $9::timestamptz[],
         $10::timestamptz[]
       ) AS t(
         tenant_id,
         principal_id,
         recipient_id,
         message_id,
         destination_pin,
         intent,
         intent_sha256,
         traceparent,
         expires_at,
         retain_until
       )
       ON CONFLICT DO NOTHING
       RETURNING
         tenant_id,
         principal_id,
         recipient_id,
         message_id,
         delivery_id,
         outcome,
         receipt,
         traceparent`,
      [
        sorted.map((item) => item.entry.tenantId),
        sorted.map((item) => item.entry.principalId),
        sorted.map((item) => item.entry.recipientId),
        sorted.map((item) => item.entry.messageId),
        sorted.map((item) => item.entry.destinationPin),
        sorted.map((item) => item.entry.intentJson),
        sorted.map((item) => item.entry.intentSha256),
        sorted.map((item) => item.entry.traceparent),
        sorted.map((item) => item.entry.expiresAt),
        sorted.map((item) => item.retainUntilIso),
      ],
    );

    const insertedByKey = new Map<string, (typeof insertedRows)[number]>();
    for (const row of insertedRows) {
      insertedByKey.set(
        dedupeKey(row.tenant_id, row.principal_id, row.recipient_id, row.message_id),
        row,
      );
    }

    const conflicted: { index: number; entry: SharedOutboxAdmissionInput }[] = [];
    for (const item of sorted) {
      const key = dedupeKey(
        item.entry.tenantId,
        item.entry.principalId,
        item.entry.recipientId,
        item.entry.messageId,
      );
      const inserted = insertedByKey.get(key);
      if (inserted) {
        results[item.index] = {
          status: 'accepted',
          reason: null,
          delivery_id: inserted.delivery_id,
          job_id: inserted.delivery_id,
          task_id: inserted.delivery_id,
          context_id: item.entry.contextId ?? inserted.delivery_id,
          outcome: inserted.outcome,
          receipt: inserted.receipt,
          traceparent: inserted.traceparent,
        };
      } else {
        conflicted.push({ index: item.index, entry: item.entry });
      }
    }

    if (conflicted.length > 0) {
      // Fresh READ COMMITTED SELECT resolves rows that lost an ON CONFLICT DO NOTHING race.
      const existingByKey = await fetchExistingOutboxRows(
        client,
        conflicted.map((item) => item.entry),
      );
      for (const item of conflicted) {
        const key = dedupeKey(
          item.entry.tenantId,
          item.entry.principalId,
          item.entry.recipientId,
          item.entry.messageId,
        );
        const existing = existingByKey.get(key);
        if (!existing) {
          throw new CommandError('internal_error', 'outbox dedupe row missing');
        }
        results[item.index] = replayOrConflictRow(item.entry, existing);
      }
    }

    for (const group of firstSeenInBatch.values()) {
      const primary = results[group.index]!;
      for (const dupIndex of group.duplicates) {
        const dupEntry = entries[dupIndex]!;
        results[dupIndex] =
          primary.status === 'accepted'
            ? {
                ...primary,
                status: 'replay',
                context_id: dupEntry.contextId ?? primary.delivery_id,
              }
            : { ...primary };
      }
    }
  }

  return results as SharedOutboxAdmissionRow[];
}

/**
 * Claims pending messages directly from `core.message_outbound` (hot partition) using
 * `FOR UPDATE SKIP LOCKED` over `message_outbound_hot_pending_idx`, bypassing `pg-boss`
 * and taking zero `FOR SHARE` catalog row locks.
 */
export async function claimSharedOutboxBatch(
  client: SqlClient,
  options: {
    limit: number;
    workerId: string;
    leaseSeconds: number;
    destinations: Readonly<Record<string, string>>;
    retryDelaySeconds: number;
    tenantId?: string | undefined;
    principalId?: string | undefined;
  },
): Promise<{ claims: SharedOutboxClaimRow[]; closed: SharedOutboxClaimRow[] }> {
  if (!Number.isSafeInteger(options.limit) || options.limit < 1 || options.limit > 256) {
    throw new CommandError('validation_failed', 'claim batch size');
  }
  const params: unknown[] = [options.limit, options.workerId, options.leaseSeconds];
  const filters = [
    "partition_tier = 'hot'",
    "outcome = 'pending'",
    'available_at <= clock_timestamp()',
  ];
  if (options.tenantId) {
    params.push(options.tenantId);
    filters.push(`tenant_id = $${params.length}::uuid`);
  }
  if (options.principalId) {
    params.push(options.principalId);
    filters.push(`principal_id = $${params.length}::uuid`);
  }

  const rows = await queryRows<SharedOutboxClaimRow & Record<string, unknown>>(
    client,
    `WITH candidate AS (
       SELECT partition_tier, tenant_id, delivery_id
       FROM core.message_outbound
       WHERE ${filters.join(' AND ')}
       ORDER BY available_at ASC, created_at ASC, delivery_id ASC
       LIMIT $1::integer
       FOR UPDATE SKIP LOCKED
     )
     UPDATE core.message_outbound m
     SET
       outcome = CASE
         WHEN m.expires_at <= clock_timestamp() THEN
           CASE WHEN m.attempt_count > 0 THEN 'uncertain' ELSE 'expired' END
         ELSE 'claimed'
       END,
       claimed_by = CASE
         WHEN m.expires_at <= clock_timestamp() THEN NULL
         ELSE $2::text
       END,
       claimed_at = CASE
         WHEN m.expires_at <= clock_timestamp() THEN m.claimed_at
         ELSE clock_timestamp()
       END,
       lease_expires_at = CASE
         WHEN m.expires_at <= clock_timestamp() THEN NULL
         ELSE clock_timestamp() + make_interval(secs => $3::double precision)
       END,
       attempt_count = CASE
         WHEN m.expires_at <= clock_timestamp() THEN m.attempt_count
         ELSE m.attempt_count + 1
       END
     FROM candidate c
     WHERE m.partition_tier = c.partition_tier
       AND m.tenant_id = c.tenant_id
       AND m.delivery_id = c.delivery_id
     RETURNING
       m.tenant_id,
       m.principal_id,
       m.delivery_id,
       m.recipient_id,
       m.message_id,
       m.destination_pin,
       m.intent,
       m.receipt,
       m.traceparent,
       m.outcome,
       m.attempt_count,
       m.claimed_by`,
    params,
  );

  const claims: SharedOutboxClaimRow[] = [];
  const closed: SharedOutboxClaimRow[] = [];
  const unpinned: SharedOutboxClaimRow[] = [];

  for (const row of rows) {
    if (row.outcome === 'expired' || row.outcome === 'uncertain') {
      closed.push(row);
      continue;
    }
    const pinned = options.destinations[row.recipient_id];
    if (!pinned || row.destination_pin !== pinned) {
      unpinned.push(row);
      continue;
    }
    claims.push(row);
  }

  if (unpinned.length > 0) {
    await queryRows(
      client,
      `UPDATE core.message_outbound m
       SET
         outcome = 'pending',
         claimed_by = NULL,
         lease_expires_at = NULL,
         attempt_count = GREATEST(m.attempt_count - 1, 0),
         available_at = clock_timestamp() + make_interval(secs => $3::double precision)
       FROM unnest($1::uuid[], $2::uuid[]) AS u(tenant_id, delivery_id)
       WHERE m.partition_tier = 'hot'
         AND m.tenant_id = u.tenant_id
         AND m.delivery_id = u.delivery_id
         AND m.outcome = 'claimed'`,
      [
        unpinned.map((row) => row.tenant_id),
        unpinned.map((row) => row.delivery_id),
        options.retryDelaySeconds,
      ],
    );
  }

  return { claims, closed };
}

/**
 * Settles a batch of claimed outbox deliveries directly in `core.message_outbound`,
 * fenced on `(outcome = 'claimed', attempt_count, claimed_by)`.
 */
export async function settleSharedOutboxBatch(
  client: SqlClient,
  settlements: readonly SharedOutboxSettlementInput[],
  retryDelaySeconds: number,
): Promise<string[]> {
  if (settlements.length === 0) return [];
  const rows = await queryRows<{ ord: number; status: string }>(
    client,
    `WITH input AS (
       SELECT *
       FROM unnest(
         $1::int[],
         $2::uuid[],
         $3::uuid[],
         $4::integer[],
         $5::text[],
         $6::text[],
         $7::jsonb[]
       ) AS t(ord, tenant_id, delivery_id, attempt_count, claimed_by, target_outcome, receipt)
     ),
     updated AS (
       UPDATE core.message_outbound m
       SET
         outcome = CASE
           WHEN i.target_outcome IN ('retry', 'poll') THEN 'pending'
           ELSE i.target_outcome
         END,
         receipt = CASE
           WHEN i.receipt IS NOT NULL THEN i.receipt
           ELSE m.receipt
         END,
         claimed_by = NULL,
         lease_expires_at = NULL,
         available_at = CASE
           WHEN i.target_outcome IN ('retry', 'poll')
             THEN clock_timestamp() + make_interval(secs => $8::double precision)
           ELSE m.available_at
         END
       FROM input i
       WHERE m.partition_tier = 'hot'
         AND m.tenant_id = i.tenant_id
         AND m.delivery_id = i.delivery_id
         AND m.outcome = 'claimed'
         AND m.attempt_count = i.attempt_count
         AND (i.claimed_by IS NULL OR m.claimed_by = i.claimed_by)
       RETURNING m.tenant_id, m.delivery_id
     )
     SELECT
       i.ord,
       CASE WHEN u.delivery_id IS NOT NULL THEN i.target_outcome ELSE 'stale' END AS status
     FROM input i
     LEFT JOIN updated u
       ON u.tenant_id = i.tenant_id
      AND u.delivery_id = i.delivery_id
     ORDER BY i.ord`,
    [
      settlements.map((_, i) => i),
      settlements.map((s) => s.tenantId),
      settlements.map((s) => s.deliveryId),
      settlements.map((s) => s.attemptCount),
      settlements.map((s) => s.claimedBy),
      settlements.map((s) => s.outcome),
      settlements.map((s) => (s.receipt ? JSON.stringify(s.receipt) : null)),
      retryDelaySeconds,
    ],
  );
  if (rows.length !== settlements.length) {
    throw new CommandError('internal_error');
  }
  return rows.map((row) => row.status);
}

/**
 * Reconciles expired delivery leases directly in `core.message_outbound` via
 * `message_outbound_hot_lease_idx` and `FOR UPDATE SKIP LOCKED` (zero pg-boss).
 */
export async function reconcileSharedOutboxLeases(
  client: SqlClient,
  options: {
    retryLimit: number;
    limit?: number;
    tenantId?: string | undefined;
    principalId?: string | undefined;
  },
): Promise<number> {
  const limit = options.limit ?? 100;
  const params: unknown[] = [limit, options.retryLimit];
  const filters = [
    "partition_tier = 'hot'",
    "outcome = 'claimed'",
    'lease_expires_at <= clock_timestamp()',
  ];
  if (options.tenantId) {
    params.push(options.tenantId);
    filters.push(`tenant_id = $${params.length}::uuid`);
  }
  if (options.principalId) {
    params.push(options.principalId);
    filters.push(`principal_id = $${params.length}::uuid`);
  }
  const rows = await queryRows<{ delivery_id: string }>(
    client,
    `WITH stale AS (
       SELECT partition_tier, tenant_id, delivery_id
       FROM core.message_outbound
       WHERE ${filters.join(' AND ')}
       ORDER BY lease_expires_at ASC
       LIMIT $1::integer
       FOR UPDATE SKIP LOCKED
     )
     UPDATE core.message_outbound m
     SET
       outcome = CASE
         WHEN m.expires_at <= clock_timestamp() OR m.attempt_count > $2::integer THEN
           CASE WHEN m.attempt_count > 0 THEN 'uncertain' ELSE 'expired' END
         ELSE 'pending'
       END,
       claimed_by = NULL,
       lease_expires_at = NULL,
       available_at = CASE
         WHEN m.expires_at <= clock_timestamp() OR m.attempt_count > $2::integer THEN m.available_at
         ELSE clock_timestamp()
       END
     FROM stale s
     WHERE m.partition_tier = s.partition_tier
       AND m.tenant_id = s.tenant_id
       AND m.delivery_id = s.delivery_id
     RETURNING m.delivery_id`,
    params,
  );
  return rows.length;
}

export async function readOutboxDelivery(
  client: SqlClient,
  deliveryId: string,
): Promise<OutboxDeliveryRecord | undefined> {
  return queryOne<OutboxDeliveryRecord>(
    client,
    'SELECT * FROM core.message_outbound WHERE delivery_id=$1::uuid',
    [deliveryId],
  );
}
