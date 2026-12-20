import type { Pool } from 'pg';

// Only called for the explicit local test mapping. Never rebind or revive an existing identity.
export async function bootstrapLocalTestAdmin(pool: Pool): Promise<void> {
  await pool.query(`
    WITH created AS (
      INSERT INTO core.principals (principal_id, kind, display_name)
      SELECT '11111111-1111-4111-8111-111111111111', 'platform_admin', 'Local test administrator'
      WHERE NOT EXISTS (SELECT 1 FROM core.principals)
      ON CONFLICT (principal_id) DO NOTHING
      RETURNING principal_id
    )
    INSERT INTO core.principal_identities (principal_id, issuer, subject, key_id, key_algorithm)
    SELECT principal_id, 'agentdb.local', 'platform-admin', 'local-test-admin', 'ML-DSA-65'
    FROM created`);
}
