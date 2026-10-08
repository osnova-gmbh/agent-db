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

  async function claimedDecision(
    prefix: string,
    expiresAt: string,
    options: { runOnly?: boolean; deciderId?: string } = {},
  ) {
    let caseId = '';
    let taskId = '';
    if (!options.runOnly) {
      const opened = await stack.post('/v1/cases', { title: prefix }, stack.ada(`${prefix}-case`));
      expect(opened.status).toBe(201);
      caseId = String(opened.body['caseId']);
      const task = await stack.post(
        `/v1/cases/${caseId}/tasks`,
        { title: 'Review' },
        stack.ada(`${prefix}-task`),
      );
      expect(task.status).toBe(201);
      taskId = String(task.body['taskId']);
    }
    const input = await prepareQueryInput(stack, { text: prefix }, `${prefix}-input`);
    const query = await stack.post(
      '/v1/queries',
      options.runOnly ? { input } : { caseId, taskId, input },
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
        authorizedDeciderId: options.deciderId ?? stack.ids.ada,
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
      dispatchId: String(dispatch.rows[0]?.['dispatch_id']),
      workItemId: String(requested.body['workItemId']),
      expiresAt,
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

  async function readDecisionState(requestId: string) {
    const state = await stack.ownerQuery(
      `SELECT request.state,work.lifecycle AS work_lifecycle,
              wait.lifecycle AS wait_lifecycle,
              attention.lifecycle AS attention_lifecycle,
              run.lifecycle AS run_lifecycle,task.lifecycle AS task_lifecycle,
              case_row.lifecycle AS case_lifecycle,
              (SELECT count(*)::int FROM core.work_items successor
                WHERE successor.work_item_id=request.successor_work_item_id) AS successors
         FROM core.human_decision_requests request
         JOIN core.work_items work ON work.work_item_id=request.work_item_id
         JOIN core.waits wait ON wait.wait_id=request.wait_id
         JOIN core.attention_items attention ON attention.attention_id=request.attention_id
         JOIN core.runs run ON run.run_id=request.run_id
         LEFT JOIN core.tasks task ON task.task_id=request.task_id
         LEFT JOIN core.cases case_row ON case_row.case_id=request.case_id
        WHERE request.request_id=$1::uuid`,
      [requestId],
    );
    return state.rows[0] ?? {};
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
    const badPins = await stack.post(
      `/v1/human-decisions/${work.requestId}/decide`,
      { ...work.decision, decision: 'approve', packagePinsSha256: 'f'.repeat(64) },
      stack.ada('hd-reject-bad-pins'),
    );
    expect(badPins.status).toBe(409);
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
         r_run.lifecycle AS run_lifecycle,t.lifecycle AS task_lifecycle,
         c.lifecycle AS case_lifecycle,
         attention.lifecycle AS attention_lifecycle,
         (SELECT count(*)::int FROM core.work_items successor
          WHERE successor.work_item_id=r.successor_work_item_id) AS successors
       FROM core.human_decision_requests r
       JOIN core.work_items w ON w.work_item_id=r.work_item_id
       JOIN core.waits wait ON wait.wait_id=r.wait_id
       JOIN core.attention_items attention ON attention.attention_id=r.attention_id
       JOIN core.runs r_run ON r_run.run_id=r.run_id
       JOIN core.tasks t ON t.task_id=r.task_id
       JOIN core.cases c ON c.case_id=r.case_id
       WHERE r.request_id=$1::uuid`,
      [work.requestId],
    );
    expect(state.rows[0]).toMatchObject({
      lifecycle: 'dead',
      wait_lifecycle: 'cancelled',
      attention_lifecycle: 'resolved',
      run_lifecycle: 'failed',
      task_lifecycle: 'failed',
      case_lifecycle: 'open',
      successors: 0,
    });
  }, 120_000);

  it('requires a replacement delivery to reassert the same approved request before parking', async () => {
    const work = await claimedDecision(
      'hd-reclaim',
      new Date(Date.now() + 60 * 60_000).toISOString(),
    );
    await stack.ownerQuery(
      `UPDATE pgboss.job job SET retry_limit=2
       FROM core.work_attempts attempt
       WHERE attempt.attempt_id=$1::uuid AND job.id=attempt.pgboss_job_id`,
      [work.attemptId],
    );
    await stack.expireFixtureAttempt(work.attemptId);
    const retry = await stack.ownerQuery(
      `SELECT j.state,j.retry_count,j.retry_limit,j.expire_seconds,
              j.heartbeat_seconds,j.heartbeat_on,j.started_on,
              a.pgboss_retry_count,a.pgboss_job_id,a.lifecycle AS attempt_lifecycle,
              w.lifecycle AS work_lifecycle,
              w.generation,t.lifecycle AS task_lifecycle,c.lifecycle AS case_lifecycle
         FROM core.work_attempts a
         JOIN pgboss.job j ON j.id=a.pgboss_job_id
         JOIN core.work_items w ON w.work_item_id=a.work_item_id
         LEFT JOIN core.tasks t ON t.task_id=w.task_id
         LEFT JOIN core.cases c ON c.case_id=w.case_id
        WHERE a.attempt_id=$1::uuid`,
      [work.attemptId],
    );
    expect(retry.rows[0]).toMatchObject({ state: 'retry', retry_count: 0, retry_limit: 2 });
    const replacement = await stack.withOnlyFixtureDispatch(work.dispatchId, () =>
      stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'hd-reclaim-replacement-claim')),
    );
    expect(replacement.status, JSON.stringify(replacement.body)).toBe(201);
    const nextAttempt = String(replacement.body['attemptId']);
    const nextToken = String(replacement.body['token']);
    const nextGeneration = Number(replacement.body['generation']);
    expect(nextAttempt).not.toBe(work.attemptId);
    expect(nextGeneration).toBeGreaterThan(work.generation);
    const stale = await stack.post(
      `/v1/worker/attempts/${work.attemptId}/human-decisions`,
      {
        generation: work.generation,
        operationId: work.decision.operationId,
        payloadSha256: work.decision.payloadSha256,
        authorizedDeciderId: stack.ids.ada,
        expiresAt: work.expiresAt,
      },
      stack.workerAttempt(work.token, 'hd-reclaim-stale'),
    );
    expect([401, 409]).toContain(stale.status);
    const execution = await stack.post(
      `/v1/worker/attempts/${nextAttempt}/executions`,
      { generation: nextGeneration },
      stack.workerAttempt(nextToken, 'hd-reclaim-execution'),
    );
    expect(execution.status, JSON.stringify(execution.body)).toBe(201);
    const checkpoint = await stack.post(
      `/v1/worker/executions/${String(execution.body['executionId'])}/checkpoints`,
      {
        generation: nextGeneration,
        payload: {
          format: 'agentdb.checkpoint.v2',
          cursor: { kind: 'deterministic', value: 'hd-reclaim' },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          resumeFormat: 'agentdb.checkpoint.v2',
        },
      },
      stack.workerAttempt(nextToken, 'hd-reclaim-checkpoint'),
    );
    expect(checkpoint.status, JSON.stringify(checkpoint.body)).toBe(201);
    const earlyPark = await stack.post(
      `/v1/worker/attempts/${nextAttempt}/park`,
      { generation: nextGeneration, checkpointId: checkpoint.body['checkpointId'] },
      stack.workerAttempt(nextToken, 'hd-reclaim-early-park'),
    );
    expect(earlyPark.status).toBe(409);
    const approved = await stack.post(
      `/v1/human-decisions/${work.requestId}/decide`,
      { ...work.decision, decision: 'approve' },
      stack.ada('hd-reclaim-approve'),
    );
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body['state']).toBe('approved');
    const requestBody = {
      generation: nextGeneration,
      operationId: work.decision.operationId,
      payloadSha256: work.decision.payloadSha256,
      authorizedDeciderId: stack.ids.ada,
      expiresAt: work.expiresAt,
    };
    const altered = await stack.post(
      `/v1/worker/attempts/${nextAttempt}/human-decisions`,
      { ...requestBody, payloadSha256: 'f'.repeat(64) },
      stack.workerAttempt(nextToken, 'hd-reclaim-altered'),
    );
    expect(altered.status).toBe(409);
    const alteredDecider = await stack.post(
      `/v1/worker/attempts/${nextAttempt}/human-decisions`,
      { ...requestBody, authorizedDeciderId: stack.ids.approver },
      stack.workerAttempt(nextToken, 'hd-reclaim-altered-decider'),
    );
    expect(alteredDecider.status).toBe(409);
    const reasserted = await stack.post(
      `/v1/worker/attempts/${nextAttempt}/human-decisions`,
      requestBody,
      stack.workerAttempt(nextToken, 'hd-reclaim-new-request-key'),
    );
    expect(reasserted.status, JSON.stringify(reasserted.body)).toBe(201);
    expect(reasserted.body['requestId']).toBe(work.requestId);
    const exactRetry = await stack.post(
      `/v1/worker/attempts/${nextAttempt}/human-decisions`,
      requestBody,
      stack.workerAttempt(nextToken, 'hd-reclaim-new-request-key'),
    );
    expect(exactRetry.status).toBe(201);
    await expect(
      stack.ownerQuery(
        "UPDATE core.work_attempts SET lifecycle='succeeded' WHERE attempt_id=$1::uuid",
        [nextAttempt],
      ),
    ).rejects.toThrow();
    const parked = await stack.post(
      `/v1/worker/attempts/${nextAttempt}/park`,
      { generation: nextGeneration, checkpointId: checkpoint.body['checkpointId'] },
      stack.workerAttempt(nextToken, 'hd-reclaim-park'),
    );
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    expect(parked.body['humanDecision']).toMatchObject({
      requestId: work.requestId,
      state: 'continued',
    });
    const state = await stack.ownerQuery(
      `SELECT r.attempt_id,r.generation,r.continuation_attempt_id,
          r.continuation_generation,r.state,
          (SELECT count(*)::int FROM core.human_decision_receipts d
            WHERE d.request_id=r.request_id) AS receipts,
          (SELECT count(*)::int FROM core.work_items successor
            WHERE successor.work_item_id=r.successor_work_item_id) AS successors
       FROM core.human_decision_requests r WHERE r.request_id=$1::uuid`,
      [work.requestId],
    );
    expect(state.rows[0]).toMatchObject({
      attempt_id: work.attemptId,
      generation: work.generation,
      continuation_attempt_id: nextAttempt,
      continuation_generation: nextGeneration,
      state: 'continued',
      receipts: 1,
      successors: 1,
    });
  }, 120_000);

  it('parks and continues a run-only human decision', async () => {
    const work = await claimedDecision(
      'hd-run-only',
      new Date(Date.now() + 60 * 60_000).toISOString(),
      { runOnly: true },
    );
    await parkDecision(work, 'hd-run-only');
    const approved = await stack.post(
      `/v1/human-decisions/${work.requestId}/decide`,
      { ...work.decision, decision: 'approve' },
      stack.ada('hd-run-only-approve'),
    );
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body['state']).toBe('continued');
    const successor = await stack.ownerQuery(
      `SELECT successor.parent_shape,successor.run_id,successor.case_id,
              successor.task_id,successor.resume_checkpoint_id,
              successor.prior_execution_id
         FROM core.human_decision_requests request
         JOIN core.work_items successor
           ON successor.work_item_id=request.successor_work_item_id
        WHERE request.request_id=$1::uuid`,
      [work.requestId],
    );
    expect(successor.rows).toHaveLength(1);
    expect(successor.rows[0]).toMatchObject({
      parent_shape: 'run',
      run_id: work.runId,
      case_id: null,
      task_id: null,
      resume_checkpoint_id: work.checkpointId,
    });
    expect(successor.rows[0]?.['prior_execution_id']).toBeTruthy();
  }, 120_000);

  it('rejects retroactive processing binding to an unmanaged decision', async () => {
    const work = await claimedDecision(
      'hd-processing',
      new Date(Date.now() + 60 * 60_000).toISOString(),
    );
    const intakeId = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.case_intakes(tenant_id,intake_id,source,external_event_id,
         artifact_id,artifact_sha256,artifact_byte_length,artifact_media_type,
         artifact_classification,source_type)
       SELECT run.tenant_id,$2::uuid,'test',$3,artifact.artifact_id,
         artifact.sha256,artifact.byte_length,artifact.media_type,
         artifact.classification,'api.upload'
       FROM core.runs run JOIN core.artifacts artifact
         ON artifact.tenant_id=run.tenant_id
        AND artifact.artifact_id=run.input_artifact_id
       WHERE run.run_id=$1::uuid`,
      [work.runId, intakeId, `human-processing-${intakeId}`],
    );
    await stack.ownerQuery(
      `INSERT INTO core.processing_items(tenant_id,namespace,content_sha256,
         configuration_sha256,source_artifact_id,intake_id,run_id,
         work_item_id,dispatch_id,state,attempts)
       SELECT run.tenant_id,'test.human.decision',
         sha256(convert_to($2,'UTF8')),sha256(convert_to('config','UTF8')),
         run.input_artifact_id,$3::uuid,run.run_id,$4::uuid,$5::uuid,
         'processing',1
       FROM core.runs run WHERE run.run_id=$1::uuid`,
      [work.runId, intakeId, intakeId, work.workItemId, work.dispatchId],
    );
    const denied = await stack.post(
      `/v1/worker/attempts/${work.attemptId}/human-decisions`,
      {
        generation: work.generation,
        operationId: work.decision.operationId,
        payloadSha256: work.decision.payloadSha256,
        authorizedDeciderId: stack.ids.ada,
        expiresAt: work.expiresAt,
      },
      stack.workerAttempt(work.token, 'hd-processing-denied'),
    );
    expect(denied.status, JSON.stringify(denied.body)).toBe(409);
    expect(denied.body['code']).toBe('idempotency_conflict');
    const persisted = await stack.ownerQuery(
      `SELECT request.processing_id,processing.state
         FROM core.human_decision_requests request
         JOIN core.processing_items processing
           ON processing.tenant_id=request.tenant_id
          AND processing.work_item_id=request.work_item_id
        WHERE request.request_id=$1::uuid`,
      [work.requestId],
    );
    expect(persisted.rows[0]).toMatchObject({ processing_id: null, state: 'processing' });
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

  it('closes the decision wait and attention when the run is cancelled before park', async () => {
    const work = await claimedDecision(
      'hd-cancel-before-park',
      new Date(Date.now() + 60 * 60_000).toISOString(),
    );
    const currentRun = await stack.get(
      `/v1/runs/${work.runId}`,
      stack.ada('hd-cancel-before-park-read'),
    );
    expect(currentRun.status).toBe(200);
    const cancelled = await stack.post(
      `/v1/runs/${work.runId}/cancel`,
      { expectedVersion: currentRun.body['version'] },
      stack.ada('hd-cancel-before-park-cancel'),
    );
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(await readDecisionState(work.requestId)).toMatchObject({
      state: 'cancelled',
      work_lifecycle: 'settled',
      wait_lifecycle: 'cancelled',
      attention_lifecycle: 'resolved',
      run_lifecycle: 'cancelled',
      successors: 0,
    });
    const latePark = await stack.post(
      `/v1/worker/attempts/${work.attemptId}/park`,
      { generation: work.generation, checkpointId: work.checkpointId },
      stack.workerAttempt(work.token, 'hd-cancel-before-park-late-park'),
    );
    expect([401, 409]).toContain(latePark.status);
  }, 120_000);

  it('does not let an admin continue a decision already approved before expiry', async () => {
    const expiryAt = new Date(Date.now() + 60_000).toISOString();
    const work = await claimedDecision('hd-approved-expiry', expiryAt, {
      deciderId: stack.ids.approver,
    });
    const approved = await stack.post(
      `/v1/human-decisions/${work.requestId}/decide`,
      { ...work.decision, decision: 'approve' },
      stack.approver('hd-approved-expiry-decide'),
    );
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body['state']).toBe('approved');
    await stack.ownerQuery('SELECT core.set_test_clock($1::timestamptz)', [
      new Date(Date.parse(expiryAt) + 1_000).toISOString(),
    ]);
    try {
      const admin = await stack.post(
        `/v1/human-decisions/${work.requestId}/wake`,
        {},
        stack.mailboxAdmin('hd-approved-expiry-admin'),
      );
      expect(admin.status).toBe(403);
      expect(await readDecisionState(work.requestId)).toMatchObject({
        state: 'approved',
        wait_lifecycle: 'pending',
        attention_lifecycle: 'open',
        successors: 0,
      });
      const parked = await stack.post(
        `/v1/worker/attempts/${work.attemptId}/park`,
        { generation: work.generation, checkpointId: work.checkpointId },
        stack.workerAttempt(work.token, 'hd-approved-expiry-park'),
      );
      expect(parked.status, JSON.stringify(parked.body)).toBe(200);
      expect(parked.body['humanDecision']).toMatchObject({
        requestId: work.requestId,
        state: 'continued',
      });
    } finally {
      await stack.ownerQuery('SELECT core.set_test_clock(NULL::timestamptz)');
    }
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
    expect(await readDecisionState(cancelled.requestId)).toMatchObject({
      state: 'cancelled',
      work_lifecycle: 'settled',
      wait_lifecycle: 'cancelled',
      attention_lifecycle: 'resolved',
      run_lifecycle: 'cancelled',
      successors: 0,
    });

    const expiryAt = new Date(Date.now() + 60_000).toISOString();
    const expired = await claimedDecision('hd-expire', expiryAt, {
      deciderId: stack.ids.approver,
    });
    await parkDecision(expired, 'hd-expire');
    const earlyAdmin = await stack.post(
      `/v1/human-decisions/${expired.requestId}/wake`,
      {},
      stack.mailboxAdmin('hd-expire-early-admin'),
    );
    expect(earlyAdmin.status).toBe(403);
    await stack.ownerQuery('SELECT core.set_test_clock($1::timestamptz)', [
      new Date(Date.parse(expiryAt) + 1_000).toISOString(),
    ]);
    const expiredWake = await stack.post(
      `/v1/human-decisions/${expired.requestId}/wake`,
      {},
      stack.mailboxAdmin('hd-expire-wake'),
    );
    expect(expiredWake.status, JSON.stringify(expiredWake.body)).toBe(200);
    expect(expiredWake.body['state']).toBe('expired');
    expect(await readDecisionState(expired.requestId)).toMatchObject({
      state: 'expired',
      work_lifecycle: 'dead',
      wait_lifecycle: 'expired',
      attention_lifecycle: 'resolved',
      run_lifecycle: 'failed',
      task_lifecycle: 'failed',
      case_lifecycle: 'open',
      successors: 0,
    });
    const lateApproval = await stack.post(
      `/v1/human-decisions/${expired.requestId}/decide`,
      { ...expired.decision, decision: 'approve' },
      stack.approver('hd-expire-late'),
    );
    expect(lateApproval.status).toBe(409);
  }, 120_000);
});
