import { queryOne, type SqlClient } from '../sql.js';

export async function claimDueTimers(
  client: SqlClient,
  limit = 20,
): Promise<Record<string, unknown>[]> {
  const row = await queryOne<{ cmd_claim_due_timers: unknown }>(
    client,
    `SELECT core.cmd_claim_due_timers($1)`,
    [limit],
  );
  const value = row?.cmd_claim_due_timers;
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

export async function expireStaleWorkAttempts(
  client: SqlClient,
  limit = 20,
): Promise<Record<string, unknown>[]> {
  const row = await queryOne<{ cmd_expire_stale_work_attempts: unknown }>(
    client,
    `SELECT core.cmd_expire_stale_work_attempts($1)`,
    [limit],
  );
  const value = row?.cmd_expire_stale_work_attempts;
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

export async function readRecoveryMode(client: SqlClient): Promise<string> {
  const row = await queryOne<{ cmd_read_recovery_mode: string }>(
    client,
    `SELECT core.cmd_read_recovery_mode()`,
  );
  if (!row?.cmd_read_recovery_mode) {
    throw new Error('recovery state missing');
  }
  return row.cmd_read_recovery_mode;
}
