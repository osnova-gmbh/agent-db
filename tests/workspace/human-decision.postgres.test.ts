import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prepareQueryInput } from './artifact-finalize-required.helpers.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';

describe('human decision continuation', () => {
  let stack: QueryWaitStack;

  beforeAll(async () => {
    stack = await startQueryWaitStack({
      project: 'agentdb-human-decision',
      port: 55463,
      adminPort: 18103,
    });
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability)
       VALUES($1::uuid,$2::uuid,$3::uuid,'human.decide')`,
      [stack.ids.tenantA, randomUUID(), stack.ids.ada],
    );
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability)
       VALUES($1::uuid,$2::uuid,$3::uuid,'human.decide')`,
      [stack.ids.tenantA, randomUUID(), stack.ids.approver],
    );
  }, 240_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  async function claimedDecision(prefix: string, expiresAt: string) {
    const opened = await stack.post('/v1/cases', { title: prefix }, stack.ada(`${prefix}-case`));
    expect(opened.status).toBe(201);
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Review' },
      stack.ada(`${prefix}-task`),
    );
    expect(task.status).toBe(201);
    const taskId = String(task.body['taskId']);
    const input = await prepareQueryInput(stack, { text: prefix }, `${prefix}-input`);
    const query = await stack.post(
      '/v1/queries',
      { caseId, taskId, input },
      stack.ada(`${prefix}-query`),
    );
    expect(query.status).toBe(202);
    const dispatch = await stack.ownerQuery(
      `SELECT d.dispatch_id FROM core.work_items w
       JOIN core.queue_dispatches d ON d.work_item_id=w.work_item_id
       WHERE w.run_id=$1::uuid`,
      [query.body['runId']],
    );
    await stack.publishPending();
    const claim = await stack.withOnlyFixtureDispatch(
      String(dispatch.rows[0]?.['dispatch_id']),
      () => stack.post('/v1/worker/claims', {}, stack.worker('worker-1', `${prefix}-claim`)),
    );
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    const attemptId = String(claim.body['attemptId']);
    const generation = Number(claim.body['generation']);
    const token = String(claim.body['token']);
    const execution = await stack.post(
      `/v1/worker/attempts/${attemptId}/executions`,
      { generation },
      stack.workerAttempt(token, `${prefix}-execution`),
    );
    expect(execution.status).toBe(201);
    const checkpoint = await stack.post(
      `/v1/worker/executions/${String(execution.body['executionId'])}/checkpoints`,
      {
        generation,
        payload: {
          format: 'agentdb.checkpoint.v2',
          cursor: { kind: 'deterministic', value: prefix },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          resumeFormat: 'agentdb.checkpoint.v2',
        },
      },
      stack.workerAttempt(token, `${prefix}-checkpoint`),
    );
    expect(checkpoint.status).toBe(201);
    const payloadSha256 = 'b'.repeat(64);
    const requested = await stack.post(
      `/v1/worker/attempts/${attemptId}/human-decisions`,
      {
        generation,
        operationId: 'review.approve',
        payloadSha256,
        authorizedDeciderId: stack.ids.ada,
        expiresAt,
      },
      stack.workerAttempt(token, `${prefix}-request`),
    );
    expect(requested.status, JSON.stringify(requested.body)).toBe(201);
    const decision = {
      operationId: 'review.approve',
      payloadSha256,
      agentVersionId: requested.body['agentVersionId'],
      packagePinsSha256: requested.body['packagePinsSha256'],
    };
    return {
      caseId,
      taskId,
      runId: String(query.body['runId']),
      attemptId,
      generation,
      token,
      checkpointId: checkpoint.body['checkpointId'],
      requestId: String(requested.body['requestId']),
      requested,
      decision,
    };
  }

  async function parkDecision(work: Awaited<ReturnType<typeof claimedDecision>>, prefix: string) {
    const parked = await stack.post(
      `/v1/worker/attempts/${work.attemptId}/park`,
      { generation: work.generation, checkpointId: work.checkpointId },
      stack.workerAttempt(work.token, `${prefix}-park`),
    );
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    expect(parked.body['waiting']).toBe(true);
  }

  it('records approval before park and creates exactly one fenced continuation', async () => {
    const opened = await stack.post('/v1/cases', { title: 'Decision case' }, stack.ada('hd-case'));
    expect(opened.status).toBe(201);
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Review' },
      stack.ada('hd-task'),
    );
    expect(task.status).toBe(201);
    const taskId = String(task.body['taskId']);
    const input = await prepareQueryInput(stack, { text: 'review this' }, 'hd-input');
    const query = await stack.post('/v1/queries', { caseId, taskId, input }, stack.ada('hd-query'));
    expect(query.status).toBe(202);
    const work = await stack.ownerQuery(
      `SELECT w.work_item_id,d.dispatch_id FROM core.work_items w
       JOIN core.queue_dispatches d ON d.work_item_id=w.work_item_id
       WHERE w.run_id=$1::uuid`,
      [query.body['runId']],
    );
    const dispatchId = String(work.rows[0]?.['dispatch_id']);
    await stack.publishPending();
    const claim = await stack.withOnlyFixtureDispatch(dispatchId, () =>
      stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'hd-claim')),
    );
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    const attemptId = String(claim.body['attemptId']);
    const generation = Number(claim.body['generation']);
    const token = String(claim.body['token']);
    const execution = await stack.post(
      `/v1/worker/attempts/${attemptId}/executions`,
      { generation },
      stack.workerAttempt(token, 'hd-execution'),
    );
    expect(execution.status, JSON.stringify(execution.body)).toBe(201);
    const checkpoint = await stack.post(
      `/v1/worker/executions/${String(execution.body['executionId'])}/checkpoints`,
      {
        generation,
        payload: {
          format: 'agentdb.checkpoint.v2',
          cursor: { kind: 'deterministic', value: 'before-decision' },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          resumeFormat: 'agentdb.checkpoint.v2',
        },
      },
      stack.workerAttempt(token, 'hd-checkpoint'),
    );
    expect(checkpoint.status, JSON.stringify(checkpoint.body)).toBe(201);
    const payloadSha256 = 'a'.repeat(64);
    const requested = await stack.post(
      `/v1/worker/attempts/${attemptId}/human-decisions`,
      {
        generation,
        operationId: 'review.approve',
        payloadSha256,
        authorizedDeciderId: stack.ids.ada,
        expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
      },
      stack.workerAttempt(token, 'hd-request'),
    );
    expect(requested.status, JSON.stringify(requested.body)).toBe(201);
    expect(requested.body['state']).toBe('pending');
    const requestId = String(requested.body['requestId']);
    const decision = {
      decision: 'approve',
      operationId: 'review.approve',
      payloadSha256,
      agentVersionId: requested.body['agentVersionId'],
      packagePinsSha256: requested.body['packagePinsSha256'],
    };
    const forbidden = await stack.post(
      `/v1/human-decisions/${requestId}/decide`,
      decision,
      stack.bev('hd-wrong-decider'),
    );
    expect(forbidden.status).toBe(404);
    const wrongPrincipal = await stack.post(
      `/v1/human-decisions/${requestId}/decide`,
      decision,
      stack.approver('hd-other-decider'),
    );
    expect(wrongPrincipal.status).toBe(403);
    const decided = await stack.post(
      `/v1/human-decisions/${requestId}/decide`,
      decision,
      stack.ada('hd-decide'),
    );
    expect(decided.status, JSON.stringify(decided.body)).toBe(200);
    expect(decided.body['state']).toBe('approved');
    const replay = await stack.post(
      `/v1/human-decisions/${requestId}/decide`,
      decision,
      stack.ada('hd-decide'),
    );
    expect(replay).toEqual(decided);
    const receipt = await stack.ownerQuery(
      `SELECT decision, encode(payload_sha256,'hex') AS payload_sha256,
         decider_id, agent_version_id, encode(package_pins_sha256,'hex') AS package_pins_sha256
       FROM core.human_decision_receipts WHERE request_id=$1::uuid`,
      [requestId],
    );
    expect(receipt.rows[0]).toMatchObject({
      decision: 'approve',
      payload_sha256: payloadSha256,
      decider_id: stack.ids.ada,
      agent_version_id: requested.body['agentVersionId'],
      package_pins_sha256: requested.body['packagePinsSha256'],
    });
    const receiptMatch = await stack.ownerQuery(
      `SELECT receipt.decision='approve' AND
         receipt.payload_sha256=request.payload_sha256 AND
         receipt.agent_version_id=request.agent_version_id AND
         receipt.package_pins_sha256=request.package_pins_sha256 AND
         receipt.decider_id=request.authorized_decider_id AS matches
       FROM core.human_decision_requests request
       JOIN core.human_decision_receipts receipt USING (tenant_id,request_id)
       WHERE request.request_id=$1::uuid`,
      [requestId],
    );
    expect(receiptMatch.rows[0]?.['matches']).toBe(true);
    const parked = await stack.post(
      `/v1/worker/attempts/${attemptId}/park`,
      { generation, checkpointId: checkpoint.body['checkpointId'] },
      stack.workerAttempt(token, 'hd-park'),
    );
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    const resumed = await stack.post(
      `/v1/human-decisions/${requestId}/wake`,
      {},
      stack.ada('hd-wake'),
    );
    expect(resumed.status, JSON.stringify(resumed.body)).toBe(200);
    expect(resumed.body['state']).toBe('continued');
    const duplicate = await stack.post(
      `/v1/human-decisions/${requestId}/wake`,
      {},
      stack.ada('hd-wake-duplicate'),
    );
    expect(duplicate.body['successorDispatchId']).toBe(resumed.body['successorDispatchId']);
    const persisted = await stack.ownerQuery(
      `SELECT r.state,w.lifecycle AS original_lifecycle,
        (SELECT count(*)::int FROM core.work_items successor
         WHERE successor.work_item_id=r.successor_work_item_id) AS successors,
        (SELECT lifecycle FROM core.waits WHERE wait_id=r.wait_id) AS wait_lifecycle,
        (SELECT lifecycle FROM core.attention_items WHERE attention_id=r.attention_id) AS attention_lifecycle
       FROM core.human_decision_requests r
       JOIN core.work_items w ON w.work_item_id=r.work_item_id
       WHERE r.request_id=$1::uuid`,
      [requestId],
    );
    expect(persisted.rows[0]).toMatchObject({
      state: 'continued',
      successors: 1,
      wait_lifecycle: 'satisfied',
      attention_lifecycle: 'resolved',
    });
  }, 120_000);

  it('rejects altered pins and closes a parked decision without a successor', async () => {
    const work = await claimedDecision(
      'hd-reject',
      new Date(Date.now() + 60 * 60_000).toISOString(),
    );
    const badPayload = await stack.post(
      `/v1/human-decisions/${work.requestId}/decide`,
      { ...work.decision, decision: 'approve', payloadSha256: 'f'.repeat(64) },
      stack.ada('hd-reject-bad-payload'),
    );
    expect(badPayload.status).toBe(409);
    const badVersion = await stack.post(
      `/v1/human-decisions/${work.requestId}/decide`,
      { ...work.decision, decision: 'approve', agentVersionId: randomUUID() },
      stack.ada('hd-reject-bad-version'),
    );
    expect(badVersion.status).toBe(409);
    await parkDecision(work, 'hd-reject');
    const rejected = await stack.post(
      `/v1/human-decisions/${work.requestId}/decide`,
      { ...work.decision, decision: 'reject' },
      stack.ada('hd-reject-decision'),
    );
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
    expect(rejected.body['state']).toBe('rejected');
    const alteredKey = await stack.post(
      `/v1/human-decisions/${work.requestId}/decide`,
      { ...work.decision, decision: 'reject' },
      stack.ada('hd-reject-other-key'),
    );
    expect(alteredKey.status).toBe(409);
    const wake = await stack.post(
      `/v1/human-decisions/${work.requestId}/wake`,
      {},
      stack.ada('hd-reject-wake'),
    );
    expect(wake.body['state']).toBe('rejected');
    const state = await stack.ownerQuery(
      `SELECT w.lifecycle, wait.lifecycle AS wait_lifecycle,
         (SELECT count(*)::int FROM core.work_items successor
          WHERE successor.work_item_id=r.successor_work_item_id) AS successors
       FROM core.human_decision_requests r
       JOIN core.work_items w ON w.work_item_id=r.work_item_id
       JOIN core.waits wait ON wait.wait_id=r.wait_id
       WHERE r.request_id=$1::uuid`,
      [work.requestId],
    );
    expect(state.rows[0]).toMatchObject({
      lifecycle: 'dead',
      wait_lifecycle: 'cancelled',
      successors: 0,
    });
  }, 120_000);

  it('does not treat a module-scoped human.decide grant as decision authority', async () => {
    const work = await claimedDecision(
      'hd-scoped-grant',
      new Date(Date.now() + 60 * 60_000).toISOString(),
    );
    await stack.ownerQuery(
      `UPDATE core.capability_grants SET scope='{"moduleKey":"test.module"}'::jsonb
       WHERE tenant_id=$1::uuid AND principal_id=$2::uuid
         AND capability='human.decide' AND revoked_at IS NULL`,
      [stack.ids.tenantA, stack.ids.ada],
    );
    try {
      const scopedOnly = await stack.ownerQuery(
        'SELECT core.human_decider_authorized($1::uuid,$2::uuid) AS authorized',
        [stack.ids.tenantA, stack.ids.ada],
      );
      expect(scopedOnly.rows[0]?.['authorized']).toBe(false);
      const request = await stack.post(
        `/v1/worker/attempts/${work.attemptId}/human-decisions`,
        {
          generation: work.generation,
          operationId: work.decision.operationId,
          payloadSha256: work.decision.payloadSha256,
          authorizedDeciderId: stack.ids.ada,
          expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
        },
        stack.workerAttempt(work.token, 'hd-scoped-grant-request-denied'),
      );
      expect(request.status, JSON.stringify(request.body)).toBe(403);
      const decided = await stack.post(
        `/v1/human-decisions/${work.requestId}/decide`,
        { ...work.decision, decision: 'approve' },
        stack.ada('hd-scoped-grant-decide'),
      );
      expect(decided.status, JSON.stringify(decided.body)).toBe(403);
      const wake = await stack.post(
        `/v1/human-decisions/${work.requestId}/wake`,
        {},
        stack.ada('hd-scoped-grant-wake'),
      );
      expect(wake.status, JSON.stringify(wake.body)).toBe(403);
      const receipt = await stack.ownerQuery(
        'SELECT count(*)::int AS n FROM core.human_decision_receipts WHERE request_id=$1::uuid',
        [work.requestId],
      );
      expect(receipt.rows[0]?.['n']).toBe(0);
    } finally {
      await stack.ownerQuery(
        `UPDATE core.capability_grants SET scope='{}'::jsonb
         WHERE tenant_id=$1::uuid AND principal_id=$2::uuid
           AND capability='human.decide' AND revoked_at IS NULL`,
        [stack.ids.tenantA, stack.ids.ada],
      );
    }
  }, 120_000);

  it('keeps an approved receipt durable until another mandatory wait resolves', async () => {
    const work = await claimedDecision(
      'hd-other-wait',
      new Date(Date.now() + 60 * 60_000).toISOString(),
    );
    const otherWait = await stack.post(
      `/v1/cases/${work.caseId}/waits`,
      {
        kind: 'time',
        dueAt: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
        mandatory: true,
        taskId: work.taskId,
      },
      stack.ada('hd-other-wait-create'),
    );
    expect(otherWait.status, JSON.stringify(otherWait.body)).toBe(201);
    await parkDecision(work, 'hd-other-wait');
    const approved = await stack.post(
      `/v1/human-decisions/${work.requestId}/decide`,
      { ...work.decision, decision: 'approve' },
      stack.ada('hd-other-wait-decide'),
    );
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body['state']).toBe('approved');
    const pending = await stack.ownerQuery(
      `SELECT r.state,
        (SELECT count(*)::int FROM core.human_decision_receipts receipt
          WHERE receipt.request_id=r.request_id) AS receipts,
        (SELECT lifecycle FROM core.waits WHERE wait_id=r.wait_id) AS decision_wait,
        (SELECT lifecycle FROM core.attention_items WHERE attention_id=r.attention_id) AS attention,
        (SELECT count(*)::int FROM core.work_items successor
          WHERE successor.work_item_id=r.successor_work_item_id) AS successors
       FROM core.human_decision_requests r WHERE r.request_id=$1::uuid`,
      [work.requestId],
    );
    expect(pending.rows[0]).toMatchObject({
      state: 'approved',
      receipts: 1,
      decision_wait: 'satisfied',
      attention: 'resolved',
      successors: 0,
    });
    await stack.restartApi();
    const stillWaiting = await stack.post(
      `/v1/human-decisions/${work.requestId}/wake`,
      {},
      stack.ada('hd-other-wait-early-wake'),
    );
    expect(stillWaiting.status, JSON.stringify(stillWaiting.body)).toBe(200);
    expect(stillWaiting.body['state']).toBe('approved');
    const satisfied = await stack.post(
      `/v1/waits/${String(otherWait.body['waitId'])}/satisfy`,
      {},
      stack.ada('hd-other-wait-satisfy'),
    );
    expect(satisfied.status, JSON.stringify(satisfied.body)).toBe(200);
    const continued = await stack.post(
      `/v1/human-decisions/${work.requestId}/wake`,
      {},
      stack.ada('hd-other-wait-final-wake'),
    );
    expect(continued.status, JSON.stringify(continued.body)).toBe(200);
    expect(continued.body['state']).toBe('continued');
    const duplicate = await stack.post(
      `/v1/human-decisions/${work.requestId}/wake`,
      {},
      stack.ada('hd-other-wait-duplicate-wake'),
    );
    expect(duplicate.status, JSON.stringify(duplicate.body)).toBe(200);
    expect(duplicate.body['successorDispatchId']).toBe(continued.body['successorDispatchId']);
  }, 120_000);

  it('does not revive a cancelled parent and expires a parked request', async () => {
    const cancelled = await claimedDecision(
      'hd-cancel',
      new Date(Date.now() + 60 * 60_000).toISOString(),
    );
    await parkDecision(cancelled, 'hd-cancel');
    const currentRun = await stack.get(`/v1/runs/${cancelled.runId}`, stack.ada('hd-cancel-read'));
    expect(currentRun.status).toBe(200);
    const cancelledRun = await stack.post(
      `/v1/runs/${cancelled.runId}/cancel`,
      { expectedVersion: currentRun.body['version'] },
      stack.ada('hd-cancel-parent'),
    );
    expect(cancelledRun.status, JSON.stringify(cancelledRun.body)).toBe(200);
    const denied = await stack.post(
      `/v1/human-decisions/${cancelled.requestId}/decide`,
      { ...cancelled.decision, decision: 'approve' },
      stack.ada('hd-cancel-late'),
    );
    expect(denied.status).toBe(409);
    const cancelledState = await stack.ownerQuery(
      `SELECT count(*)::int AS successors FROM core.work_items successor
       JOIN core.human_decision_requests r
         ON successor.work_item_id=r.successor_work_item_id
       WHERE r.request_id=$1::uuid`,
      [cancelled.requestId],
    );
    expect(cancelledState.rows[0]?.['successors']).toBe(0);

    const expiryAt = new Date(Date.now() + 60_000).toISOString();
    const expired = await claimedDecision('hd-expire', expiryAt);
    await parkDecision(expired, 'hd-expire');
    await stack.ownerQuery('SELECT core.set_test_clock($1::timestamptz)', [
      new Date(Date.parse(expiryAt) + 1_000).toISOString(),
    ]);
    const expiredWake = await stack.post(
      `/v1/human-decisions/${expired.requestId}/wake`,
      {},
      stack.ada('hd-expire-wake'),
    );
    expect(expiredWake.status, JSON.stringify(expiredWake.body)).toBe(200);
    expect(expiredWake.body['state']).toBe('expired');
    const lateApproval = await stack.post(
      `/v1/human-decisions/${expired.requestId}/decide`,
      { ...expired.decision, decision: 'approve' },
      stack.ada('hd-expire-late'),
    );
    expect(lateApproval.status).toBe(409);
  }, 120_000);
});
