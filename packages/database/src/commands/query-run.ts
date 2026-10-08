import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';
import { getAuthorizedTimeline, type TimelineQuery } from './event-timelines.js';

export async function acceptQuery(
  client: SqlClient,
  input: {
    installationId?: string;
    caseId?: string;
    taskId?: string;
    inputSha256?: string;
    inputText?: string;
    inputAttachments?: unknown[];
    modelSpend?: { currency: string; maxCost: string };
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_accept_query: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_accept_query($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7::uuid, $8, $9, $10::uuid, $11::uuid, $12::jsonb, $13::jsonb)`,
    [
      randomUUID(),
      randomUUID(),
      randomUUID(),
      randomUUID(),
      input.inputSha256 ?? null,
      input.inputText ?? null,
      input.installationId ?? null,
      input.idempotencyKey,
      input.requestHash,
      input.caseId ?? null,
      input.taskId ?? null,
      JSON.stringify(input.inputAttachments ?? []),
      input.modelSpend ? JSON.stringify(input.modelSpend) : null,
    ],
  );
  return row?.cmd_accept_query ?? {};
}

export async function getRun(client: SqlClient, runId: string): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_get_run: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_get_run($1::uuid)`,
    [runId],
  );
  return row?.cmd_get_run ?? {};
}

export async function getRunEvents(
  client: SqlClient,
  runId: string,
  query?: TimelineQuery,
): Promise<Record<string, unknown>> {
  return getAuthorizedTimeline(client, 'run', runId, query);
}

export async function getRunResult(
  client: SqlClient,
  runId: string,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_get_run_result: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_get_run_result($1::uuid)`,
    [runId],
  );
  return row?.cmd_get_run_result ?? {};
}

export async function cancelRun(
  client: SqlClient,
  input: {
    runId: string;
    expectedVersion: number;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_cancel_run: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_cancel_run($1::uuid, $2, $3, $4)`,
    [input.runId, input.expectedVersion, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_cancel_run ?? {};
}

export async function grantRunAccess(
  client: SqlClient,
  input: {
    runId: string;
    principalId: string;
    permissions: string[];
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_grant_run_access: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_grant_run_access($1::uuid, $2::uuid, $3::uuid, $4::text[], $5, $6)`,
    [
      randomUUID(),
      input.runId,
      input.principalId,
      input.permissions,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_grant_run_access ?? {};
}

export async function revokeRunGrant(
  client: SqlClient,
  input: {
    runId: string;
    grantId: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_revoke_run_grant: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_revoke_run_grant($1::uuid, $2::uuid, $3, $4)`,
    [input.runId, input.grantId, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_revoke_run_grant ?? {};
}
