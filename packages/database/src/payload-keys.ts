import { createPublicKey, type KeyObject } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { withTenantGucTransaction } from './signals.js';

/**
 * Issuer of the identity rows that hold payload-signing keys. It is a URN, never an OIDC
 * issuer URL, so no bearer token can name it. resolvePayloadKeys reads only these rows.
 */
export const PAYLOAD_KEY_ISSUER = 'urn:agentdb:payload-key';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keyIdPattern = /^[A-Za-z0-9._-]{1,64}$/;

function mlDsa65(spki: Buffer): KeyObject {
  let key: KeyObject;
  try {
    key = createPublicKey({ key: spki, format: 'der', type: 'spki' });
  } catch {
    throw new Error('Invalid payload key');
  }
  // Only a canonical ML-DSA-65 SPKI: no ML-DSA-87, no classical key, no trailing bytes.
  if (
    String(key.asymmetricKeyType) !== 'ml-dsa-65' ||
    !key.export({ type: 'spki', format: 'der' }).equals(spki)
  )
    throw new Error('Invalid payload key');
  return key;
}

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
  if (!uuid.test(input.principalId) || !keyIdPattern.test(input.keyId))
    throw new Error('Invalid payload key registration');
  mlDsa65(input.publicKeySpki);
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

// Call inside the authenticated tenant transaction. The ephemeral hybrid
// key travels in the signed offer, never in the identity registry.
export async function resolvePayloadKeys(
  db: Pick<PoolClient, 'query'>,
  route: { tenantId: string; clientId: string; agentId: string },
) {
  const result = await db.query<{ role: 'client' | 'agent'; public_key_spki: Buffer }>(
    `
 SELECT DISTINCT CASE WHEN p.principal_id=$2 THEN 'client' ELSE 'agent' END AS role, k.public_key_spki
 FROM core.principal_identities k
 JOIN core.principals p ON p.principal_id=k.principal_id
 JOIN core.tenants t ON t.tenant_id=$1 AND t.lifecycle='active'
 WHERE k.revoked_at IS NULL AND p.status='active' AND k.issuer=$4
 AND k.key_algorithm='ML-DSA-65' AND k.public_key_spki IS NOT NULL
 AND ((p.principal_id=$2 AND EXISTS (
 SELECT 1 FROM core.memberships m WHERE m.tenant_id=t.tenant_id AND m.principal_id=p.principal_id
 AND m.workspace_id IS NULL AND m.revoked_at IS NULL AND m.valid_from<=now()
 AND (m.valid_until IS NULL OR m.valid_until>now())))
 OR (p.principal_id=$3 AND p.kind='agent' AND EXISTS (
 SELECT 1 FROM core.agent_installations i WHERE i.tenant_id=t.tenant_id AND i.principal_id=p.principal_id AND i.lifecycle='active')))
 `,
    [route.tenantId, route.clientId, route.agentId, PAYLOAD_KEY_ISSUER],
  );
  function resolve(role: 'client' | 'agent') {
    const rows = result.rows.filter((row) => row.role === role);
    const row = rows[0];
    if (rows.length !== 1 || !row) throw new Error('Missing or ambiguous payload identity');
    return mlDsa65(Buffer.from(row.public_key_spki));
  }
  return { client: resolve('client'), agent: resolve('agent') };
}

/**
 * The relay's key lookup: resolves a route's payload keys in a tenant-scoped transaction of
 * the runtime role, so row-level security limits it to the route's tenant.
 */
export function createPayloadKeyResolver(pool: Pool) {
  return (route: { tenantId: string; clientId: string; agentId: string }) => {
    if (![route.tenantId, route.clientId, route.agentId].every((id) => uuid.test(id)))
      return Promise.reject(new Error('Missing or ambiguous payload identity'));
    return withTenantGucTransaction(
      pool,
      { scope: 'tenant', tenantId: route.tenantId, principalId: route.clientId },
      (client) => resolvePayloadKeys(client, route),
    );
  };
}
