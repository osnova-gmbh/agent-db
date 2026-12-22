import { CommandError, queryOne, type SqlClient } from '../sql.js';
import { canonicalJson } from './business-rules.js';

export const moduleKey = 'cogit.universal-policy';
export type Data = Record<string, unknown>;

// Called in the authenticated request transaction, after checking authority,
// including on replay. A failed operation rolls back its reservation.
export async function receipt(
  client: SqlClient,
  tenant: string,
  operation: string,
  key: string,
  hash: Buffer,
  status: number,
  write: () => Promise<Data>,
) {
  const args = [tenant, operation, key, hash];
  const row = await queryOne<{ response: Data | null; status: string }>(
    client,
    `
 INSERT INTO core.idempotency_records AS r
 (tenant_id,principal_id,operation,idempotency_key,request_sha256,expires_at)
 VALUES($1,core.current_principal_id(),$2,$3,$4,clock_timestamp()+interval '24 hours')
 ON CONFLICT(tenant_id,principal_id,operation,idempotency_key)
 DO UPDATE SET updated_at=clock_timestamp() WHERE r.request_sha256=excluded.request_sha256
 RETURNING response,status`,
    args,
  );
  if (!row) throw new CommandError('idempotency_conflict');
  if (row.status === 'completed' && row.response) return row.response;
  const result = await write();
  await client.query(
    `UPDATE core.idempotency_records SET status='completed',response=$5,http_status=$6
 WHERE tenant_id=$1 AND principal_id=core.current_principal_id() AND operation=$2 AND idempotency_key=$3 AND request_sha256=$4`,
    [...args, result, status],
  );
  return result;
}

export async function grantPolicyCapability(client: SqlClient, input: Data, hash: Buffer) {
  await client.query("SELECT core.require_scope('platform'),core.require_active_tenant($1)", [
    input['tenantId'],
  ]);
  const tenant = String(input['tenantId']);
  const capability = input['capability'];
  const principal = input['principalId'];
  if (
    !principal ||
    input['installationId'] ||
    canonicalJson(input['scope']) !== canonicalJson({ moduleKey })
  )
    throw new CommandError('validation_failed');
  if (capability !== 'action.execute' && capability !== 'universal.policy.target')
    throw new CommandError('permission_denied');
  const actor = await queryOne(
    client,
    `SELECT 1 FROM core.principals p WHERE p.principal_id=$2 AND p.status='active'
 AND CASE WHEN $3='action.execute' THEN EXISTS (SELECT FROM core.agent_installations i WHERE i.tenant_id=$1 AND i.principal_id=p.principal_id AND i.lifecycle='active')
 ELSE EXISTS(SELECT FROM core.memberships m WHERE m.tenant_id=$1 AND m.principal_id=p.principal_id AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())) END`,
    [tenant, principal, capability],
  );
  if (!actor) throw new CommandError('permission_denied');
  return receipt(
    client,
    tenant,
    'admin.capability-grants.create',
    String(input['idempotencyKey']),
    hash,
    201,
    async () => {
      const row = await queryOne(
        client,
        `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
 VALUES($1,$2,$3,$4) RETURNING tenant_id AS "tenantId",grant_id AS "grantId",principal_id AS "principalId",capability,scope,
 version::int,created_at AS "createdAt",updated_at AS "updatedAt", revoked_at AS "revokedAt"`,
        [tenant, principal, capability, input['scope']],
      );
      if (!row) throw new CommandError('internal_error');
      return row;
    },
  );
}

// The worker path runs as a runtime role that reads the authority tables and locks none of
// them. core.cmd_prepare_worker_action checks the live worker credential, attempt, generation
// and queue item, the module authority and the input artifact, and owns the receipt.
export async function prepareProtectedAction(
  client: SqlClient,
  p: Data,
  key: string,
  hash: Buffer,
) {
  const row = await queryOne<{ result: Data | null }>(
    client,
    'SELECT core.cmd_prepare_worker_action($1::jsonb, $2, $3) AS result',
    [JSON.stringify(p), key, hash],
  );
  if (!row?.result) throw new CommandError('internal_error');
  return row.result;
}

export async function readProtectedAction(client: SqlClient, id: string) {
  const row = await queryOne(
    client,
    `SELECT a.action_id AS "actionId",a.version::int,'awaiting_approval' AS lifecycle,
 a.intent->>'inputSha256' AS "inputSha256", true AS "requiresApproval"
 FROM core.actions a JOIN core.idempotency_records r ON r.tenant_id=a.tenant_id AND r.resource_id=a.run_id
 WHERE core.current_scope()='tenant' AND a.tenant_id=core.current_tenant_id() AND a.action_id=$1
 AND a.lifecycle='review_required' AND a.action_type='provider.approve'
 AND r.operation='queries.accept' AND r.resource_kind='run' AND r.principal_id=core.current_principal_id()`,
    [id],
  );
  if (!row) throw new CommandError('not_found');
  return row;
}
