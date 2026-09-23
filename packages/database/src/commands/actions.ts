import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

export async function prepareAction(
  client: SqlClient,
  input: {
    provider: string;
    credentialAccount: string;
    operation: string;
    actionKey: string;
    inputSha256: string;
    inputArtifactId?: string;
    inputAttachments?: unknown[];
    caseId?: string;
    executionId?: string;
    compensatesActionId?: string;
    generation?: number;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_prepare_action: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_prepare_action($1::uuid, $2, $3, $4, $5, $6, $7::uuid, $8::uuid, $9::uuid, $10, $11, $12, $13::uuid, $14::jsonb)`,
    [
      randomUUID(),
      input.provider,
      input.credentialAccount,
      input.operation,
      input.actionKey,
      input.inputSha256,
      input.caseId ?? null,
      input.executionId ?? null,
      input.compensatesActionId ?? null,
      input.generation ?? null,
      input.idempotencyKey,
      input.requestHash,
      input.inputArtifactId ?? null,
      JSON.stringify(input.inputAttachments ?? []),
    ],
  );
  return row?.cmd_prepare_action ?? {};
}

export async function getAction(
  client: SqlClient,
  actionId: string,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_get_action: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_get_action($1::uuid)`,
    [actionId],
  );
  return row?.cmd_get_action ?? {};
}

export async function transitionAction(
  client: SqlClient,
  input: {
    actionId: string;
    expectedVersion: number;
    lifecycle: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_transition_action: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_transition_action($1::uuid, $2, $3, $4, $5)`,
    [
      input.actionId,
      input.expectedVersion,
      input.lifecycle,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_transition_action ?? {};
}

export async function compensateAction(
  client: SqlClient,
  input: {
    actionId: string;
    expectedVersion: number;
    inputSha256: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_compensate_action: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_compensate_action($1::uuid, $2::uuid, $3, $4, $5, $6)`,
    [
      input.actionId,
      randomUUID(),
      input.expectedVersion,
      input.inputSha256,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_compensate_action ?? {};
}

export async function providerCallback(
  client: SqlClient,
  input: {
    provider: string;
    credentialAccount: string;
    operation: string;
    actionKey: string;
    deliveryId: string;
    result: string;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_provider_callback: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_provider_callback($1, $2, $3, $4, $5, $6)`,
    [
      input.provider,
      input.credentialAccount,
      input.operation,
      input.actionKey,
      input.deliveryId,
      input.result,
    ],
  );
  return row?.cmd_provider_callback ?? {};
}

export async function recoveryUnfreeze(
  client: SqlClient,
  input: { idempotencyKey: string; requestHash: Buffer },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_recovery_unfreeze: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_recovery_unfreeze($1, $2)`,
    [input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_recovery_unfreeze ?? {};
}
