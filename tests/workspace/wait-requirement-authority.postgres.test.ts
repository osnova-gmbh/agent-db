import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  claimedWork,
  continuationFixture,
  successor,
  type ContinuationFixture,
  type ClaimedWork,
} from './wait-continuation.helpers.ts';

describe('durable requirement authority', () => {
  let fixture: ContinuationFixture;
  beforeAll(async () => {
    fixture = await continuationFixture();
  }, 300_000);
  afterEach(async () => {
    await fixture?.stack.ownerQuery('SELECT core.set_test_clock(NULL::timestamptz)');
  });
  afterAll(async () => {
    await fixture?.stop();
  }, 120_000);

  async function ensureReview(
    work: ClaimedWork,
    operation: string,
    expiresAt = new Date(Date.now() + 3_600_000).toISOString(),
  ) {
    const created = await fixture.command<{ request_id: string | null }>(
      `SELECT core.fixture_policy_review($1,$2,decode($3,'hex'),$4,$5) AS request_id`,
      [work.executionId, operation, 'a'.repeat(64), fixture.stack.ids.ada, expiresAt],
    );
    return created.rows[0]?.['request_id'] as string | null;
  }

  it('materializes canonical exact review and sequences another rule on the claimed successor', async () => {
    const work = await claimedWork(fixture, 'run_plus_task', 'server-review');
    const requestId = await ensureReview(work, 'up.first');
    expect(requestId).toBeTruthy();
    expect(await ensureReview(work, 'up.first')).toBe(requestId);
    expect(await ensureReview(work, 'up.second')).toBeNull();
    const request = await fixture.stack.ownerQuery(
      `SELECT * FROM core.human_decision_requests WHERE request_id=$1`,
      [requestId],
    );
    expect(request.rows[0]).toMatchObject({
      work_item_id: work.workItemId,
      continuation_attempt_id: work.attemptId,
      operation_id: 'up.first',
      state: 'pending',
    });
    await work.park();
    const decision = await fixture.stack.post(
      `/v1/human-decisions/${requestId}/decide`,
      {
        decision: 'approve',
        operationId: 'up.first',
        payloadSha256: 'a'.repeat(64),
        agentVersionId: request.rows[0]?.['agent_version_id'],
        packagePinsSha256: (request.rows[0]?.['package_pins_sha256'] as Buffer).toString('hex'),
      },
      fixture.stack.ada('server-review-approve'),
    );
    expect(decision.status, JSON.stringify(decision.body)).toBe(200);
    const rows = await successor(fixture, work);
    expect(rows).toHaveLength(1);
    const claim = await fixture.stack.withOnlyFixtureDispatch(
      String(rows[0]?.['dispatch_id']),
      () =>
        fixture.stack.post(
          '/v1/worker/claims',
          {},
          fixture.stack.worker('worker-2', 'server-review-successor'),
        ),
    );
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    const execution = await fixture.stack.post(
      `/v1/worker/attempts/${String(claim.body['attemptId'])}/executions`,
      { generation: claim.body['generation'] },
      fixture.stack.workerAttempt(
        String(claim.body['token']),
        'server-review-next-execution',
        'worker-2',
      ),
    );
    expect(execution.status).toBe(201);
    // The action still refers to its original immutable execution.
    const secondId = await ensureReview(work, 'up.second');
    expect(secondId).toBeTruthy();
    const second = await fixture.stack.ownerQuery(
      'SELECT work_item_id,continuation_attempt_id FROM core.human_decision_requests WHERE request_id=$1',
      [secondId],
    );
    expect(second.rows[0]).toMatchObject({
      work_item_id: rows[0]?.['work_item_id'],
      continuation_attempt_id: claim.body['attemptId'],
    });
  }, 120_000);

  it('expires an unanswered canonical review through its persisted timer without manufacturing approval', async () => {
    const work = await claimedWork(fixture, 'run_plus_task', 'review-deadline');
    const requestId = await ensureReview(
      work,
      'up.deadline',
      new Date(Date.now() + 2000).toISOString(),
    );
    await work.park();
    const timer = await fixture.stack.ownerQuery(
      `SELECT wait.wait_id FROM core.waits wait
      JOIN core.wait_requirements requirement USING(tenant_id,wait_id)
      WHERE requirement.predecessor_work_item_id=$1 AND wait.kind='time'`,
      [work.workItemId],
    );
    await fixture.due(String(timer.rows[0]?.['wait_id']));
    expect(await fixture.timer.releaseDue()).toBe(1);
    expect(await successor(fixture, work)).toHaveLength(0);
    const state = await fixture.stack.ownerQuery(
      `SELECT request.state,wait.lifecycle,attention.lifecycle AS attention
      FROM core.human_decision_requests request JOIN core.waits wait ON wait.wait_id=request.wait_id
      JOIN core.attention_items attention ON attention.attention_id=request.attention_id WHERE request.request_id=$1`,
      [requestId],
    );
    expect(state.rows[0]).toMatchObject({
      state: 'expired',
      lifecycle: 'expired',
      attention: 'resolved',
    });
  }, 120_000);

  it('persists an explicit escalation response instead of treating expiry as satisfaction', async () => {
    const work = await claimedWork(fixture, 'run_plus_task', 'selected-escalation');
    const waitId = await work.wait();
    const requirementId = randomUUID();
    await fixture.stack.ownerQuery(
      `SELECT core.register_wait_requirement($1,$2,$3,$4,'policy.deadline',decode($5,'hex'),
      '{"action":"escalate","reason":"selected explicit overdue response"}'::jsonb)`,
      [fixture.stack.ids.tenantA, requirementId, waitId, work.workItemId, 'f'.repeat(64)],
    );
    await work.park();
    await fixture.due(waitId);
    expect(await fixture.timer.releaseDue()).toBe(1);
    expect(await successor(fixture, work)).toHaveLength(0);
    const result = await fixture.stack.ownerQuery(
      `SELECT requirement.settlement,requirement.continuation,attention.reason,attention.lifecycle
      FROM core.wait_requirements requirement JOIN core.attention_items attention USING(tenant_id,attention_id) WHERE requirement.requirement_id=$1`,
      [requirementId],
    );
    expect(result.rows[0]).toMatchObject({
      settlement: 'expired',
      continuation: 'escalated',
      lifecycle: 'open',
      reason: 'selected explicit overdue response',
    });
  }, 120_000);

  it('holds an uncertain action across timer delivery and wakes automatically after authoritative reconciliation', async () => {
    const work = await claimedWork(fixture, 'run_plus_task', 'uncertain-action');
    await fixture.stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability)
      VALUES($1,$2,$3,'action.execute')`,
      [fixture.stack.ids.tenantA, randomUUID(), fixture.stack.ids.ada],
    );
    const prepared = await fixture.stack.post(
      '/v1/actions',
      {
        caseId: work.caseId,
        provider: 'test',
        credentialAccount: 'continuation-fixture',
        operation: 'succeed',
        idempotencyKey: 'uncertain-held-operation',
        inputSha256: 'c'.repeat(64),
      },
      fixture.stack.ada('uncertain-action-prepare'),
    );
    expect(prepared.status, JSON.stringify(prepared.body)).toBe(201);
    await fixture.stack.ownerQuery(
      "UPDATE core.actions SET lifecycle='reconciliation_required' WHERE action_id=$1",
      [prepared.body['actionId']],
    );
    const waitId = await work.wait();
    await work.park();
    await fixture.due(waitId);
    expect(await fixture.timer.releaseDue()).toBe(1);
    expect(await successor(fixture, work)).toHaveLength(0);
    // The same trusted command transaction binds the successor queue job.
    await fixture.command('SELECT core.fixture_resolve_action($1)', [prepared.body['actionId']]);
    const rows = await successor(fixture, work);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.['pgboss_job_id']).toBeTruthy();
  }, 120_000);

  it('continues one expired wait after real not-applied reconciliation authorizes a retry', async () => {
    const work = await claimedWork(fixture, 'run_plus_task', 'not-applied-action');
    await fixture.stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability) VALUES($1,gen_random_uuid(),$2,'action.execute')",
      [fixture.stack.ids.tenantA, fixture.stack.ids.ada],
    );
    const prepared = await fixture.stack.post(
      '/v1/actions',
      {
        caseId: work.caseId,
        provider: 'test',
        credentialAccount: 'not-applied-fixture',
        operation: 'succeed',
        idempotencyKey: randomUUID(),
        inputSha256: 'c'.repeat(64),
      },
      fixture.stack.ada(randomUUID()),
    );
    expect(prepared.status, JSON.stringify(prepared.body)).toBe(201);
    const actionId = prepared.body['actionId'];
    const queue = fixture.stack.actionQueue!;
    // Earlier fixture cases intentionally leave obsolete delivery intents.
    // A normal coordinator tick acknowledges one before fetching the next.
    let dispatched: Awaited<ReturnType<typeof queue.claim>>;
    for (let fetched = 0; fetched < 10 && !dispatched; fetched += 1) {
      dispatched = await queue.claim('dispatch');
    }
    expect(dispatched?.actionId).toBe(actionId);
    await queue.settle(dispatched!, 'dispatch', 'unknown');
    const waitId = await work.wait();
    await work.park();
    await fixture.due(waitId);
    expect(await fixture.timer.releaseDue()).toBe(1);
    expect(await successor(fixture, work)).toHaveLength(0);
    let reconciliation: Awaited<ReturnType<typeof queue.claim>>;
    for (let fetched = 0; fetched < 10 && !reconciliation; fetched += 1) {
      reconciliation = await queue.claim('reconcile');
    }
    expect(reconciliation?.actionId).toBe(actionId);
    await queue.settle(reconciliation!, 'reconcile', 'not_applied');
    expect(
      (
        await fixture.stack.ownerQuery('SELECT lifecycle FROM core.actions WHERE action_id=$1', [
          actionId,
        ])
      ).rows[0]!['lifecycle'],
    ).toBe('retry_authorized');
    const rows = await successor(fixture, work);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.['pgboss_job_id']).toBeTruthy();
    expect(await fixture.timer.releaseDue()).toBe(0);
    const requirements = await fixture.stack.ownerQuery(
      'SELECT settlement,continuation FROM core.wait_requirements WHERE wait_id=$1',
      [waitId],
    );
    expect(requirements.rows[0]).toMatchObject({
      settlement: 'expired',
      continuation: 'continued',
    });
  }, 120_000);
});
