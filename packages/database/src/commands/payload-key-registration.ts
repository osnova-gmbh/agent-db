import type { PoolClient } from 'pg';
import { PAYLOAD_KEY_ISSUER, PAYLOAD_PRINCIPAL_ID, mlDsa65PayloadKey } from '../payload-keys.js';

const keyIdPattern = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * Registers a principal's ML-DSA-65 payload-signing key and revokes its earlier payload keys,
 * so a route always resolves to exactly one key per principal.
 *
 * It runs in its own transaction and first takes a transaction-level advisory lock on the
 * principal. Without it two registrations at the same time each revoke only the keys their
 * statement snapshot sees and both insert, leaving two active keys (which the relay's lookup
 * then refuses as ambiguous). The partial unique index
 * principal_identities_one_active_payload_key also enforces one active key per principal in the
 * database, for writers that bypass this function. Writes core.principal_identities: call it
 * with a provisioning pool (the runtime roles may only read that table).
 */
export async function registerPayloadKey(
  pool: { connect(): Promise<PoolClient> },
  input: { principalId: string; keyId: string; publicKeySpki: Buffer },
): Promise<{ identityId: string }> {
  if (!PAYLOAD_PRINCIPAL_ID.test(input.principalId) || !keyIdPattern.test(input.keyId))
    throw new Error('Invalid payload key registration');
  mlDsa65PayloadKey(input.publicKeySpki);
  const db = await pool.connect();
  let broken: Error | undefined;
  try {
    await db.query('BEGIN');
    await db.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [
      `${PAYLOAD_KEY_ISSUER}:${input.principalId.toLowerCase()}`,
    ]);
    const identityId = await insertPayloadKey(db, input);
    await db.query('COMMIT');
    return { identityId };
  } catch (error) {
    // A connection that cannot roll back is discarded rather than returned to the pool.
    await db.query('ROLLBACK').catch((rollback: unknown) => {
      broken = rollback instanceof Error ? rollback : new Error('ROLLBACK failed');
    });
    throw error;
  } finally {
    db.release(broken);
  }
}

async function insertPayloadKey(
  db: Pick<PoolClient, 'query'>,
  input: { principalId: string; keyId: string; publicKeySpki: Buffer },
): Promise<string> {
  const result = await db.query<{ identity_id: string }>(
    // PostgreSQL runs a data-modifying WITH exactly once, referenced or not.
    `WITH retired AS (
       UPDATE core.principal_identities SET revoked_at = clock_timestamp()
        WHERE principal_id = $1::uuid AND issuer = $2 AND revoked_at IS NULL
        RETURNING identity_id)
     INSERT INTO core.principal_identities
       (principal_id, issuer, subject, key_id, key_algorithm, public_key_spki)
     SELECT $1::uuid, $2, $3, $4, 'ML-DSA-65', $5
       FROM core.principals p
      WHERE p.principal_id = $1::uuid AND p.status = 'active'
        -- Reading retired makes the revoke finish before the insert: an unreferenced WITH
        -- runs last, and the one-active-key index would refuse the new row.
        AND (SELECT count(*) FROM retired) >= 0
     RETURNING identity_id`,
    [
      input.principalId,
      PAYLOAD_KEY_ISSUER,
      `${input.principalId.toLowerCase()}:${input.keyId}`,
      `payload:${input.principalId.toLowerCase()}:${input.keyId}`,
      input.publicKeySpki,
    ],
  );
  const row = result.rows[0];
  if (!row) throw new Error('Active principal required');
  return row.identity_id;
}
