import { createHash } from 'node:crypto';
import { CommandError, queryOne, type SqlClient } from '../sql.js';
import { canonicalJson } from './business-rules.js';

export const moduleKey = 'cogit.universal-policy';
export type Data = Record<string, unknown>;
export const digest = (value: unknown) =>
  createHash('sha256').update(canonicalJson(value)).digest('hex');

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

export async function prepareProtectedAction(
  client: SqlClient,
  p: Data,
  key: string,
  hash: Buffer,
) {
  if (p['caseId'] || (Array.isArray(p['inputAttachments']) && p['inputAttachments'].length))
    throw new CommandError('validation_failed');
  const e = await queryOne<{
    tenant_id: string;
    run_id: string;
    work_item_id: string;
    principal_id: string;
  }>(
    client,
    `
 SELECT e.tenant_id,e.run_id,e.work_item_id,i.principal_id FROM core.executions e
 JOIN core.work_attempts a USING(tenant_id,attempt_id,run_id,work_item_id,generation)
 JOIN core.pool_workers w USING(tenant_id,worker_id)
 JOIN core.runs r USING(tenant_id,run_id)
 JOIN core.agent_installations i USING(tenant_id,installation_id)
 WHERE core.current_scope()='worker' AND e.tenant_id=core.current_tenant_id()
 AND a.attempt_id=nullif(current_setting('agentdb.attempt_id',true),'')::uuid
 AND w.worker_id=coalesce(nullif(current_setting('agentdb.worker_id',true),'')::uuid,w.worker_id)
 AND w.principal_id=core.current_principal_id() AND w.status='active' AND w.revoked_at IS NULL
 AND e.execution_id=$1 AND e.generation=$2 AND e.status='running' AND a.lifecycle='active'
 AND a.lease_expires_at>clock_timestamp() AND i.lifecycle IN ('active','draining','retained')
 FOR UPDATE OF a FOR KEY SHARE OF e,w,i`,
    [p['executionId'], p['generation']],
  );
  if (!e) throw new CommandError('stale_attempt');
  // The operator's action capability and the installation's approved module
  // binding are independent. Neither one conveys permission to dispatch.
  const allowed = await queryOne(
    client,
    `SELECT 1 FROM core.capability_grants g
 JOIN core.agent_installations i USING(tenant_id,principal_id)
 JOIN core.runs r USING(tenant_id,installation_id)
 JOIN core.agent_installation_modules b USING(tenant_id,installation_id)
 JOIN core.tenant_module_installations m USING(tenant_id,module_key)
 JOIN core.modules catalog USING(module_key)
 JOIN core.module_versions v ON v.module_key=m.module_key AND v.version=m.module_version AND v.artifact_sha256=m.artifact_sha256
 WHERE catalog.publication_authority='approved_first_party' AND v.manifest#>>'{platform,contract,major}'='2'
 AND g.tenant_id=$1 AND r.run_id=$2 AND g.principal_id=$3 AND g.capability='action.execute'
 AND g.revoked_at IS NULL AND m.module_key=$4 AND m.status='active'
 AND g.scope=jsonb_build_object('moduleKey',$4::text)
 AND b.approved_exports @> '[{"kind":"command","key":"action.evaluate","contractId":"universal-policy.v1"}]'
 FOR KEY SHARE OF g,m`,
    [e.tenant_id, e.run_id, e.principal_id, moduleKey],
  );
  if (!allowed) throw new CommandError('permission_denied');
  const artifact = await queryOne(
    client,
    `SELECT 1 FROM core.artifacts WHERE tenant_id=$1 AND run_id=$2
 AND artifact_id=$3 AND content_sha256=decode($4,'hex') AND status='finalized' AND byte_size<=1000000 FOR KEY SHARE`,
    [e.tenant_id, e.run_id, p['inputArtifactId'], p['inputSha256']],
  );
  if (!artifact) throw new CommandError('permission_denied');
  const intent = {
    provider: p['provider'],
    credentialAccount: p['credentialAccount'],
    operation: p['operation'],
    idempotencyKey: p['actionKey'],
    inputSha256: p['inputSha256'],
    inputArtifactId: p['inputArtifactId'],
    executionId: p['executionId'],
    actorPrincipalId: e.principal_id,
  };
  return receipt(client, e.tenant_id, 'actions.prepare', key, hash, 201, async () => {
    const row = await queryOne<{ action_id: string }>(
      client,
      `INSERT INTO core.actions AS a
 (tenant_id,run_id,work_item_id,execution_id,action_type,idempotency_key,intent,intent_sha256,lifecycle)
 VALUES($1,$2,$3,$4,'provider.approve',$5,$6,decode($7,'hex'),'review_required')
 ON CONFLICT(tenant_id,run_id,idempotency_key) DO UPDATE SET updated_at=clock_timestamp()
 WHERE a.intent=excluded.intent AND a.execution_id=excluded.execution_id AND a.lifecycle='review_required'
 RETURNING action_id`,
      [
        e.tenant_id,
        e.run_id,
        e.work_item_id,
        p['executionId'],
        p['actionKey'],
        intent,
        digest(intent),
      ],
    );
    if (!row) throw new CommandError('idempotency_conflict');
    return {
      actionId: row.action_id,
      lifecycle: 'awaiting_approval',
      version: 1,
      requiresApproval: true,
      inputSha256: p['inputSha256'],
    };
  });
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
