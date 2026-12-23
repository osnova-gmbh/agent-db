import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

export async function createWait(
  client: SqlClient,
  input: {
    caseId: string;
    kind: string;
    dueAt?: string;
    mandatory?: boolean;
    taskId?: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_wait: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_wait($1::uuid, $2::uuid, $3::uuid, $4, $5::timestamptz, $6, $7, $8)`,
    [
      randomUUID(),
      input.caseId,
      input.taskId ?? null,
      input.kind,
      input.dueAt ?? null,
      input.mandatory ?? true,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_create_wait ?? {};
}

/**
 * A wait a worker opens inside its verified attempt (core.cmd_create_attempt_wait): the tenant is
 * the attempt's, the live attempt must hold its queue item at the current generation, the case
 * and task are that item's, and the wait row carries the run, work item and attempt. Only human
 * and time waits. Idempotency is keyed per worker principal.
 */
export async function createAttemptWait(
  client: SqlClient,
  input: Parameters<typeof createWait>[1] & { attemptId: string },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ wait: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_attempt_wait($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6::timestamptz,
       $7, $8, $9) AS wait`,
    [
      input.attemptId,
      randomUUID(),
      input.caseId,
      input.taskId ?? null,
      input.kind,
      input.dueAt ?? null,
      input.mandatory ?? true,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.wait ?? {};
}

export async function finishWait(
  client: SqlClient,
  input: {
    waitId: string;
    lifecycle: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_finish_wait: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_finish_wait($1::uuid, $2, $3, $4)`,
    [input.waitId, input.lifecycle, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_finish_wait ?? {};
}

export async function requestAttention(
  client: SqlClient,
  input: { caseId: string; reason: string; idempotencyKey: string; requestHash: Buffer },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_request_attention: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_request_attention($1::uuid, $2::uuid, $3, $4, $5)`,
    [randomUUID(), input.caseId, input.reason, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_request_attention ?? {};
}

export async function resolveAttention(
  client: SqlClient,
  input: { attentionId: string; idempotencyKey: string; requestHash: Buffer },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_resolve_attention: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_resolve_attention($1::uuid, $2, $3)`,
    [input.attentionId, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_resolve_attention ?? {};
}

export async function createCheckpoint(
  client: SqlClient,
  input: { executionId: string; generation: number; payload: Record<string, unknown> },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_checkpoint: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_checkpoint($1::uuid, $2::uuid, $3, $4::jsonb)`,
    [randomUUID(), input.executionId, input.generation, JSON.stringify(input.payload)],
  );
  return row?.cmd_create_checkpoint ?? {};
}
