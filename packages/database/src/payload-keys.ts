import { createPublicKey } from 'node:crypto';
import type { PoolClient } from 'pg';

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
 WHERE k.revoked_at IS NULL AND p.status='active'
 AND k.key_algorithm='ML-DSA-65' AND k.public_key_spki IS NOT NULL
 AND ((p.principal_id=$2 AND EXISTS (
 SELECT 1 FROM core.memberships m WHERE m.tenant_id=t.tenant_id AND m.principal_id=p.principal_id
 AND m.workspace_id IS NULL AND m.revoked_at IS NULL AND m.valid_from<=now()
 AND (m.valid_until IS NULL OR m.valid_until>now())))
 OR (p.principal_id=$3 AND p.kind='agent' AND EXISTS (
 SELECT 1 FROM core.agent_installations i WHERE i.tenant_id=t.tenant_id AND i.principal_id=p.principal_id AND i.lifecycle='active')))
 `,
    [route.tenantId, route.clientId, route.agentId],
  );
  function resolve(role: 'client' | 'agent') {
    const rows = result.rows.filter((row) => row.role === role);
    const row = rows[0];
    if (rows.length !== 1 || !row) throw new Error('Missing or ambiguous payload identity');
    const key = createPublicKey({ key: row.public_key_spki, format: 'der', type: 'spki' });
    if (String(key.asymmetricKeyType) !== 'ml-dsa-65') throw new Error('Invalid payload key');
    return key;
  }
  return { client: resolve('client'), agent: resolve('agent') };
}
