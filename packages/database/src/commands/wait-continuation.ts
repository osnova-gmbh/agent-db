import { randomUUID } from 'node:crypto';
import { CommandError, queryOne, queryRows, type SqlClient } from '../sql.js';
import {
  appendCoreEvent,
  mapRawSignalRow,
  type SignalConsumerPlane,
  type SignalRecordRow,
  type SignalRecoverability,
  type SignalSeverity,
} from './signals.js';

export const WAIT_CONTINUATION_KEY = 'wait.continuation' as const;

export interface SignalWaitPredicate {
  readonly matchAny?: boolean;
  readonly signalTypeKey?: string;
  readonly signalTypeKeys?: readonly string[];
  readonly normalizedCode?: string;
  readonly normalizedCodes?: readonly string[];
  readonly severities?: readonly SignalSeverity[];
  readonly recoverabilities?: readonly SignalRecoverability[];
  readonly consumerPlanes?: readonly SignalConsumerPlane[];
  readonly sourceIdentity?: string;
  readonly requestId?: string;
  readonly ruleId?: string;
  readonly caseId?: string;
  readonly taskId?: string;
  readonly runId?: string;
  readonly workItemId?: string;
  readonly detailsMatch?: Readonly<Record<string, unknown>>;
  readonly statuses?: readonly ('active' | 'resolved' | 'superseded')[];
  /** Nested signal predicate allowed inside `wait_kind = 'composite'` (`timer || signal`). */
  readonly signal?: SignalWaitPredicate;
}

export interface WaitContinuationOutcome {
  readonly continued: boolean;
  readonly reason:
    | 'continued'
    | 'already_settled'
    | 'predecessor_already_settled'
    | 'wait_not_found'
    | 'no_parked_predecessor';
  readonly tenantId: string;
  readonly waitId: string;
  readonly triggerKind: 'signal' | 'timer';
  readonly signalId: string | null;
  readonly predecessorWorkItemId: string | null;
  readonly successorWorkItemId: string | null;
  readonly successorGeneration: number | null;
  readonly continuationKey: typeof WAIT_CONTINUATION_KEY | null;
  readonly eventId: string | null;
}

function deepSubsetMatch(actual: unknown, expected: unknown): boolean {
  if (expected === actual) return true;
  if (expected === null || actual === null) return false;
  if (typeof expected !== 'object' || typeof actual !== 'object') return false;
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return false;
    return expected.every((item, idx) => deepSubsetMatch(actual[idx], item));
  }
  const actualObj = actual as Record<string, unknown>;
  for (const [key, val] of Object.entries(expected as Record<string, unknown>)) {
    if (!(key in actualObj) || !deepSubsetMatch(actualObj[key], val)) return false;
  }
  return true;
}

function unwrapSignalPredicate(raw: unknown): SignalWaitPredicate | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as SignalWaitPredicate;
  if (rec.signal && typeof rec.signal === 'object' && !Array.isArray(rec.signal)) {
    return rec.signal;
  }
  return rec;
}

function hasAtLeastOneCriterion(predicate: SignalWaitPredicate): boolean {
  return Boolean(
    predicate.matchAny === true ||
      predicate.signalTypeKey ||
      (predicate.signalTypeKeys && predicate.signalTypeKeys.length > 0) ||
      predicate.normalizedCode ||
      (predicate.normalizedCodes && predicate.normalizedCodes.length > 0) ||
      (predicate.severities && predicate.severities.length > 0) ||
      (predicate.recoverabilities && predicate.recoverabilities.length > 0) ||
      (predicate.consumerPlanes && predicate.consumerPlanes.length > 0) ||
      predicate.sourceIdentity ||
      predicate.requestId ||
      predicate.ruleId ||
      predicate.caseId ||
      predicate.taskId ||
      predicate.runId ||
      predicate.workItemId ||
      (predicate.detailsMatch && Object.keys(predicate.detailsMatch).length > 0),
  );
}

