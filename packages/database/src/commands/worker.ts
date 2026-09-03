import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

export async function claimWork(
  client: SqlClient,
  input: { dispatchId?: string; idempotencyKey: string; requestHash: Buffer },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_claim_work: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_claim_work($1::uuid, $2::uuid, $3, $4)`,
    [randomUUID(), input.dispatchId ?? null, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_claim_work ?? {};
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
  input: { attemptId: string; generation: number },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_park_attempt: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_park_attempt($1::uuid, $2)`,
    [input.attemptId, input.generation],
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
  input: { attemptId: string; generation: number; idempotencyKey: string; requestHash: Buffer },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_fail_attempt: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_fail_attempt($1::uuid, $2, $3, $4)`,
    [input.attemptId, input.generation, input.idempotencyKey, input.requestHash],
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

export async function claimQueueOutbox(
  client: SqlClient,
  limit = 20,
): Promise<Record<string, unknown>[]> {
  const row = await queryOne<{ cmd_claim_queue_outbox: unknown }>(
    client,
    `SELECT core.cmd_claim_queue_outbox($1)`,
    [limit],
  );
  const value = row?.cmd_claim_queue_outbox;
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

export async function finishQueueOutbox(
  client: SqlClient,
  outboxId: string,
  generation?: number,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_finish_queue_outbox: Record<string, unknown> }>(
    client,
    generation === undefined
      ? `SELECT core.cmd_finish_queue_outbox($1::uuid)`
      : `SELECT core.cmd_finish_queue_outbox($1::uuid, $2)`,
    generation === undefined ? [outboxId] : [outboxId, generation],
  );
  return row?.cmd_finish_queue_outbox ?? {};
}
