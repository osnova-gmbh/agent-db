import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';
import { getAuthorizedTimeline, type TimelineQuery } from './event-timelines.js';

export interface CaseGraphQuery extends TimelineQuery {
  edgeLimit?: number;
  edgeAfter?: string;
}

export async function createCase(
  client: SqlClient,
  input: { title: string; idempotencyKey: string; requestHash: Buffer },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_case: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_case($1::uuid, $2, $3, $4)`,
    [randomUUID(), input.title, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_create_case ?? {};
}

export async function getCase(client: SqlClient, caseId: string): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_get_case: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_get_case($1::uuid)`,
    [caseId],
  );
  return row?.cmd_get_case ?? {};
}

export async function getCaseTimeline(
  client: SqlClient,
  caseId: string,
  query?: TimelineQuery,
): Promise<Record<string, unknown>> {
  return getAuthorizedTimeline(client, 'case', caseId, query);
}

export async function getCaseGraph(
  client: SqlClient,
  caseId: string,
  query?: CaseGraphQuery,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_get_case_graph: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_get_case_graph($1::uuid, $2, $3, $4, $5, $6)`,
    [
      caseId,
      query?.limit ?? null,
      query?.after ?? null,
      query?.edgeLimit ?? null,
      query?.edgeAfter ?? null,
      query?.purpose ?? null,
    ],
  );
  return row?.cmd_get_case_graph ?? {};
}

export async function transitionCase(
  client: SqlClient,
  input: {
    caseId: string;
    expectedVersion: number;
    lifecycle: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_transition_case: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_transition_case($1::uuid, $2, $3, $4, $5)`,
    [input.caseId, input.expectedVersion, input.lifecycle, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_transition_case ?? {};
}

export async function completeCase(
  client: SqlClient,
  input: {
    caseId: string;
    expectedVersion: number;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_complete_case: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_complete_case($1::uuid, $2, $3, $4)`,
    [input.caseId, input.expectedVersion, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_complete_case ?? {};
}

export async function cancelCase(
  client: SqlClient,
  input: {
    caseId: string;
    expectedVersion: number;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_cancel_case: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_cancel_case($1::uuid, $2, $3, $4)`,
    [input.caseId, input.expectedVersion, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_cancel_case ?? {};
}

export async function reopenCase(
  client: SqlClient,
  input: {
    caseId: string;
    expectedVersion: number;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_reopen_case: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_reopen_case($1::uuid, $2, $3, $4)`,
    [input.caseId, input.expectedVersion, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_reopen_case ?? {};
}

export async function mutateParticipant(
  client: SqlClient,
  input: {
    caseId: string;
    principalId: string;
    role?: string;
    remove?: boolean;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_mutate_participant: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_mutate_participant($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7)`,
    [
      randomUUID(),
      input.caseId,
      input.principalId,
      input.role ?? null,
      input.remove === true,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_mutate_participant ?? {};
}
