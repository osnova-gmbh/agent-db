import { CommandError, queryOne, type SqlClient } from '../sql.js';

const NAMES = [
  'publisher',
  'definition',
  'version',
  'installation',
  'pool',
  'worker',
  'deployment',
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** One database snapshot, scoped by platform authority, never retry receipts. */
export async function readRegistration(
  client: SqlClient,
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const tenantId = input['tenantId'];
  const principalId = input['principalId'];
  const resources = input['resources'];
  if (
    typeof tenantId !== 'string' ||
    !UUID.test(tenantId) ||
    typeof principalId !== 'string' ||
    !UUID.test(principalId) ||
    !resources ||
    typeof resources !== 'object' ||
    Array.isArray(resources)
  )
    throw new CommandError('validation_failed');
  for (const [name, id] of Object.entries(resources)) {
    if (!NAMES.includes(name) || typeof id !== 'string' || !UUID.test(id))
      throw new CommandError('validation_failed');
  }
  await client.query("SELECT core.require_scope('platform')");
  const row = await queryOne(
    client,
    `WITH authority AS (SELECT t.tenant_id AS "tenantId", p.principal_id AS "principalId",
       t.lifecycle AS "tenantLifecycle", p.kind AS "principalKind",
       p.status AS "principalStatus", m.membership_id AS "membershipId"
     FROM core.tenants t JOIN core.memberships m USING (tenant_id)
     JOIN core.principals p ON p.principal_id=m.principal_id
     WHERE t.tenant_id=$1::uuid AND p.principal_id=$2::uuid
       AND t.lifecycle='active' AND p.status='active' AND p.kind='agent'
       AND m.revoked_at IS NULL AND m.valid_from<=statement_timestamp()
       AND (m.valid_until IS NULL OR m.valid_until>statement_timestamp())
       AND m.workspace_id IS NULL AND m.role_name IN ('member','tenant_admin')
     ORDER BY m.membership_id LIMIT 1)
 SELECT to_jsonb(authority) AS authority, jsonb_strip_nulls(jsonb_build_object(
'publisher', (SELECT jsonb_build_object('publisherId', publisher_id, 'slug', slug, 'displayName', display_name, 'status', status, 'version', version) FROM core.publishers WHERE publisher_id=($3::jsonb->>'publisher')::uuid),
'definition', (SELECT jsonb_build_object('definitionId', definition_id, 'publisherId', publisher_id, 'stableKey', stable_key, 'displayName', display_name, 'status', status, 'version', version) FROM core.agent_definitions WHERE definition_id=($3::jsonb->>'definition')::uuid),
'version', (SELECT jsonb_build_object('versionId', version_id, 'definitionId', definition_id, 'versionLabel', version_label, 'executableSha256', encode(executable_sha256,'hex'), 'manifestSha256', encode(manifest_sha256,'hex'), 'status', status) FROM core.agent_versions WHERE version_id=($3::jsonb->>'version')::uuid),
'installation', (SELECT jsonb_build_object('installationId', installation_id, 'tenantId', tenant_id, 'agentPrincipalId', agent_principal_id, 'definitionId', definition_id, 'versionId', version_id, 'status', status, 'version', version) FROM core.agent_installations WHERE installation_id=($3::jsonb->>'installation')::uuid AND tenant_id=$1::uuid AND agent_principal_id=$2::uuid),
'pool', (SELECT jsonb_build_object('poolId', pool_id, 'definitionId', definition_id, 'versionId', version_id, 'name', name, 'status', status, 'version', version) FROM core.deployment_pools WHERE pool_id=($3::jsonb->>'pool')::uuid),
'worker', (SELECT jsonb_build_object('workerId', worker_id, 'poolId', pool_id, 'principalId', principal_id, 'status', status) FROM core.pool_workers WHERE worker_id=($3::jsonb->>'worker')::uuid AND principal_id=$2::uuid),
'deployment', (SELECT jsonb_build_object('deploymentId', deployment_id, 'tenantId', tenant_id, 'installationId', installation_id, 'poolId', pool_id, 'status', status, 'version', version) FROM core.agent_deployments WHERE deployment_id=($3::jsonb->>'deployment')::uuid AND tenant_id=$1::uuid AND EXISTS (SELECT 1 FROM core.agent_installations i WHERE i.tenant_id=$1::uuid AND i.installation_id=core.agent_deployments.installation_id AND i.agent_principal_id=$2::uuid))
)) AS resources FROM authority`,
    [tenantId, principalId, JSON.stringify(resources)],
  );
  if (!row) throw new CommandError('permission_denied', 'active agent membership required');
  return row;
}