/**
 * Pure deterministic matcher for WS4-T04 signal-predicate waits.
 * Fails closed when a wait predicate specifies no criteria (unless `matchAny: true`).
 */
export function matchesSignalPredicate(
  rawPredicate: unknown,
  signal: Pick<
    SignalRecordRow,
    | 'signalTypeKey'
    | 'normalizedCode'
    | 'severity'
    | 'recoverability'
    | 'consumerPlanes'
    | 'sourceIdentity'
    | 'requestId'
    | 'ruleId'
    | 'scopeRefs'
    | 'details'
    | 'status'
  >,
): boolean {
  const predicate = unwrapSignalPredicate(rawPredicate);
  if (!predicate || !hasAtLeastOneCriterion(predicate)) return false;

  const allowedStatuses = predicate.statuses?.length ? predicate.statuses : (['active'] as const);
  if (!allowedStatuses.includes(signal.status)) return false;

  if (predicate.signalTypeKey && signal.signalTypeKey !== predicate.signalTypeKey) return false;
  if (
    predicate.signalTypeKeys &&
    predicate.signalTypeKeys.length > 0 &&
    !predicate.signalTypeKeys.includes(signal.signalTypeKey)
  ) {
    return false;
  }
  if (
    predicate.normalizedCode &&
    signal.normalizedCode.toUpperCase() !== predicate.normalizedCode.toUpperCase()
  ) {
    return false;
  }
  if (
    predicate.normalizedCodes &&
    predicate.normalizedCodes.length > 0 &&
    !predicate.normalizedCodes.some(
      (code) => code.toUpperCase() === signal.normalizedCode.toUpperCase(),
    )
  ) {
    return false;
  }
  if (
    predicate.severities &&
    predicate.severities.length > 0 &&
    !predicate.severities.includes(signal.severity)
  ) {
    return false;
  }
  if (
    predicate.recoverabilities &&
    predicate.recoverabilities.length > 0 &&
    !predicate.recoverabilities.includes(signal.recoverability)
  ) {
    return false;
  }
  if (
    predicate.consumerPlanes &&
    predicate.consumerPlanes.length > 0 &&
    !predicate.consumerPlanes.some((plane) => signal.consumerPlanes.includes(plane))
  ) {
    return false;
  }
  if (predicate.sourceIdentity && signal.sourceIdentity !== predicate.sourceIdentity) return false;
  if (predicate.requestId && signal.requestId !== predicate.requestId) return false;
  if (predicate.ruleId && signal.ruleId !== predicate.ruleId) return false;
  if (predicate.caseId && signal.scopeRefs.caseId !== predicate.caseId) return false;
  if (predicate.taskId && signal.scopeRefs.taskId !== predicate.taskId) return false;
  if (predicate.runId && signal.scopeRefs.runId !== predicate.runId) return false;
  if (predicate.workItemId && signal.scopeRefs.workItemId !== predicate.workItemId) return false;
  if (predicate.detailsMatch && !deepSubsetMatch(signal.details, predicate.detailsMatch)) {
    return false;
  }
  return true;
}

interface RawWaitDbRow extends Record<string, unknown> {
  tenant_id: string;
  wait_id: string;
  run_id: string;
  case_id: string | null;
  task_id: string | null;
  work_item_id: string | null;
  attempt_id: string | null;
  wait_kind: string;
  predicate: Record<string, unknown>;
  wake_at: Date | string | null;
  status: string;
  satisfied_by_signal_id: string | null;
  continuation_work_item_id: string | null;
  continuation_key: string | null;
  created_at: Date | string;
}

interface RawWorkItemDbRow extends Record<string, unknown> {
  tenant_id: string;
  work_item_id: string;
  run_id: string;
  task_id: string | null;
  case_id: string | null;
  definition_id: string;
  installation_id: string;
  parent_work_item_id: string | null;
  root_work_item_id: string | null;
  generation: number;
  lifecycle: string;
  priority: number;
  max_attempts: number;
  payload: Record<string, unknown>;
}

