import type { Pool } from 'pg';
import { enterRecoveryFreeze } from '@agentdb/database';
import type { RecoveryMode } from '@agentdb/deployment';

export async function applyStartupRecoveryMode(
  pool: Pool,
  recoveryMode: RecoveryMode,
): Promise<void> {
  if (recoveryMode !== 'freeze') return;
  const client = await pool.connect();
  try {
    await enterRecoveryFreeze(client);
  } finally {
    client.release();
  }
}

export async function readDispatchFrozenFromDb(pool: Pool): Promise<boolean> {
  const client = await pool.connect();
  try {
    const row = await client.query<{ mode: string }>(
      "SELECT mode FROM core.recovery_state WHERE state_key = 'singleton'",
    );
    const mode = row.rows[0]?.mode;
    if (!mode) {
      throw new Error('recovery state unreadable');
    }
    return mode === 'freeze';
  } finally {
    client.release();
  }
}
