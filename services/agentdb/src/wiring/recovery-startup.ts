import type { Pool } from 'pg';
import { enterRecoveryFreeze } from '@agentdb/database';
import type { RecoveryMode } from '@agentdb/deployment';

export async function applyStartupRecoveryMode(
  pool: Pool,
  recoveryMode: RecoveryMode,
): Promise<void> {
  if (recoveryMode !== 'freeze') return;
  // Pool.query owns this single statement and discards clients on driver errors.
  await enterRecoveryFreeze(pool);
}

export async function readDispatchFrozenFromDb(pool: Pool): Promise<boolean> {
  const row = await pool.query<{ mode: string }>(
    "SELECT mode FROM core.recovery_state WHERE state_key = 'singleton'",
  );
  const mode = row.rows[0]?.mode;
  if (!mode) {
    throw new Error('recovery state unreadable');
  }
  return mode === 'freeze';
}