/**
 * Atomically settles a parked wait and its parked predecessor work item as `continued`,
 * materializing AT MOST ONE higher-generation successor work item under idempotency key
 * `(tenant_id, wait_id, 'wait.continuation')` without requiring manual `/resume`.
 *
 * Race-safe under concurrent `timer || signal` triggers (both single `composite` wait
 * AND dual sibling waits sharing the same parked `work_item_id`).
 */
export async function materializeWaitContinuation(
  client: SqlClient,
  input: {
    readonly tenantId: string;
    readonly waitId: string;
    readonly triggerKind: 'signal' | 'timer';
    readonly signalId?: string | null;
    readonly recoverability?: SignalRecoverability | null;
    readonly controllerAction?: string | null;
  },
): Promise<WaitContinuationOutcome> {
  // Lock the wait row first to serialize competing triggers on the same wait.
  const wait = await queryOne<RawWaitDbRow>(
    client,
    `SELECT *
       FROM core.waits
      WHERE tenant_id = $1::uuid
        AND wait_id = $2::uuid
      FOR UPDATE`,
    [input.tenantId, input.waitId],
  );
  if (!wait) {
    return {
      continued: false,
      reason: 'wait_not_found',
      tenantId: input.tenantId,
      waitId: input.waitId,
      triggerKind: input.triggerKind,
      signalId: input.signalId ?? null,
      predecessorWorkItemId: null,
      successorWorkItemId: null,
      successorGeneration: null,
      continuationKey: null,
      eventId: null,
    };
  }
  if (
    wait.status !== 'waiting' ||
    wait.continuation_key !== null ||
    wait.continuation_work_item_id !== null
  ) {
    return {
      continued: false,
      reason: 'already_settled',
      tenantId: input.tenantId,
      waitId: input.waitId,
      triggerKind: input.triggerKind,
      signalId: input.signalId ?? null,
      predecessorWorkItemId: wait.work_item_id,
      successorWorkItemId: wait.continuation_work_item_id,
      successorGeneration: null,
      continuationKey:
        wait.continuation_key === WAIT_CONTINUATION_KEY ? WAIT_CONTINUATION_KEY : null,
      eventId: null,
    };
  }

  // Lock the predecessor work item (either explicit wait.work_item_id or latest parked item on the run).
  const predecessor = wait.work_item_id
    ? await queryOne<RawWorkItemDbRow>(
        client,
        `SELECT q.*, q.item_id AS work_item_id, q.parent_item_id AS parent_work_item_id,
                q.root_item_id AS root_work_item_id, q.state AS lifecycle
           FROM core.queue q
          WHERE q.tenant_id = $1::uuid
            AND q.item_id = $2::uuid
          FOR UPDATE`,
        [input.tenantId, wait.work_item_id],
      )
    : await queryOne<RawWorkItemDbRow>(
        client,
        `SELECT q.*, q.item_id AS work_item_id, q.parent_item_id AS parent_work_item_id,
                q.root_item_id AS root_work_item_id, q.state AS lifecycle
           FROM core.queue q
          WHERE q.tenant_id = $1::uuid
            AND q.run_id = $2::uuid
            AND q.state = 'parked'
          ORDER BY q.generation DESC
          LIMIT 1
          FOR UPDATE`,
        [input.tenantId, wait.run_id],
      );

  if (!predecessor) {
    return {
      continued: false,
      reason: 'no_parked_predecessor',
      tenantId: input.tenantId,
      waitId: input.waitId,
      triggerKind: input.triggerKind,
      signalId: input.signalId ?? null,
      predecessorWorkItemId: wait.work_item_id,
      successorWorkItemId: null,
      successorGeneration: null,
      continuationKey: null,
      eventId: null,
    };
  }

  // If another sibling wait (e.g. timer vs signal dual-wait race) already settled the predecessor,
  // cancel this losing wait without creating a second successor!
  if (predecessor.lifecycle !== 'parked') {
    await queryOne(
      client,
      `UPDATE core.waits
          SET status = 'cancelled',
              satisfied_at = core.now_utc(),
              version = version + 1,
              updated_at = core.now_utc()
        WHERE tenant_id = $1::uuid
          AND wait_id = $2::uuid
          AND status = 'waiting'`,
      [input.tenantId, input.waitId],
    );
    return {
      continued: false,
      reason: 'predecessor_already_settled',
      tenantId: input.tenantId,
      waitId: input.waitId,
      triggerKind: input.triggerKind,
      signalId: input.signalId ?? null,
      predecessorWorkItemId: predecessor.work_item_id,
      successorWorkItemId: null,
      successorGeneration: null,
      continuationKey: null,
      eventId: null,
    };
  }

  const successorWorkItemId = randomUUID();
  const successorGeneration = Number(predecessor.generation) + 1;
  const rootWorkItemId = predecessor.root_work_item_id ?? predecessor.work_item_id;
  const nextPayload: Record<string, unknown> = {
    ...(predecessor.payload ?? {}),
    continuation: {
      waitId: wait.wait_id,
      continuationKey: WAIT_CONTINUATION_KEY,
      triggerKind: input.triggerKind,
      signalId: input.signalId ?? null,
      predecessorWorkItemId: predecessor.work_item_id,
      predecessorGeneration: Number(predecessor.generation),
      recoverability: input.recoverability ?? null,
      controllerAction: input.controllerAction ?? null,
    },
  };

  // 1. Settle parked predecessor as `continued`.
  const settledPred = await queryOne<{ work_item_id: string }>(
    client,
    `UPDATE core.queue
        SET state = 'done',
            updated_at = core.now_utc()
      WHERE tenant_id = $1::uuid
        AND item_id = $2::uuid
        AND state = 'parked'
      RETURNING item_id AS work_item_id`,
    [input.tenantId, predecessor.work_item_id],
  );
  if (!settledPred) {
    throw new CommandError('version_conflict', 'predecessor work item was concurrently settled');
  }

  // 2. Materialize exactly one higher-generation successor work item.
  await queryOne(
    client,
    `INSERT INTO core.queue (
       tenant_id, item_id, kind, run_id, task_id, case_id, definition_id,
       installation_id, parent_item_id, root_item_id, generation,
       state, priority, available_at, max_attempts, payload
     ) VALUES (
       $1::uuid, $2::uuid, 'work', $3::uuid, $4::uuid, $5::uuid, $6::uuid,
       $7::uuid, $8::uuid, $9::uuid, $10,
       'ready', $11, core.now_utc(), $12, $13::jsonb
     )`,
    [
      input.tenantId,
      successorWorkItemId,
      predecessor.run_id,
      predecessor.task_id,
      predecessor.case_id,
      predecessor.definition_id,
      predecessor.installation_id,
      predecessor.work_item_id,
      rootWorkItemId,
      successorGeneration,
      predecessor.priority,
      predecessor.max_attempts,
      JSON.stringify(nextPayload),
    ],
  );

  // 3. Settle the wait with idempotency key `(tenant_id, wait_id, 'wait.continuation')`.
  const targetStatus = input.triggerKind === 'signal' ? 'satisfied' : 'expired';
  const updatedWait = await queryOne<{ wait_id: string }>(
    client,
    `UPDATE core.waits
        SET status = $3,
            satisfied_by_signal_id = $4::uuid,
            continuation_work_item_id = $5::uuid,
            continuation_key = $6,
            satisfied_at = core.now_utc(),
            version = version + 1,
            updated_at = core.now_utc()
      WHERE tenant_id = $1::uuid
        AND wait_id = $2::uuid
        AND status = 'waiting'
        AND continuation_key IS NULL
      RETURNING wait_id`,
    [
      input.tenantId,
      wait.wait_id,
      targetStatus,
      input.signalId ?? null,
      successorWorkItemId,
      WAIT_CONTINUATION_KEY,
    ],
  );
  if (!updatedWait) {
    throw new CommandError('version_conflict', 'wait already continued');
  }

  // 4. Cancel any sibling still-waiting waits attached to the same parked work item.
  await queryOne(
    client,
    `UPDATE core.waits
        SET status = 'cancelled',
            satisfied_at = core.now_utc(),
            version = version + 1,
            updated_at = core.now_utc()
      WHERE tenant_id = $1::uuid
        AND work_item_id = $2::uuid
        AND wait_id <> $3::uuid
        AND status = 'waiting'`,
    [input.tenantId, predecessor.work_item_id, wait.wait_id],
  );

  // 4b. A case that no longer waits on anything is open again, as core.sweep_due_timer_waits
  // and core.cmd_finish_wait leave it. Without this, a signal-continued case stayed 'waiting'
  // and core.require_case_writer refused every later run or task in it.
  if (wait.case_id !== null) {
    await queryOne(
      client,
      `UPDATE core.cases
          SET lifecycle = 'open',
              version = version + 1,
              updated_at = core.now_utc()
        WHERE tenant_id = $1::uuid
          AND case_id = $2::uuid
          AND lifecycle = 'waiting'
          AND NOT EXISTS (SELECT FROM core.waits w
                           WHERE w.tenant_id = $1::uuid
                             AND w.case_id = $2::uuid
                             AND w.status = 'waiting')`,
      [input.tenantId, wait.case_id],
    );
  }

  // 5. Resume the parent run automatically (no manual /resume needed). Like every other run
  // transition out of 'waiting' (core.cmd_resume_task, core.queue_continue), the resume bumps
  // the run version, so a client holding the waiting run's version is fenced; each wait
  // transition above bumps the wait version the same way.
  await queryOne(
    client,
    `UPDATE core.runs
        SET lifecycle = 'queued',
            version = version + 1,
            updated_at = core.now_utc()
      WHERE tenant_id = $1::uuid
        AND run_id = $2::uuid
        AND lifecycle = 'waiting'`,
    [input.tenantId, predecessor.run_id],
  );

  // 6. Append attributed continuation event to core.events.
  const ev = await appendCoreEvent(client, {
    tenantId: input.tenantId,
    eventType: 'wait.continued',
    caseId: predecessor.case_id,
    taskId: predecessor.task_id,
    runId: predecessor.run_id,
    workItemId: successorWorkItemId,
    payload: {
      waitId: wait.wait_id,
      continuationKey: WAIT_CONTINUATION_KEY,
      triggerKind: input.triggerKind,
      signalId: input.signalId ?? null,
      predecessorWorkItemId: predecessor.work_item_id,
      successorWorkItemId,
      successorGeneration,
      recoverability: input.recoverability ?? null,
      controllerAction: input.controllerAction ?? null,
    },
  });

  return {
    continued: true,
    reason: 'continued',
    tenantId: input.tenantId,
    waitId: wait.wait_id,
    triggerKind: input.triggerKind,
    signalId: input.signalId ?? null,
    predecessorWorkItemId: predecessor.work_item_id,
    successorWorkItemId,
    successorGeneration,
    continuationKey: WAIT_CONTINUATION_KEY,
    eventId: ev.eventId,
  };
}

