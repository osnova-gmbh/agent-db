import { CommandError, queryOne, queryRows, type SqlClient } from '../sql.js';
import {
  canonicalJson,
  evaluateRuleDefinition,
  publishBusinessRule,
  validateRuleDefinition,
} from './business-rules.js';
import { digest, moduleKey, receipt, type Data } from './protected-actions.js';

const contractVersion = 'universal-policy.v1';
const prefix = moduleKey + '.';
// The v1 SDK names the protected approval transition with this frozen literal.
// Provider and operation are separate, immutable action intent fields.
const approval = 'invoice.approve';
const rules = `FROM core.business_rule_versions v JOIN core.business_rule_sets s USING(set_id,tenant_id)
 WHERE v.tenant_id=core.current_tenant_id() AND starts_with(s.set_key,'cogit.universal-policy.')`;

export async function administerPolicy(
  client: SqlClient,
  name: string,
  p: Data,
  key: string,
  hash: Buffer,
) {
  const target = name === 'universal.policy.target';
  const bind = name === 'universal.policy.bind';
  const actor = await queryOne<{ tenant_id: string }>(
    client,
    `
 SELECT m.tenant_id FROM core.memberships m
 WHERE core.current_scope()='tenant' AND m.tenant_id=core.current_tenant_id()
 AND m.principal_id=core.current_principal_id() AND m.revoked_at IS NULL
 AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
 AND CASE WHEN $1 THEN EXISTS(SELECT FROM core.capability_grants g
 WHERE g.tenant_id=m.tenant_id AND g.principal_id=m.principal_id AND g.revoked_at IS NULL
 AND g.capability='universal.policy.target' AND g.scope=jsonb_build_object('moduleKey',$2::text) FOR SHARE)
 ELSE m.role_name='tenant_admin' END FOR SHARE`,
    [target, moduleKey],
  );
  if (!actor) throw new CommandError('permission_denied');
  const tenant = actor.tenant_id;
  if (p['contractVersion'] !== contractVersion || (!target && p['scope'] !== 'organization'))
    throw new CommandError('validation_failed');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 16))', [tenant]);
  return receipt(client, tenant, name, key, hash, bind ? 200 : 201, async () => {
    if (target) {
      if (typeof p['targetVersion'] !== 'string' || p['targetVersion'].length > 32)
        throw new CommandError('validation_failed');
      const actionId = p['actionId'],
        payloadSha256 = p['payloadSha256'],
        targetVersion = p['targetVersion'];
      const operationKey = digest([tenant, p['businessKey']]);
      const value = { contractVersion, actionId, operationKey, targetVersion, payloadSha256 };
      const row = await queryOne(
        client,
        `UPDATE core.actions SET policy_decision=jsonb_build_object('target',$3::jsonb)
 WHERE tenant_id=$1 AND action_id=$2 AND action_type='provider.approve' AND lifecycle='review_required'
 AND intent->>'inputSha256'=$4 AND (policy_decision='{}' OR policy_decision=jsonb_build_object('target',$3::jsonb))
 RETURNING action_id`,
        [tenant, actionId, value, payloadSha256],
      );
      if (!row) throw new CommandError('version_conflict');
      return value;
    }
    if (!bind) {
      if (p['evaluatorKey'] !== 'deny.v1' || canonicalJson(p['parameters']) !== '{}')
        throw new CommandError('validation_failed');
      const published = await publishBusinessRule(client, {
        setKey: prefix + String(p['policyKey']),
        factsSchema: { action: { type: 'string' } },
        ruleAst: {
          kind: 'predicate',
          when: { field: 'action', op: 'eq', value: approval },
        },
        effect: 'deny',
        rationale: contractVersion,
      });
      const rule = await queryOne(
        client,
        `SELECT s.set_id AS "policyId", encode(v.content_sha256,'hex') AS "contentSha256" ${rules} AND v.version_id=$1`,
        [published.versionId],
      );
      if (!rule) throw new CommandError('internal_error');
      return {
        ...rule,
        contractVersion,
        policyKey: p['policyKey'],
        policyVersionId: published.versionId,
        version: published.version,
        evaluatorKey: p['evaluatorKey'],
      };
    }
    if (p['agentId'] !== null || p['representedUserPrincipalId'] !== null)
      throw new CommandError('validation_failed');
    const versionId = p['policyVersionId'];
    const rule = await queryOne<{ set_id: string }>(
      client,
      `SELECT s.set_id ${rules} AND v.version_id=$1 AND v.status='published' AND v.effect='deny' AND v.rationale=$2`,
      [versionId, contractVersion],
    );
    if (!rule) throw new CommandError('not_found');
    const previous = await queryRows(
      client,
      `SELECT b.binding_id,b.active,b.version_id FROM core.business_rule_bindings b
 JOIN core.business_rule_versions v USING(tenant_id,version_id)
 WHERE b.tenant_id=$1 AND v.set_id=$2 AND b.scope_level='tenant' FOR UPDATE OF b`,
      [tenant, rule.set_id],
    );
    if (previous.length !== p['expectedVersion']) throw new CommandError('version_conflict');
    if (!p['active'] && !previous.some((b) => b['active'] && b['version_id'] === versionId))
      throw new CommandError('version_conflict');
    await client.query(
      'UPDATE core.business_rule_bindings SET active=false WHERE tenant_id=$1 AND binding_id=ANY($2::uuid[]) AND active',
      [tenant, previous.map((b) => b['binding_id'])],
    );
    const binding = await queryOne(
      client,
      `INSERT INTO core.business_rule_bindings(tenant_id,version_id,scope_level,active,bound_by)
 VALUES($1,$2,'tenant',$3,core.current_principal_id()) RETURNING binding_id AS "bindingId"`,
      [tenant, versionId, p['active']],
    );
    if (!binding) throw new CommandError('internal_error');
    return {
      ...binding,
      contractVersion,
      policyVersionId: versionId,
      version: previous.length + 1,
      scope: p['scope'],
      active: p['active'],
    };
  });
}

