import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { startQueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

it('reserves the business hook receipt identity for the run before client lookup', async () => {
  const stack = await startQueryWaitStack({
    project: 'receipt-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const { tenantA, installationA: installationId, pool } = stack.ids;
    const client = (path: string, body: Record<string, unknown>) =>
      stack.post(path, body, stack.ada(randomUUID()));
    const query = await client('/v1/queries', { installationId, input: { text: 'approve' } });
    expect(query.status, JSON.stringify(query.body)).toBe(202);
    const claim = await stack.withOnlyFixtureDispatch(String(query.body['itemId']), () =>
      stack.post('/v1/worker/claims', { poolId: pool }, stack.worker('worker-1', randomUUID())),
    );
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    const work = parseClaimResource(claim.body);
    expect(work.runId).toBeDefined();

    // Publish a point-specific version as owner. The public publish route omits the point.
    const enforcementPoint = 'tool.approve';
    await stack.ownerQuery(
      `WITH s AS (
         INSERT INTO core.business_rule_sets (tenant_id, set_key, display_name)
         VALUES ($1, 'approval.order', 'Order approval') RETURNING set_id, tenant_id
       ), v AS (
         INSERT INTO core.business_rule_versions (set_id, tenant_id, version, facts_schema,
           rule_ast, effect, rationale, etag, content_sha256, enforcement_point)
         SELECT set_id, tenant_id, 1, '{"amount":{"type":"integer_cents"}}',
           '{"kind":"predicate","when":{"op":"gt","field":"amount","value":0}}',
           'require_decision', 'Approve the order.', repeat('a',64), decode(repeat('a',64),'hex'), $2
         FROM s RETURNING tenant_id, version_id
       )
       INSERT INTO core.business_rule_bindings (tenant_id, version_id, scope_level)
       SELECT tenant_id, version_id, 'tenant' FROM v`,
      [tenantA, enforcementPoint],
    );
    const requestId = randomUUID();
    const ruleId = 'rule_set:approval.order';
    const identity = { requestId, ruleId, enforcementPoint, subjectId: work.runId };
    const decide = () => client('/v1/governance/decisions', identity);
    const early = await decide();
    expect(early.status, JSON.stringify(early.body)).toBe(404);

    const hook = await stack.post(
      '/v1/governance/hooks/pre-tool',
      { requestId, enforcementPoint, facts: { amount: 100 } },
      stack.workerAttempt(work.token, randomUUID(), 'worker-1'),
    );
    expect(hook.status, JSON.stringify(hook.body)).toBe(200);
    const receipt = (hook.body['decisions'] as Record<string, unknown>[]).find(
      (row) => row['ruleId'] === ruleId,
    );
    expect(receipt?.['decisionId']).toEqual(expect.any(String));
    const existing = await decide();
    expect(existing.status, JSON.stringify(existing.body)).toBe(200);
    expect(existing.body['decisionId']).toBe(receipt?.['decisionId']);
  } finally {
    await stack.stop();
  }
}, 240_000);