/**
 * Evaluates a specific signal against all waiting signal/composite waits in the same tenant.
 */
export async function evaluateSignalWaitContinuations(
  client: SqlClient,
  input: {
    readonly tenantId: string;
    readonly signalId: string;
    readonly limit?: number;
    readonly resolveControllerAction?: (recoverability: SignalRecoverability) => string;
  },
): Promise<WaitContinuationOutcome[]> {
  const rawSignal = await queryOne<Parameters<typeof mapRawSignalRow>[0]>(
    client,
    `SELECT *
       FROM core.signals
      WHERE tenant_id = $1::uuid
        AND signal_id = $2::uuid
      LIMIT 1`,
    [input.tenantId, input.signalId],
  );
  if (!rawSignal) return [];
  const signal = mapRawSignalRow(rawSignal);

  const limit = Math.max(1, Math.min(200, input.limit ?? 50));
  const candidates = await queryRows<RawWaitDbRow>(
    client,
    `SELECT *
       FROM core.waits
      WHERE tenant_id = $1::uuid
        AND status = 'waiting'
        AND wait_kind IN ('signal', 'composite')
      ORDER BY created_at ASC
      LIMIT $2`,
    [input.tenantId, limit],
  );

  const outcomes: WaitContinuationOutcome[] = [];
  for (const wait of candidates) {
    if (!matchesSignalPredicate(wait.predicate, signal)) continue;
    const outcome = await materializeWaitContinuation(client, {
      tenantId: input.tenantId,
      waitId: wait.wait_id,
      triggerKind: 'signal',
      signalId: signal.signalId,
      recoverability: signal.recoverability,
      controllerAction: input.resolveControllerAction
        ? input.resolveControllerAction(signal.recoverability)
        : null,
    });
    outcomes.push(outcome);
  }
  return outcomes;
}

