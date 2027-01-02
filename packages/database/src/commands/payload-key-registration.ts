import type { PoolClient } from 'pg';
import { PAYLOAD_KEY_ISSUER, PAYLOAD_PRINCIPAL_ID, mlDsa65PayloadKey } from '../payload-keys.js';

const keyIdPattern = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * Registers a principal's ML-DSA-65 payload-signing key and revokes its earlier payload keys
 * in the same statement, so a route always resolves to exactly one key per principal.
 * Writes core.principal_identities: call it with a provisioning connection (the runtime roles
 * may only read that table).
 */
export async function registerPayloadKey(
  db: Pick<PoolClient, 'query'>,
  input: { principalId: string; keyId: string; publicKeySpki: Buffer },
): Promise<{ identityId: string }> {
  if (!PAYLOAD_PRINCIPAL_ID.test(input.principalId) || !keyIdPattern.test(input.keyId))
    throw new Error('Invalid payload key registration');
  mlDsa65PayloadKey(input.publicKeySpki);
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
  return { identityId: row.identity_id };
}