// The authenticated host supplies facts separately from the public two-field input.
// Validate execution ownership before the dispatcher's business replay lookup.
export async function bindPolicyFacts(client: SqlClient, p: Data) {
  const input = p['input'] as Data;
  if (
    !input ||
    input['contractVersion'] !== contractVersion ||
    typeof input['actionId'] !== 'string' ||
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(input['actionId'])
  )
    throw new CommandError('validation_failed');
  // Serialize against target and binding changes, taking locks in the same order as writers.
  await client.query(
    'SELECT pg_advisory_xact_lock_shared(hashtextextended(core.current_tenant_id()::text,16))',
  );
  const a = await queryOne<{
    tenant_id: string;
    action_id: string;
    installation_id: string;
    definition_id: string;
    principal_id: string;
    target: Data | null;
    sha: string;
    version: string;
    intent_sha: string;
  }>(
    client,
    `
 SELECT a.tenant_id,a.action_id,r.installation_id,r.definition_id,i.principal_id,
 a.policy_decision->'target' AS target,a.intent->>'inputSha256' AS sha,a.version::text,encode(a.intent_sha256,'hex') AS intent_sha
 FROM core.actions a JOIN core.executions e USING(tenant_id,run_id,work_item_id,execution_id)
 JOIN core.runs r USING(tenant_id,run_id) JOIN core.agent_installations i USING(tenant_id,installation_id,definition_id)
 WHERE core.current_scope()='worker' AND a.tenant_id=core.current_tenant_id()
 AND a.action_id=$1 AND a.execution_id=$2 AND e.attempt_id=$3 AND e.generation=$4
 AND a.intent->>'actorPrincipalId'=i.principal_id::text AND a.lifecycle='review_required'
 AND a.action_type='provider.approve'
 AND EXISTS(SELECT FROM core.artifacts ar WHERE ar.tenant_id=a.tenant_id AND ar.run_id=a.run_id
   AND ar.artifact_id=(a.intent->>'inputArtifactId')::uuid AND ar.status='finalized'
   AND encode(ar.content_sha256,'hex')=a.intent->>'inputSha256' FOR SHARE)
 FOR SHARE OF a,e,i`,
    [input['actionId'], p['executionId'], p['attemptId'], p['generation']],
  );
  if (!a) throw new CommandError('permission_denied');
  const bindings = await queryRows(
    client,
    `SELECT b.binding_id,b.active,b.scope_level,v.set_id,v.version_id,v.status,v.effect,v.rationale,v.etag,
 CASE WHEN b.active THEN v.facts_schema END AS schema, CASE WHEN b.active THEN v.rule_ast END AS definition
 FROM core.business_rule_bindings b JOIN core.business_rule_versions v USING(version_id)
 JOIN core.business_rule_sets s USING(set_id)
 WHERE (b.tenant_id=core.current_tenant_id() OR b.tenant_id IS NULL)
 AND starts_with(s.set_key,'cogit.universal-policy.') ORDER BY b.binding_id`,
  );
  if (
    a.target &&
    (a.target['actionId'] !== a.action_id ||
      a.target['payloadSha256'] !== a.sha ||
      a.target['contractVersion'] !== contractVersion ||
      !a.target['operationKey'] ||
      !a.target['targetVersion'])
  )
    throw new CommandError('policy_denied');
  const requirements = bindings
    .filter((b) => b['active'])
    .map((b) => {
      if (
        b['scope_level'] !== 'tenant' ||
        b['status'] !== 'published' ||
        b['effect'] !== 'deny' ||
        b['rationale'] !== contractVersion ||
        !a.target
      )
        throw new CommandError('policy_denied');
      const { schema, definition } = validateRuleDefinition(
        b['schema'],
        b['definition'],
        b['effect'],
      );
      const evaluation = evaluateRuleDefinition(schema, definition, b['effect'], {
        action: approval,
      });
      if (!evaluation.matched || evaluation.outcome !== 'deny')
        throw new CommandError('policy_denied');
      return {
        bindingId: b['binding_id'],
        policyId: b['set_id'],
        policyVersionId: b['version_id'],
        scope: 'organization',
        evaluatorKey: 'deny.v1',
        evaluatorVersion: 1,
        criteriaSha256: null,
      };
    });
  if (requirements.length > 1000) throw new CommandError('policy_denied');
  const subject = {
    actionId: a.action_id,
    tenantId: a.tenant_id,
    actorPrincipalId: a.principal_id,
    agentId: a.definition_id,
    representedUserPrincipalId: null,
    installationId: a.installation_id,
    action: approval,
    operationKey: a.target?.['operationKey'] ?? a.intent_sha,
    target: { kind: 'action', id: a.action_id, version: a.target?.['targetVersion'] ?? a.version },
    payloadSha256: a.sha,
  };
  await client.query("SELECT set_config('agentdb.protected_action',$1,true)", [
    JSON.stringify({
      subject,
      operationId: a.action_id,
      attemptId: p['attemptId'],
      revision: digest(bindings),
      requirements,
    }),
  ]);
}
