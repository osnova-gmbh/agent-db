import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { startQueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

it('requires a business rule binding and point applicable to the recording attempt', async () => {
  const stack = await startQueryWaitStack({
    project: 'decision-scope-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const { tenantA, installationA: installationId, pool, approver } = stack.ids;
    const query = await stack.post(
      '/v1/queries',
      { installationId, input: { text: 'approve' } },
      stack.ada(randomUUID()),
    );
    expect(query.status).toBe(202);
    const claim = await stack.withOnlyFixtureDispatch(String(query.body['itemId']), () =>
      stack.post('/v1/worker/claims', { poolId: pool }, stack.worker('worker-1', randomUUID())),
    );
    expect(claim.status).toBe(201);
    const { token } = parseClaimResource(claim.body);

    // Publish point-specific versions as the owner. Public publication omits the point.
    for (const [key, level, agent, group, user] of [
      ['scope.match', 'agent', installationId, null, null],
      ['scope.other', 'agent', randomUUID(), null, null],
      ['scope.group', 'agent_group', null, randomUUID(), null],
      ['scope.user', 'agent_user', installationId, null, approver],
    ]) {
      await stack.ownerQuery(
        `WITH s AS (
           INSERT INTO core.business_rule_sets (tenant_id, set_key, display_name)
           VALUES ($1, $2, $2) RETURNING set_id, tenant_id
         ), v AS (
           INSERT INTO core.business_rule_versions (set_id, tenant_id, version, facts_schema,
             rule_ast, effect, rationale, etag, content_sha256, enforcement_point)
           SELECT set_id, tenant_id, 1, '{"amount":{"type":"integer_cents"}}',
             '{"kind":"predicate","when":{"op":"gt","field":"amount","value":0}}',
             'require_review', 'Review the amount.', encode(sha256(convert_to($2, 'UTF8')), 'hex'),
             sha256(convert_to($2, 'UTF8')), 'llm.call' FROM s RETURNING tenant_id, version_id
         )
         INSERT INTO core.business_rule_bindings (tenant_id, version_id, scope_level,
           scope_agent_id, scope_group_id, scope_user_id)
         SELECT tenant_id, version_id, $3, $4, $5, $6 FROM v`,
        [tenantA, key, level, agent, group, user],
      );
    }
    const decide = (ruleId: string, enforcementPoint?: string, client = false) =>
      stack.post(
        '/v1/governance/decisions',
        { ruleId, requestId: randomUUID(), enforcementPoint, predictedAnswer: 'approve' },
        client ? stack.ada(randomUUID()) : stack.workerAttempt(token, randomUUID(), 'worker-1'),
      );
    expect((await decide('scope.match', 'llm.call')).status).toBe(200);
    for (const response of [
      await decide('scope.other', 'llm.call'),
      await decide('scope.group', 'llm.call'),
      await decide('scope.user', 'llm.call'),
      await decide('scope.match', 'agent.run'),
      await decide('scope.match'),
      await decide('scope.match', 'llm.call', true),
    ]) {
      expect.soft(response).toMatchObject({ status: 404, body: { code: 'not_found' } });
    }
    const saved = await stack.ownerQuery(
      `SELECT rule_id, enforcement_point FROM core.governance_decisions
        WHERE tenant_id = $1 AND rule_id LIKE 'scope.%'`,
      [tenantA],
    );
    expect(saved.rows).toEqual([{ rule_id: 'scope.match', enforcement_point: 'llm.call' }]);
  } finally {
    await stack.stop();
  }
}, 300_000);
