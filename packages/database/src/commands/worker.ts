import { randomUUID } from 'node:crypto';
import { CommandError, queryOne, type SqlClient } from '../sql.js';
import { completeIntakeClaim } from './intake-claim.js';

/**
 * Replay first, claim only when there is nothing to replay, in one statement.
 *
 * - `_lock` (only with a lock key) takes the transaction-scoped advisory lock that
 *   serializes one claim key, so a concurrent retry waits for the first claim to commit.
 * - `_replay` reads `_lock`, so it runs after the lock is held. Both functions are VOLATILE
 *   plpgsql: their queries take a fresh READ COMMITTED snapshot, so a claim committed while
 *   this statement waited for the lock is seen. `_replay` is MATERIALIZED and runs once.
 * - `core.cmd_claim_work` sits behind an uncorrelated `WHERE (SELECT claim FROM _replay) IS
 *   NULL`, an InitPlan evaluated before the row scan: on a replay the function is never called.
 */
function claimSql(withLock: boolean): string {
  const lock = withLock
    ? '_lock AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtextextended($5::text, 0)) AS locked), '
    : '';
  const from = withLock ? ' FROM _lock' : '';
  return (
    `WITH ${lock}_replay AS MATERIALIZED ` +
    `(SELECT core.queue_replay_claim($1::text, $2::bytea) AS claim${from}) ` +
    `SELECT COALESCE((SELECT claim FROM _replay), ` +
    `(SELECT core.cmd_claim_work($3::uuid, $4::uuid, $1::text, $2::bytea)${from} ` +
    `WHERE (SELECT claim FROM _replay) IS NULL)) AS claim`
  );
}

/**
 * Claims one ready core.queue row for the worker's pool (core.cmd_claim_work). A key whose
 * claim already committed replays that claim with a freshly minted attempt token
 * (core.queue_replay_claim). Returns null when nothing is ready. The claim of a managed
 * intake row is completed to a full ClaimResource (completeIntakeClaim), which sends no
 * query for any other kind of claim.
 *
 * Lock, replay and claim are one round trip. With `lockKey` the statement first takes the
 * advisory lock that serializes that key for the rest of the transaction.
 */
export async function claimQueueItem(
  client: SqlClient,
  input: { dispatchId?: string; idempotencyKey: string; requestHash: Buffer; lockKey?: string },
): Promise<Record<string, unknown> | null> {
  const withLock = input.lockKey !== undefined;
  const row = await queryOne<{ claim: Record<string, unknown> | null }>(
    client,
    claimSql(withLock),
    [
      input.idempotencyKey,
      input.requestHash,
      randomUUID(),
      input.dispatchId ?? null,
      ...(withLock ? [input.lockKey] : []),
    ],
  );
  return row?.claim ? completeIntakeClaim(client, row.claim) : null;
}

export async function claimWork(
  client: SqlClient,
  input: { dispatchId?: string; idempotencyKey: string; requestHash: Buffer },
): Promise<Record<string, unknown>> {
  return (await claimQueueItem(client, input)) ?? {};
}

export async function heartbeatAttempt(
  client: SqlClient,
  input: { attemptId: string; generation: number },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_heartbeat_attempt: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_heartbeat_attempt($1::uuid, $2)`,
    [input.attemptId, input.generation],
  );
  return row?.cmd_heartbeat_attempt ?? {};
}

export async function parkAttempt(
  client: SqlClient,
  input: {
    attemptId: string;
    generation: number;
    checkpointId: string;
    idempotencyKey?: string;
    requestHash?: Buffer;
  },
): Promise<Record<string, unknown>> {
  // A managed intake attempt pauses through its processing outcome (paused). A park would
  // continue the row as a kind 'work' successor (core.queue_continue) that
  // core.processing_apply_outcome refuses to settle, and leave the processing item done.
  const parked = await queryOne<{ kind: string }>(
    client,
    `SELECT q.kind FROM core.work_attempts a
       JOIN core.queue q ON q.tenant_id = a.tenant_id AND q.item_id = a.work_item_id
      WHERE a.tenant_id = core.current_tenant_id() AND a.attempt_id = $1::uuid`,
    [input.attemptId],
  );
  if (parked?.kind === 'intake') {
    throw new CommandError('invalid_transition', 'managed processing attempt: settle it paused');
  }
  // With a key, the park commits its receipt atomically (operation attempt.parked).
  const row = await queryOne<{ cmd_park_attempt: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_park_attempt($1::uuid, $2, $3::uuid, $4, $5)`,
    [
      input.attemptId,
      input.generation,
      input.checkpointId,
      input.idempotencyKey ?? null,
      input.requestHash ?? null,
    ],
  );
  return row?.cmd_park_attempt ?? {};
}

export async function completeAttempt(
  client: SqlClient,
  input: {
    attemptId: string;
    generation: number;
    resultSha256: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_complete_attempt: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_complete_attempt($1::uuid, $2, $3, $4, $5)`,
    [
      input.attemptId,
      input.generation,
      input.resultSha256,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_complete_attempt ?? {};
}

export async function failAttempt(
  client: SqlClient,
  input: {
    attemptId: string;
    generation: number;
    idempotencyKey: string;
    requestHash: Buffer;
    reason?: string;
    retryable?: boolean;
  },
): Promise<Record<string, unknown>> {
  // A retryable failure returns the row to ready with backoff; otherwise it is dead-lettered.
  const row = await queryOne<{ cmd_fail_attempt: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_fail_attempt($1::uuid, $2, $3, $4, $5, $6::boolean)`,
    [
      input.attemptId,
      input.generation,
      input.idempotencyKey,
      input.requestHash,
      input.reason ?? null,
      input.retryable ?? true,
    ],
  );
  return row?.cmd_fail_attempt ?? {};
}

export async function startExecution(
  client: SqlClient,
  input: { attemptId: string; generation: number },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_start_execution: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_start_execution($1::uuid, $2::uuid, $3)`,
    [randomUUID(), input.attemptId, input.generation],
  );
  return row?.cmd_start_execution ?? {};
}

export async function recordEvidence(
  client: SqlClient,
  input: { executionId: string; generation: number; sha256: string },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_record_evidence: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_record_evidence($1::uuid, $2, $3)`,
    [input.executionId, input.generation, input.sha256],
  );
  return row?.cmd_record_evidence ?? {};
}

export async function finishExecution(
  client: SqlClient,
  input: { executionId: string; generation: number; lifecycle: string },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_finish_execution: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_finish_execution($1::uuid, $2, $3)`,
    [input.executionId, input.generation, input.lifecycle],
  );
  return row?.cmd_finish_execution ?? {};
}
