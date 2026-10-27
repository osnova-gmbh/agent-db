import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ActionArtifactStack } from './action-artifact-stack.helpers.ts';
import {
  latePolicyFixture,
  startLatePolicyStack,
  withReleasedLateReview,
} from './universal-policy-late.helpers.ts';

let stack: ActionArtifactStack;
let fixture: ReturnType<typeof latePolicyFixture>;
describe('late managed exact reviews continue through current authoritative gates', () => {
  beforeAll(async () => {
    stack = await startLatePolicyStack();
    fixture = latePolicyFixture(stack);
  }, 300000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);

  it('recovers exhausted review delivery once without reviving the settled proposer', async () => {
    const rule = await fixture.requireReview();
    const work = await fixture.managed();
    await withReleasedLateReview(stack, async () => {
      const stranded = await fixture.evaluate(work.action);
      expect(stranded['outcome']).toBe('review');
      expect((await fixture.review(work.action, stranded)).status).toBe(403);
      expect(
        (
          await stack.ownerQuery(
            'SELECT count(*)::int AS n FROM core.human_decision_requests WHERE tenant_id=$1',
            [stack.ids['tenantA']],
          )
        ).rows[0]['n'],
      ).toBe(0);
    });
    const first = await fixture.evaluate(work.action);
    expect(first['outcome']).toBe('review');
    expect(await fixture.state(work.action)).toMatchObject({
      state: 'paused',
      reason_code: 'awaiting_action',
      work_lifecycle: 'settled',
      execution_lifecycle: 'interrupted',
      current_attempt_id: null,
    });
    const pending = await stack.ownerQuery(
      'SELECT lifecycle FROM core.attention_items WHERE tenant_id=$1 AND reason LIKE $2',
      [stack.ids['tenantA'], 'universal policy review: ' + work.action['actionId'] + ':%'],
    );
    expect(pending.rows).toEqual([{ lifecycle: 'open' }]);
    expect(
      (
        await stack.ownerQuery(
          'SELECT count(*)::int AS n FROM core.human_decision_requests WHERE tenant_id=$1',
          [stack.ids['tenantA']],
        )
      ).rows[0]['n'],
    ).toBe(0);
    const old = await fixture.claimReview(work.action);
    await stack.queueFixtureQuery(
      "UPDATE pgboss.job SET state='retry',retry_count=retry_limit,start_after=clock_timestamp() WHERE id=$1",
      [old['jobId']],
    );
    expect(
      (await stack.post('/v1/action-reviews/claims', {}, stack.approver(randomUUID()))).status,
    ).toBe(204);
    expect(await fixture.state(work.action)).toMatchObject({
      lifecycle: 'review_required',
      review_reason: 'approval_delivery_exhausted',
      state: 'review_required',
      reason_code: 'action_approval_delivery_exhausted',
    });
    const accepted = await fixture.review(work.action, first);
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    const restored = await fixture.state(work.action);
    expect(restored).toMatchObject({
      lifecycle: 'awaiting_approval',
      state: 'paused',
      reason_code: 'awaiting_action',
      work_lifecycle: 'settled',
      execution_lifecycle: 'interrupted',
      current_attempt_id: null,
      jobs: 2,
    });
    const replay = await fixture.review(work.action, first);
    expect(replay).toEqual(accepted);
    expect((await fixture.state(work.action))['version']).toBe(restored['version']);
    expect((await fixture.state(work.action))['jobs']).toBe(2);
    expect((await fixture.review(work.action, first, 'reject')).status).toBe(409);
    expect((await fixture.evaluate(work.action))['outcome']).toBe('allow');
    expect(
      (
        await stack.ownerQuery(
          'SELECT lifecycle FROM core.attention_items WHERE tenant_id=$1 AND reason LIKE $2',
          [stack.ids['tenantA'], 'universal policy review: ' + work.action['actionId'] + ':%'],
        )
      ).rows,
    ).toEqual([{ lifecycle: 'resolved' }]);
    const fresh = await fixture.claimReview(work.action);
    expect(fresh['jobId']).not.toBe(old['jobId']);
    const approved = await stack.post(
      `/v1/action-reviews/${fresh['jobId']}/decision`,
      { deliveryGeneration: fresh['deliveryGeneration'], decision: 'approve' },
      stack.approver(randomUUID()),
    );
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body['lifecycle']).toBe('approved');
    expect((await fixture.evaluate(work.action))['outcome']).toBe('allow');
    expect(stack.provider.calls).toHaveLength(0);
    await fixture.dispatchApproved(work.action);
    expect(stack.provider.calls).toHaveLength(1);
    expect(await fixture.state(work.action)).toMatchObject({
      lifecycle: 'succeeded',
      state: 'queued',
      reason_code: 'action_settled',
      work_lifecycle: 'queued',
      execution_lifecycle: 'interrupted',
    });
    await rule.remove();
  });

  it('creates one fresh delivery for an ordinary late review and rejects a stale facts key', async () => {
    const rule = await fixture.requireReview();
    const work = await fixture.managed();
    const first = await fixture.evaluate(work.action);
    expect(
      (await fixture.review(work.action, first, 'approve', stack.cam(randomUUID()))).status,
    ).toBe(403);
    const delegated = await stack.post(
      '/v1/universal-policy/delegations',
      {
        contractVersion: 'universal-policy.v1',
        executionId: work.origin['execution_id'],
        representedUserPrincipalId: stack.ids['ada'],
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        active: true,
        expectedVersion: 0,
      },
      stack.ada(randomUUID()),
    );
    expect(delegated.status, JSON.stringify(delegated.body)).toBe(200);
    expect((await fixture.review(work.action, first)).status).toBe(403);
    const current = await fixture.evaluate(work.action);
    expect((await fixture.review(work.action, current)).status).toBe(200);
    expect((await fixture.state(work.action))['jobs']).toBe(2);
    const extra = await fixture.publish('organization', 'required_review.v1', {
      reviewerPrincipalId: stack.ids['cam'],
      deadlineSeconds: 3600,
    });
    const binding = await fixture.bind(extra, 'organization');
    expect((await fixture.evaluate(work.action))['outcome']).toBe('review');
    expect((await fixture.review(work.action, current)).status).toBe(403);
    await fixture.bind(extra, 'organization', {
      expectedVersion: binding['version'],
      active: false,
    });
    await rule.remove();
  });
});