/**
 * Sweep fallback for timer and composite (`timer || signal`) waits whose `wake_at <= core.now_utc()`.
 */
export async function sweepDueTimerWaitContinuations(
  client: SqlClient,
  options: { readonly limit?: number } = {},
): Promise<WaitContinuationOutcome[]> {
  const limit = Math.max(1, Math.min(200, options.limit ?? 50));
  const due = await queryRows<{ tenant_id: string; wait_id: string }>(
    client,
    `SELECT tenant_id, wait_id
       FROM core.waits
      WHERE status = 'waiting'
        AND wait_kind IN ('timer', 'composite')
        AND wake_at IS NOT NULL
        AND wake_at <= core.now_utc()
      ORDER BY wake_at ASC
      LIMIT $1`,
    [limit],
  );

  const outcomes: WaitContinuationOutcome[] = [];
  for (const row of due) {
    outcomes.push(
      await materializeWaitContinuation(client, {
        tenantId: row.tenant_id,
        waitId: row.wait_id,
        triggerKind: 'timer',
      }),
    );
  }
  return outcomes;
}

/**
 * Sweep fallback for signal-predicate waits in case a `NOTIFY agentdb_signals` delivery
 * was missed during a listener reconnect.
 */
export async function sweepSignalWaitContinuations(
  client: SqlClient,
  options: {
    readonly limit?: number;
    readonly resolveControllerAction?: (recoverability: SignalRecoverability) => string;
  } = {},
): Promise<WaitContinuationOutcome[]> {
  const limit = Math.max(1, Math.min(200, options.limit ?? 50));
  const waiting = await queryRows<RawWaitDbRow>(
    client,
    `SELECT *
       FROM core.waits
      WHERE status = 'waiting'
        AND wait_kind IN ('signal', 'composite')
      ORDER BY created_at ASC
      LIMIT $1`,
    [limit],
  );
  if (waiting.length === 0) return [];

  const signalsByTenant = new Map<string, SignalRecordRow[]>();
  const outcomes: WaitContinuationOutcome[] = [];

  for (const wait of waiting) {
    let tenantSignals = signalsByTenant.get(wait.tenant_id);
    if (!tenantSignals) {
      const rawSignals = await queryRows<Parameters<typeof mapRawSignalRow>[0]>(
        client,
        `SELECT *
           FROM core.signals
          WHERE tenant_id = $1::uuid
            AND status = 'active'
          ORDER BY recorded_at ASC
          LIMIT 200`,
        [wait.tenant_id],
      );
      tenantSignals = rawSignals.map(mapRawSignalRow);
      signalsByTenant.set(wait.tenant_id, tenantSignals);
    }

    const matched = tenantSignals.find((sig) => matchesSignalPredicate(wait.predicate, sig));
    if (!matched) continue;

    outcomes.push(
      await materializeWaitContinuation(client, {
        tenantId: wait.tenant_id,
        waitId: wait.wait_id,
        triggerKind: 'signal',
        signalId: matched.signalId,
        recoverability: matched.recoverability,
        controllerAction: options.resolveControllerAction
          ? options.resolveControllerAction(matched.recoverability)
          : null,
      }),
    );
  }

  return outcomes;
}
