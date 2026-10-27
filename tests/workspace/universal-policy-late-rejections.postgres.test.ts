import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ActionArtifactStack } from './action-artifact-stack.helpers.ts';
import { latePolicyFixture, startLatePolicyStack } from './universal-policy-late.helpers.ts';
import { waitForPolicyLock, type Json } from './universal-policy-postgres.helpers.ts';

let stack: ActionArtifactStack;
let fixture: ReturnType<typeof latePolicyFixture>;
describe('late managed reviews retain origin, authority, deadline, and effect fences', () => {
  beforeAll(async () => {
    stack = await startLatePolicyStack();
    fixture = latePolicyFixture(stack);
  }, 300000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);

  it.each([
    'foreign_origin',
    'foreign_run',
    'ignored',
    'unknown',
    'rejected',
    'revoked',
    'expired',
  ] as const)('refuses %s without a new delivery or receipt', async (kind) => {
    const rule = await fixture.requireReview();
    const work = await fixture.managed();
    const pending = await fixture.evaluate(work.action);
    try {
      if (kind === 'foreign_origin')
        await stack.ownerQuery(
          'UPDATE core.processing_items SET awaited_action_id=NULL WHERE processing_id=$1',
          [work.item['processingId']],
        );
      if (kind === 'foreign_run') {
        const foreign = await fixture.managed();
        await stack.ownerQuery(
          'UPDATE core.processing_items SET run_id=$2 WHERE processing_id=$1',
          [work.item['processingId'], foreign.item['runId']],
        );
      }
      if (kind === 'ignored')
        await stack.ownerQuery(
          "UPDATE core.actions SET lifecycle='review_required',review_reason='approval_ignored' WHERE action_id=$1",
          [work.action['actionId']],
        );
      if (kind === 'unknown' || kind === 'rejected')
        await stack.ownerQuery('UPDATE core.actions SET lifecycle=$2 WHERE action_id=$1', [
          work.action['actionId'],
          kind,
        ]);
      if (kind === 'revoked')
        await stack.ownerQuery(
          "UPDATE core.capability_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND principal_id=$2 AND capability='human.decide'",
          [stack.ids['tenantA'], stack.ids['approver']],
        );
      if (kind === 'expired')
        await stack.ownerQuery(
          "UPDATE core.actions SET created_at=clock_timestamp()-interval '2 hours' WHERE action_id=$1",
          [work.action['actionId']],
        );
      expect((await fixture.review(work.action, pending)).status).toBe(403);
      expect((await fixture.state(work.action))['jobs']).toBe(1);
      expect(
        (
          await stack.ownerQuery(
            "SELECT count(*)::int AS n FROM core.action_review_decisions WHERE result->>'actionId'=$1 AND request_key LIKE 'up.%'",
            [work.action['actionId']],
          )
        ).rows[0]['n'],
      ).toBe(0);
      expect(stack.provider.calls).toHaveLength(0);
    } finally {
      if (kind === 'revoked')
        await stack.ownerQuery(
          "UPDATE core.capability_grants SET revoked_at=NULL WHERE tenant_id=$1 AND principal_id=$2 AND capability='human.decide'",
          [stack.ids['tenantA'], stack.ids['approver']],
        );
      await rule.remove();
    }
  });

  it('rejects the canonical acting agent even when it has independent human-decision capability', async () => {
    const work = await fixture.managed();
    const principal = work.origin['agent_principal_id'];
    await stack.ownerQuery(
      "INSERT INTO core.memberships(tenant_id,membership_id,principal_id,role_name) VALUES($1,gen_random_uuid(),$2,'member')",
      [stack.ids['tenantA'], principal],
    );
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,'human.decide','{}')",
      [stack.ids['tenantA'], principal],
    );
    const rule = await fixture.requireReview(String(principal));
    try {
      const pending = await fixture.evaluate(work.action);
      expect(pending['outcome']).toBe('unavailable');
      await expect(
        stack.tenantCommand(String(principal), stack.ids['tenantA']!, 'universal.policy.review', {
          contractVersion: 'universal-policy.v1',
          actionId: work.action['actionId'],
          requirementKey: (pending['reviews'] as Json[])[0]!['requirementKey'],
          decision: 'approve',
        }),
      ).rejects.toThrow(/permission_denied/);
      expect((await fixture.state(work.action))['jobs']).toBe(1);
    } finally {
      await rule.remove();
    }
  });

  it('rechecks reviewer membership after waiting on a later policy lock', async () => {
    const rule = await fixture.requireReview();
    const work = await fixture.managed();
    const extra = await fixture.publish('organization', 'required_capability.v1', {
      capability: 'late.expiry',
    });
    const binding = await fixture.bind(extra, 'organization');
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,'late.expiry','{}')",
      [stack.ids['tenantA'], work.origin['agent_principal_id']],
    );
    const pending = await fixture.evaluate(work.action);
    const holder = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
    await holder.connect();
    let attempt: ReturnType<typeof fixture.review> | undefined;
    try {
      const until = new Date(Date.now() + 2000).toISOString();
      await stack.ownerQuery(
        'UPDATE core.memberships SET valid_until=$3 WHERE tenant_id=$1 AND principal_id=$2',
        [stack.ids['tenantA'], stack.ids['approver'], until],
      );
      await holder.query('SET ROLE agentdb_owner');
      await holder.query('BEGIN');
      await holder.query(
        "SELECT 1 FROM core.capability_grants WHERE tenant_id=$1 AND principal_id=$2 AND capability='late.expiry' FOR UPDATE",
        [stack.ids['tenantA'], work.origin['agent_principal_id']],
      );
      attempt = fixture.review(work.action, pending);
      await waitForPolicyLock(holder);
      await new Promise((done) =>
        setTimeout(done, Math.max(0, Date.parse(until) - Date.now() + 100)),
      );
      await holder.query('COMMIT');
      expect((await attempt).status).toBe(403);
      expect((await fixture.state(work.action))['jobs']).toBe(1);
    } finally {
      await holder.query('ROLLBACK').catch(() => undefined);
      await holder.end();
      if (attempt) await attempt;
      await stack.ownerQuery(
        'UPDATE core.memberships SET valid_until=NULL WHERE tenant_id=$1 AND principal_id=$2',
        [stack.ids['tenantA'], stack.ids['approver']],
      );
      await fixture.bind(extra, 'organization', {
        expectedVersion: binding['version'],
        active: false,
      });
      await rule.remove();
    }
  });

  it('keeps an exact rejection inert and blocks an uncertain operation despite an approval receipt', async () => {
    const rule = await fixture.requireReview();
    try {
      const rejected = await fixture.managed();
      const pending = await fixture.evaluate(rejected.action);
      expect((await fixture.review(rejected.action, pending, 'reject')).status).toBe(200);
      expect((await fixture.evaluate(rejected.action))['outcome']).toBe('deny');
      expect((await fixture.state(rejected.action))['lifecycle']).toBe('awaiting_approval');
      const work = await fixture.managed();
      expect((await fixture.review(work.action, await fixture.evaluate(work.action))).status).toBe(
        200,
      );
      const allowed = await fixture.evaluate(work.action);
      await stack.ownerQuery(
        "INSERT INTO core.universal_policy_operations(tenant_id,operation_id,operation_key,action_id,payload_sha256,decision_id,status) SELECT tenant_id,action_id,operation_key,action_id,payload_sha256,$3,'unknown' FROM core.universal_policy_targets WHERE tenant_id=$1 AND action_id=$2",
        [stack.ids['tenantA'], work.action['actionId'], allowed['decisionId']],
      );
      const current = await fixture.state(work.action);
      const approved = await stack.post(
        `/v1/actions/${work.action['actionId']}/approve`,
        { expectedVersion: Number(current['version']) },
        stack.approver(randomUUID()),
      );
      expect(approved.status).toBe(400);
      expect(approved.body['code']).toBe('policy_denied');
      expect((await fixture.state(work.action))['lifecycle']).toBe('awaiting_approval');
      expect(stack.provider.calls).toHaveLength(0);
    } finally {
      await rule.remove();
    }
  });
});
