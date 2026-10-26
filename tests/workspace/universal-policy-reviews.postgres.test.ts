import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { createUniversalPolicyFixture, type Json } from './universal-policy-postgres.helpers.ts';

const contractVersion = 'universal-policy.v1';
let stack: GovernanceStack;
const { publish, bind, action, target, evaluate, approve } = createUniversalPolicyFixture(
  () => stack,
);
describe('cumulative exact reviews use canonical action review receipts', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('universal_reviews', 18883);
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
      VALUES($1,gen_random_uuid(),$2,'universal.policy.target','{}'),($1,gen_random_uuid(),$2,'human.decide','{}'),
      ($1,gen_random_uuid(),$3,'human.decide','{}'),($1,gen_random_uuid(),$4,'human.decide','{}')`,
      [stack.ids['tenantA'], stack.ids['approver'], stack.ids['cam'], stack.ids['ada']],
    );
  }, 300000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);

  it('requires every exact review and invalidates them after current policy changes before queued approval', async () => {
    const first = await publish('organization', 'required_review.v1', {
      reviewerPrincipalId: stack.ids['approver'],
      deadlineSeconds: 3600,
    });
    const second = await publish('organization', 'required_review.v1', {
      reviewerPrincipalId: stack.ids['cam'],
      deadlineSeconds: 3600,
    });
    const b1 = await bind(first, 'organization');
    const b2 = await bind(second, 'organization');
    const a = await action();
    await target(a);
    const reviewAll = async (decision: Json) => {
      for (const review of decision['reviews'] as Json[]) {
        const headers =
          review['policyVersionId'] === first['policyVersionId']
            ? stack.approver(randomUUID())
            : stack.cam(randomUUID());
        const result = await stack.post(
          '/v1/universal-policy/reviews',
          {
            contractVersion,
            actionId: a['actionId'],
            requirementKey: review['requirementKey'],
            decision: 'approve',
          },
          headers,
        );
        expect(result.status, JSON.stringify(result.body)).toBe(200);
      }
    };
    const initial = await evaluate(a);
    expect(initial['outcome']).toBe('review');
    expect(initial['reviews']).toHaveLength(2);
    expect((await approve(a)).body['code']).toBe('policy_denied');
    const firstReview = (initial['reviews'] as Json[]).find(
      (r) => r['policyVersionId'] === first['policyVersionId'],
    )!;
    const wrong = await stack.post(
      '/v1/universal-policy/reviews',
      {
        contractVersion,
        actionId: a['actionId'],
        requirementKey: firstReview['requirementKey'],
        decision: 'approve',
      },
      stack.cam(randomUUID()),
    );
    expect(wrong.status).toBe(403);
    const accepted = await stack.post(
      '/v1/universal-policy/reviews',
      {
        contractVersion,
        actionId: a['actionId'],
        requirementKey: firstReview['requirementKey'],
        decision: 'approve',
      },
      stack.approver(randomUUID()),
    );
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    expect((await evaluate(a))['outcome']).toBe('review');
    expect((await approve(a)).body['code']).toBe('policy_denied');
    await reviewAll(initial);
    const allowed = await evaluate(a);
    expect(allowed['outcome']).toBe('allow');
    expect(allowed['expiresAt']).toBeNull();
    const extra = await publish('organization', 'required_capability.v1', {
      capability: 'action.execute',
    });
    const b3 = await bind(extra, 'organization');
    const changed = await evaluate(a);
    expect(changed['outcome']).toBe('review');
    expect((changed['reviews'] as Json[]).every((r) => r['status'] === 'pending')).toBe(true);
    expect((await approve(a)).body['code']).toBe('policy_denied');
    await reviewAll(changed);
    await stack.publishPending();
    const claim = await stack.post('/v1/action-reviews/claims', {}, stack.approver(randomUUID()));
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    expect(claim.body['actionId']).toBe(a['actionId']);
    const final = await stack.post(
      `/v1/action-reviews/${String(claim.body['jobId'])}/decision`,
      { deliveryGeneration: claim.body['deliveryGeneration'], decision: 'approve' },
      stack.approver(randomUUID()),
    );
    expect(final.status, JSON.stringify(final.body)).toBe(200);
    expect(final.body['lifecycle']).toBe('approved');
    const receipts = await stack.ownerQuery(
      "SELECT count(*)::int AS count FROM core.action_review_decisions WHERE tenant_id=$1 AND request_key LIKE 'up.%'",
      [stack.ids['tenantA']],
    );
    expect(receipts.rows[0]['count']).toBe(4);
    expect(stack.provider.calls).toHaveLength(0);
    await bind(first, 'organization', { expectedVersion: b1['version'], active: false });
    await bind(second, 'organization', { expectedVersion: b2['version'], active: false });
    await bind(extra, 'organization', { expectedVersion: b3['version'], active: false });
  });

  it('does not let the proposing principal review its own exact action', async () => {
    const version = await publish('organization', 'required_review.v1', {
      reviewerPrincipalId: stack.ids['ada'],
      deadlineSeconds: 3600,
    });
    const binding = await bind(version, 'organization');
    const a = await action('self review synthetic');
    await target(a);
    const decision = await evaluate(a);
    expect(decision['outcome']).toBe('unavailable');
    const review = (decision['reviews'] as Json[])[0]!;
    const submitted = await stack.post(
      '/v1/universal-policy/reviews',
      {
        contractVersion,
        actionId: a['actionId'],
        requirementKey: review['requirementKey'],
        decision: 'approve',
      },
      stack.ada(randomUUID()),
    );
    expect(submitted.status).toBe(403);
    expect((await approve(a)).body['code']).toBe('policy_denied');
    await bind(version, 'organization', { expectedVersion: binding['version'], active: false });
  });
});
