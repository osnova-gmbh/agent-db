import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { createUniversalPolicyFixture, type Json } from './universal-policy-postgres.helpers.ts';
import { workerPolicyAction, workerPolicyCheckpoint } from './universal-policy-worker.helpers.ts';
import { claimAndParse } from './claim-materialization.helpers.ts';

const contractVersion = 'universal-policy.v1';
let stack: GovernanceStack;
const { publish, bind, target, evaluate, approve } = createUniversalPolicyFixture(() => stack);
describe('verified worker subjects and automatic cumulative policy reviews', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('universal_worker', 18882);
    const agent = (
      await stack.ownerQuery(
        'SELECT agent_principal_id FROM core.agent_installations WHERE tenant_id=$1 AND installation_id=$2',
        [stack.ids['tenantA'], stack.ids['installationA']],
      )
    ).rows[0]!['agent_principal_id'];
    await stack.ownerQuery(
      "INSERT INTO core.memberships(tenant_id,membership_id,principal_id,role_name) SELECT $1,gen_random_uuid(),$2,'member' WHERE NOT EXISTS(SELECT 1 FROM core.memberships WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL)",
      [stack.ids['tenantA'], agent],
    );
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,'action.execute','{}'),($1,gen_random_uuid(),$3,'universal.policy.target','{}'),($1,gen_random_uuid(),$3,'human.decide','{}'),($1,gen_random_uuid(),$4,'human.decide','{}')",
      [stack.ids['tenantA'], agent, stack.ids['approver'], stack.ids['cam']],
    );
  }, 300000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);

  it('resolves the platform+organization+stable-agent+verified-user union and rejects revoked delegation', async () => {
    const work = await workerPolicyAction(stack);
    await target(work.action);
    const scopes = ['platform', 'organization', 'agent', 'agent_user'];
    const configured: Array<{ version: Json; binding: Json; scope: string; extra: Json }> = [];
    for (const scope of scopes) {
      const version = await publish(
        scope === 'platform' ? 'platform' : 'organization',
        'required_capability.v1',
        { capability: 'action.execute' },
      );
      const extra = {
        agentId: ['agent', 'agent_user'].includes(scope) ? work.agentId : null,
        representedUserPrincipalId: scope === 'agent_user' ? stack.ids['ada'] : null,
      };
      configured.push({ version, binding: await bind(version, scope, extra), scope, extra });
    }
    expect((await evaluate(work.action))['outcome']).toBe('unavailable');
    const delegate = {
      contractVersion,
      executionId: work.executionId,
      representedUserPrincipalId: stack.ids['ada'],
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
      active: true,
      expectedVersion: 0,
    };
    const forged = await stack.post(
      '/v1/universal-policy/delegations',
      { ...delegate, representedUserPrincipalId: stack.ids['cam'] },
      stack.ada(randomUUID()),
    );
    expect(forged.status).toBe(403);
    const accepted = await stack.post(
      '/v1/universal-policy/delegations',
      delegate,
      stack.mailboxAdmin(randomUUID()),
    );
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    const decision = await evaluate(work.action);
    expect(decision['outcome']).toBe('allow');
    expect((decision['policySet'] as Json)['requirements']).toHaveLength(4);
    expect(decision['evaluations']).toHaveLength(4);
    expect(decision['subject']).toMatchObject({
      actorPrincipalId: work.agentPrincipalId,
      agentId: work.agentId,
      representedUserPrincipalId: stack.ids['ada'],
    });
    const revoked = await stack.post(
      '/v1/universal-policy/delegations',
      { ...delegate, active: false, expectedVersion: 1 },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(revoked.status).toBe(200);
    const denied = await stack.post(
      '/v1/universal-policy/evaluations',
      { contractVersion, actionId: work.action['actionId'] },
      stack.approver(randomUUID()),
    );
    expect(denied.status).toBe(403);
    expect((await approve(work.action)).body['code']).toBe('permission_denied');
    expect(stack.provider.calls).toHaveLength(0);
    for (const rule of configured)
      await bind(rule.version, rule.scope, {
        ...rule.extra,
        expectedVersion: rule.binding['version'],
        active: false,
      });
  });

  it('creates each canonical review automatically and continues two exact successor generations without client wake', async () => {
    const work = await workerPolicyAction(stack);
    await target(work.action);
    const first = await publish('organization', 'required_review.v1', {
      reviewerPrincipalId: stack.ids['approver'],
      deadlineSeconds: 3600,
    });
    const b1 = await bind(first, 'organization');
    const second = await publish('organization', 'required_review.v1', {
      reviewerPrincipalId: stack.ids['cam'],
      deadlineSeconds: 3600,
    });
    const b2 = await bind(second, 'organization');
    let current = work.claim;
    let checkpointId = work.checkpointId;
    for (let step = 0; step < 2; step++) {
      const decision = await evaluate(work.action);
      expect(decision['outcome']).toBe('review');
      const pending = (decision['reviews'] as Json[]).find(
        (r) => r['status'] === 'pending' && r['decisionId'] !== null,
      )!;
      expect(pending).toBeDefined();
      const request = (
        await stack.ownerQuery(
          "SELECT *,encode(payload_sha256,'hex') AS payload_hex,encode(package_pins_sha256,'hex') AS pins_hex FROM core.human_decision_requests WHERE tenant_id=$1 AND request_id=$2",
          [stack.ids['tenantA'], pending['decisionId']],
        )
      ).rows[0]!;
      const parked = await stack.post(
        `/v1/worker/attempts/${current.attemptId}/park`,
        { generation: current.generation, checkpointId },
        stack.workerAttempt(current.token, randomUUID()),
      );
      expect(parked.status, JSON.stringify(parked.body)).toBe(200);
      expect(parked.body['waiting']).toBe(true);
      const headers =
        request['authorized_decider_id'] === stack.ids['approver']
          ? stack.approver(randomUUID())
          : stack.cam(randomUUID());
      const approved = await stack.post(
        `/v1/human-decisions/${String(request['request_id'])}/decide`,
        {
          decision: 'approve',
          operationId: request['operation_id'],
          payloadSha256: request['payload_hex'],
          agentVersionId: request['agent_version_id'],
          packagePinsSha256: request['pins_hex'],
        },
        headers,
      );
      expect(approved.status, JSON.stringify(approved.body)).toBe(200);
      await stack.restartCoordinator();
      await stack.publishPending();
      const next = (
        await stack.ownerQuery(
          "SELECT work.work_item_id,dispatch.dispatch_id FROM core.work_items work JOIN core.queue_dispatches dispatch USING(tenant_id,work_item_id) WHERE work.tenant_id=$1 AND work.supersedes_work_item_id=$2 AND work.lifecycle='queued'",
          [stack.ids['tenantA'], current.workItemId],
        )
      ).rows;
      expect(next).toHaveLength(1);
      current = (await claimAndParse(stack, String(next[0]!['dispatch_id']), randomUUID()))
        .resource;
      const execution = await stack.post(
        `/v1/worker/attempts/${current.attemptId}/executions`,
        { generation: current.generation },
        stack.workerAttempt(current.token, randomUUID()),
      );
      expect(execution.status).toBe(201);
      checkpointId = (
        await workerPolicyCheckpoint(
          stack,
          current.attemptId,
          current.generation,
          current.token,
          String(execution.body['executionId']),
        )
      )['checkpointId'];
    }
    const allowed = await evaluate(work.action);
    expect(allowed['outcome']).toBe('allow');
    expect((allowed['reviews'] as Json[]).every((r) => r['status'] === 'approved')).toBe(true);
    expect((await approve(work.action)).status).toBe(200);
    expect(stack.provider.calls).toHaveLength(0);
    await bind(first, 'organization', { expectedVersion: b1['version'], active: false });
    await bind(second, 'organization', { expectedVersion: b2['version'], active: false });
  }, 120000);

  it('requires current run controller authority for self-delegation, including after revocation', async () => {
    const work = await workerPolicyAction(stack);
    const run = (
      await stack.ownerQuery(
        'SELECT run_id FROM core.executions WHERE tenant_id=$1 AND execution_id=$2',
        [stack.ids['tenantA'], work.executionId],
      )
    ).rows[0]!['run_id'];
    const body = {
      contractVersion,
      executionId: work.executionId,
      representedUserPrincipalId: stack.ids['cam'],
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
      active: true,
      expectedVersion: 0,
    };
    expect((await stack.get(`/v1/runs/${String(run)}`, stack.cam(randomUUID()))).status).toBe(404);
    const unrelated = await stack.post(
      '/v1/universal-policy/delegations',
      body,
      stack.cam(randomUUID()),
    );
    expect(unrelated.status).toBe(404);
    const owner = await stack.post(
      '/v1/universal-policy/delegations',
      { ...body, representedUserPrincipalId: stack.ids['ada'] },
      stack.ada(randomUUID()),
    );
    expect(owner.status, JSON.stringify(owner.body)).toBe(200);
    const controlled = await workerPolicyAction(stack);
    const controlledRun = (
      await stack.ownerQuery(
        'SELECT run_id FROM core.executions WHERE tenant_id=$1 AND execution_id=$2',
        [stack.ids['tenantA'], controlled.executionId],
      )
    ).rows[0]!['run_id'];
    const grant = await stack.post(
      `/v1/runs/${String(controlledRun)}/grants`,
      { principalId: stack.ids['cam'], permissions: ['run.read', 'run.grant'] },
      stack.ada(randomUUID()),
    );
    expect(grant.status, JSON.stringify(grant.body)).toBe(201);
    const delegated = await stack.post(
      '/v1/universal-policy/delegations',
      { ...body, executionId: controlled.executionId },
      stack.cam(randomUUID()),
    );
    expect(delegated.status, JSON.stringify(delegated.body)).toBe(200);
    const revoked = await stack.post(
      `/v1/runs/${String(controlledRun)}/grants/${String(grant.body['grantId'])}/revoke`,
      {},
      stack.ada(randomUUID()),
    );
    expect(revoked.status).toBe(200);
    const stale = await stack.post(
      '/v1/universal-policy/delegations',
      { ...body, executionId: controlled.executionId, expectedVersion: 1 },
      stack.cam(randomUUID()),
    );
    expect(stale.status).toBe(404);
    const preflight = await stack.post(
      '/v1/universal-policy/evaluations',
      { contractVersion, actionId: controlled.action['actionId'] },
      stack.approver(randomUUID()),
    );
    expect(preflight.status).toBe(403);
    expect(preflight.body['code']).toBe('permission_denied');
    expect(stack.provider.calls).toHaveLength(0);
  });
});
