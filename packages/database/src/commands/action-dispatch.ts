import { queryOne, type SqlClient } from '../sql.js';

async function recordActionDisposition(
  client: SqlClient,
  actionId: string,
  disposition: string,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_record_action_disposition: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_record_action_disposition($1::uuid, $2)`,
    [actionId, disposition],
  );
  return row?.cmd_record_action_disposition ?? {};
}

export async function claimActionDispatch(
  client: SqlClient,
  limit = 10,
): Promise<Record<string, unknown>[]> {
  const row = await queryOne<{ cmd_claim_action_dispatch: unknown }>(
    client,
    `SELECT core.cmd_claim_action_dispatch($1)`,
    [limit],
  );
  const value = row?.cmd_claim_action_dispatch;
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

export async function recordActionResult(
  client: SqlClient,
  input: {
    actionId: string;
    attemptId: string;
    generation: number;
    lifecycle: string;
    outcome?: string;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_record_action_result: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_record_action_result($1::uuid, $2::uuid, $3, $4, $5)`,
    [input.actionId, input.attemptId, input.generation, input.lifecycle, input.outcome ?? null],
  );
  return row?.cmd_record_action_result ?? {};
}

export async function claimActionReconcile(
  client: SqlClient,
  limit = 10,
): Promise<Record<string, unknown>[]> {
  const row = await queryOne<{ cmd_claim_action_reconcile: unknown }>(
    client,
    `SELECT core.cmd_claim_action_reconcile($1)`,
    [limit],
  );
  const value = row?.cmd_claim_action_reconcile;
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

export async function recordActionReconciliation(
  client: SqlClient,
  input: {
    actionId: string;
    attemptId: string;
    generation: number;
    outcome: string;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_record_action_reconciliation: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_record_action_reconciliation($1::uuid, $2::uuid, $3, $4)`,
    [input.actionId, input.attemptId, input.generation, input.outcome],
  );
  await recordActionDisposition(client, input.actionId, input.outcome);
  return row?.cmd_record_action_reconciliation ?? {};
}
