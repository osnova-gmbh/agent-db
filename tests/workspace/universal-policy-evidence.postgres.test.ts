import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { createUniversalPolicyFixture } from './universal-policy-postgres.helpers.ts';

const contractVersion = 'universal-policy.v1';
let stack: GovernanceStack;
const { publish, bind, action, target, evaluate, approve } = createUniversalPolicyFixture(
  () => stack,
);
describe('trusted universal evidence and durable business reservations', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('universal_evidence', 18885);
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
      VALUES($1,gen_random_uuid(),$2,'universal.policy.target','{}'),($1,gen_random_uuid(),$2,'universal.policy.evidence','{}')`,
      [stack.ids['tenantA'], stack.ids['approver']],
    );
  }, 300000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);

  it('accepts only exact registered native evidence and holds ties, stale criteria and revoked producers', async () => {
    const parameters = {
      producerPrincipalId: stack.ids['approver'],
      modelId: 'synthetic-test-model',
      modelVersion: 'fixture.v1',
      question: 'Synthetic classifier contract fixture; no live business policy.',
      criteriaSha256: 'a'.repeat(64),
      labels: ['permitted', 'prohibited', 'uncertain'],
      outcomes: ['pass', 'deny', 'review'],
      minimumProbability: 0.75,
      maxAgeSeconds: 3600,
      reviewerPrincipalId: stack.ids['cam'],
      deadlineSeconds: 3600,
    };
    const version = await publish('organization', 'semantic.v1', parameters);
    const binding = await bind(version, 'organization');
    const a = await action();
    await target(a);
    const initial = await evaluate(a);
    expect(initial['outcome']).toBe('unavailable');
    const evidence = {
      contractVersion,
      actionId: a['actionId'],
      policyVersionId: version['policyVersionId'],
      criteriaSha256: parameters.criteriaSha256,
      modelId: parameters.modelId,
      modelVersion: parameters.modelVersion,
      inputSha256: a['inputSha256'],
      factsRevision: initial['factsRevision'],
      labels: parameters.labels,
      probabilities: [0.95, 0.025, 0.025],
      confidence: 0.7,
      observedAt: new Date(Date.now() - 1000).toISOString(),
      expiresAt: new Date(Date.now() + 30000).toISOString(),
    };
    const forged = await stack.post(
      '/v1/universal-policy/evidence',
      evidence,
      stack.ada(randomUUID()),
    );
    expect(forged.status).toBe(403);
    const wrongModel = await stack.post(
      '/v1/universal-policy/evidence',
      { ...evidence, modelId: 'unregistered' },
      stack.approver(randomUUID()),
    );
    expect(wrongModel.body['code']).toBe('validation_failed');
    const accepted = await stack.post(
      '/v1/universal-policy/evidence',
      evidence,
      stack.approver(randomUUID()),
    );
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(201);
    expect((await evaluate(a))['outcome']).toBe('allow');
    const tie = await stack.post(
      '/v1/universal-policy/evidence',
      { ...evidence, probabilities: [0.5, 0.5, 0] },
      stack.approver(randomUUID()),
    );
    expect(tie.status).toBe(201);
    expect((await evaluate(a))['outcome']).toBe('unavailable');
    await stack.post('/v1/universal-policy/evidence', evidence, stack.approver(randomUUID()));
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND principal_id=$2 AND capability='universal.policy.evidence'",
      [stack.ids['tenantA'], stack.ids['approver']],
    );
    expect((await evaluate(a))['outcome']).toBe('unavailable');
    expect((await approve(a)).body['code']).toBe('policy_denied');
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=NULL WHERE tenant_id=$1 AND principal_id=$2 AND capability='universal.policy.evidence'",
      [stack.ids['tenantA'], stack.ids['approver']],
    );
    const revised = await stack.post(
      '/v1/universal-policy/versions',
      {
        contractVersion,
        scope: 'organization',
        policyKey: version['policyKey'],
        evaluatorKey: 'semantic.v1',
        parameters: { ...parameters, modelVersion: 'fixture.v2', criteriaSha256: 'b'.repeat(64) },
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(revised.status).toBe(201);
    const revisedBinding = await bind(revised.body, 'organization', {
      expectedVersion: binding['version'],
    });
    expect((await evaluate(a))['outcome']).toBe('unavailable');
    expect(
      (await stack.post('/v1/universal-policy/evidence', evidence, stack.approver(randomUUID())))
        .status,
    ).not.toBe(201);
    await bind(revised.body, 'organization', {
      expectedVersion: revisedBinding['version'],
      active: false,
    });
    expect(stack.provider.calls).toHaveLength(0);
  });

  it('retains unknown outcomes until authoritative reconciliation proves not_applied', async () => {
    const version = await publish('organization', 'required_capability.v1', {
      capability: 'action.execute',
    });
    await bind(version, 'organization');
    const a = await action('uncertain synthetic operation');
    const b = await action('uncertain synthetic operation');
    const key = `synthetic:${randomUUID()}`;
    await target(a, key);
    await target(b, key);
    expect((await approve(a)).status).toBe(200);
    await stack.ownerQuery(
      "UPDATE core.actions SET lifecycle='reconciliation_required',version=version+1 WHERE tenant_id=$1 AND action_id=$2",
      [stack.ids['tenantA'], a['actionId']],
    );
    await stack.ownerQuery(
      "UPDATE core.universal_policy_operations SET updated_at=clock_timestamp()-interval '10 years' WHERE tenant_id=$1 AND action_id=$2",
      [stack.ids['tenantA'], a['actionId']],
    );
    expect((await approve(b)).body['code']).toBe('policy_denied');
    await expect(
      stack.ownerQuery(
        "UPDATE core.actions SET lifecycle='dispatching',version=version+1 WHERE tenant_id=$1 AND action_id=$2",
        [stack.ids['tenantA'], a['actionId']],
      ),
    ).rejects.toThrow();
    await stack.ownerQuery(
      "INSERT INTO core.action_attempts(tenant_id,attempt_id,action_id,kind,generation,lifecycle,outcome) VALUES($1,$2,$3,'reconciliation',1,'succeeded','not_applied')",
      [stack.ids['tenantA'], randomUUID(), a['actionId']],
    );
    await stack.ownerQuery(
      "UPDATE core.actions SET lifecycle='retry_authorized',version=version+1 WHERE tenant_id=$1 AND action_id=$2",
      [stack.ids['tenantA'], a['actionId']],
    );
    const row = await stack.ownerQuery(
      'SELECT status FROM core.universal_policy_operations WHERE tenant_id=$1 AND action_id=$2',
      [stack.ids['tenantA'], a['actionId']],
    );
    expect(row.rows[0]['status']).toBe('reserved');
    await stack.ownerQuery(
      "UPDATE core.actions SET lifecycle='dispatching',version=version+1 WHERE tenant_id=$1 AND action_id=$2",
      [stack.ids['tenantA'], a['actionId']],
    );
    expect((await approve(b)).body['code']).toBe('policy_denied');
    expect(stack.provider.calls).toHaveLength(0);
  });

  it('rechecks the logical actor membership immediately before an effect', async () => {
    const a = await action('revoked membership synthetic invoice');
    await target(a);
    expect((await evaluate(a))['outcome']).toBe('allow');
    await stack.ownerQuery(
      'UPDATE core.memberships SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND principal_id=$2',
      [stack.ids['tenantA'], stack.ids['ada']],
    );
    try {
      const blocked = await approve(a);
      expect(blocked.body['code']).toBe('permission_denied');
      expect(stack.provider.calls).toHaveLength(0);
    } finally {
      await stack.ownerQuery(
        'UPDATE core.memberships SET revoked_at=NULL WHERE tenant_id=$1 AND principal_id=$2',
        [stack.ids['tenantA'], stack.ids['ada']],
      );
    }
  });
});
