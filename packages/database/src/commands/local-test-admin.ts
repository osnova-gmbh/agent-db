import type { Pool } from 'pg';

// Only called for the explicit local test mapping. Never rebind or revive an existing identity.
// The runtime roles cannot write principals directly; the owner function creates the local
// administrator only on an installation without principals.
export async function bootstrapLocalTestAdmin(pool: Pool): Promise<void> {
  await pool.query('SELECT core.bootstrap_local_test_admin()');
}
