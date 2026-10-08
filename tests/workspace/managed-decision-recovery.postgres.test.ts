import './existing-postgres.setup.ts';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';

describe('managed D11 decision recovery', () => {
  let stack: ClaimMaterializationStack;
  let fixture: ReturnType<typeof processingFixture>;

  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-managed-decision-recovery',
      port: 55552,
      adminPort: 18202,
    });
    fixture = processingFixture(stack);
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability)
       VALUES($1::uuid,$2::uuid,$3::uuid,'human.decide')`,
      [stack.ids.tenantA, randomUUID(), stack.ids.ada],
    );
  }, 240_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  async function claimedDecision(prefix: string, expiresAt = new Date(Date.now() + 3_600_000)) {
    const key = `${prefix}-${randomUUID()}`;
    const { item } = await fixture.admit(key);
    const claim = await fixture.claim(item, `${key}-claim`);
    const execution = await stack.post(
      `/v1/worker/attempts/${claim.attemptId}/executions`,
      { generation: claim.generation },
      stack.workerAttempt(claim.token, `${key}-execution`),
    );
    expect(execution.status, JSON.stringify(execution.body)).toBe(201);
    const executionId = String(execution.body['executionId']);
    const evidence = await stack.post(
      `/v1/worker/executions/${executionId}/artifacts`,
      {
        generation: claim.generation,
        mediaType: 'application/json',
        content: JSON.stringify({ key }),
      },
      stack.workerAttempt(claim.token, `${key}-evidence`),
    );
    expect(evidence.status, JSON.stringify(evidence.body)).toBe(201);
    const checkpoint = await stack.post(
      `/v1/worker/executions/${executionId}/checkpoints`,
      {
        generation: claim.generation,
        payload: {
          format: 'agentdb.checkpoint.v2',
          cursor: { kind: 'deterministic', value: key },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          resumeFormat: 'agentdb.checkpoint.v2',
        },
      },
      stack.workerAttempt(claim.token, `${key}-checkpoint`),
    );
    expect(checkpoint.status, JSON.stringify(checkpoint.body)).toBe(201);
    const requested = await stack.post(
      `/v1/worker/attempts/${claim.attemptId}/human-decisions`,
      {
        generation: claim.generation,
        operationId: 'review.approve',
        payloadSha256: 'b'.repeat(64),
        authorizedDeciderId: stack.ids.ada,
        expiresAt: expiresAt.toISOString(),
      },
      stack.workerAttempt(claim.token, `${key}-request`),
    );
    expect(requested.status, JSON.stringify(requested.body)).toBe(201);
    expect(requested.body['state']).toBe('pending');
    const requestId = String(requested.body['requestId']);
    const bound = await stack.ownerQuery(
      `SELECT processing_id,work_item_id,continuation_attempt_id
         FROM core.human_decision_requests WHERE request_id=$1::uuid`,
      [requestId],
    );
    expect(bound.rows[0]).toMatchObject({
      processing_id: item['processingId'],
      work_item_id: item['workItemId'],
      continuation_attempt_id: claim.attemptId,
    });
    return {
      key,
      item,
      claim,
      executionId,
      evidenceId: String(evidence.body['artifactId']),
      checkpointId: String(checkpoint.body['checkpointId']),
      requestId,
      expiresAt: expiresAt.toISOString(),
      decision: {
        operationId: 'review.approve',
        payloadSha256: 'b'.repeat(64),
        agentVersionId: requested.body['agentVersionId'],
        packagePinsSha256: requested.body['packagePinsSha256'],
      },
    };
  }

  async function processing(processingId: unknown, key: string) {
    const response = await stack.get(`/v1/processing-items/${processingId}`, stack.ada(key));
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body;
  }

  async function park(work: Awaited<ReturnType<typeof claimedDecision>>) {
    const parked = await stack.post(
      `/v1/worker/attempts/${work.claim.attemptId}/park`,
      { generation: work.claim.generation, checkpointId: work.checkpointId },
      stack.workerAttempt(work.claim.token, `${work.key}-park`),
    );
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    expect(parked.body['waiting']).toBe(true);
    return parked.body;
  }

  async function decide(
    work: Awaited<ReturnType<typeof claimedDecision>>,
    decision: 'approve' | 'reject',
  ) {
    const response = await stack.post(
      `/v1/human-decisions/${work.requestId}/decide`,
      { ...work.decision, decision },
      stack.ada(`${work.key}-${decision}`),
    );
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body;
  }

  async function assertNoSuccessor(requestId: string) {
    const row = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.work_items work
        JOIN core.human_decision_requests request
          ON request.tenant_id=work.tenant_id
         AND request.successor_work_item_id=work.work_item_id
        WHERE request.request_id=$1::uuid`,
      [requestId],
    );
    expect(row.rows[0]?.['n']).toBe(0);
  }

  it('pauses the processing identity, approves one successor, then settles its claim', async () => {
    const work = await claimedDecision('managed-approve');
    await park(work);
    const paused = await processing(work.item['processingId'], `${work.key}-paused`);
    expect(paused).toMatchObject({
      processingId: work.item['processingId'],
      workItemId: work.item['workItemId'],
      dispatchId: work.item['dispatchId'],
      state: 'paused',
      attempts: 0,
      reasonCode: 'human_decision_pending',
    });
    const bypass = await stack.post(
      `/v1/processing-items/${paused['processingId']}/requeue`,
      { expectedVersion: paused['version'], reasonCode: 'bypass' },
      stack.ada(`${work.key}-preapproval-requeue`),
    );
    expect(bypass.status).toBe(409);
    const approved = await decide(work, 'approve');
    expect(approved['state']).toBe('continued');
    const successorId = String(approved['successorWorkItemId']);
    const successorDispatch = String(approved['successorDispatchId']);
    expect(successorId).not.toBe(work.item['workItemId']);
    expect(successorDispatch).not.toBe(work.item['dispatchId']);
    const queued = await processing(work.item['processingId'], `${work.key}-queued`);
    expect(queued).toMatchObject({
      processingId: work.item['processingId'],
      intakeId: work.item['intakeId'],
      runId: work.item['runId'],
      sourceArtifactId: work.item['sourceArtifactId'],
      contentSha256: work.item['contentSha256'],
      configurationSha256: work.item['configurationSha256'],
      workItemId: successorId,
      dispatchId: successorDispatch,
      state: 'queued',
      attempts: 0,
    });
    const duplicate = await stack.post(
      `/v1/human-decisions/${work.requestId}/wake`,
      {},
      stack.ada(`${work.key}-duplicate-wake`),
    );
    expect(duplicate.status, JSON.stringify(duplicate.body)).toBe(200);
    expect(duplicate.body['successorWorkItemId']).toBe(successorId);
    expect(duplicate.body['successorDispatchId']).toBe(successorDispatch);
    const afterDuplicate = await processing(
      work.item['processingId'],
      `${work.key}-duplicate-state`,
    );
    expect(afterDuplicate).toEqual(queued);
    const rows = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.work_items WHERE work_item_id=$1::uuid`,
      [successorId],
    );
    expect(rows.rows[0]?.['n']).toBe(1);
    const resumed = await fixture.claim(queued, `${work.key}-successor-claim`);
    expect(resumed.processing?.processingId).toBe(work.item['processingId']);
    expect(resumed.processing?.attempts).toBe(1);
    expect(resumed.resume?.checkpointId).toBe(work.checkpointId);
    expect(resumed.resume?.priorExecutionId).toBe(work.executionId);
    const result = await fixture.workerEvidence(resumed, `${work.key}-successor-result`);
    const settled = await stack.post(
      `/v1/worker/attempts/${resumed.attemptId}/processing-outcome`,
      {
        generation: resumed.generation,
        outcome: 'completed',
        reasonCode: 'approved',
        resultArtifactId: result['artifactId'],
      },
      stack.workerAttempt(resumed.token, `${work.key}-settle`),
    );
    expect(settled.status, JSON.stringify(settled.body)).toBe(200);
    expect(settled.body).toMatchObject({
      processingId: work.item['processingId'],
      workItemId: successorId,
      state: 'completed',
    });
  }, 120_000);

  it('blocks outcome before park and run cancellation after approval without changing processing', async () => {
    const work = await claimedDecision('managed-before-park');
    const approved = await decide(work, 'approve');
    expect(approved['state']).toBe('approved');
    await assertNoSuccessor(work.requestId);
    const bypass = await stack.post(
      `/v1/worker/attempts/${work.claim.attemptId}/processing-outcome`,
      {
        generation: work.claim.generation,
        outcome: 'completed',
        reasonCode: 'bypass',
        resultArtifactId: work.evidenceId,
      },
      stack.workerAttempt(work.claim.token, `${work.key}-outcome-bypass`),
    );
    expect(bypass.status).toBe(409);
    const run = await stack.get(`/v1/runs/${work.item['runId']}`, stack.ada(`${work.key}-run`));
    expect(run.status).toBe(200);
    const cancelled = await stack.post(
      `/v1/runs/${work.item['runId']}/cancel`,
      { expectedVersion: run.body['version'] },
      stack.ada(`${work.key}-cancel`),
    );
    expect(cancelled.status).toBe(409);
    const before = await processing(work.item['processingId'], `${work.key}-unchanged`);
    expect(before).toMatchObject({
      workItemId: work.item['workItemId'],
      dispatchId: work.item['dispatchId'],
      state: 'processing',
    });
    await assertNoSuccessor(work.requestId);
    const parked = await park(work);
    expect((parked['humanDecision'] as Record<string, unknown>)['state']).toBe('continued');
    const after = await processing(work.item['processingId'], `${work.key}-continued`);
    expect(after['state']).toBe('queued');
    expect(after['workItemId']).not.toBe(work.item['workItemId']);
  }, 120_000);

  it('reasserts the same decision after a pg-boss retry before parking', async () => {
    const work = await claimedDecision('managed-delivery-retry');
    await stack.ownerQuery(
      `UPDATE pgboss.job job SET retry_limit=2
       FROM core.work_attempts attempt
       WHERE attempt.attempt_id=$1::uuid AND job.id=attempt.pgboss_job_id`,
      [work.claim.attemptId],
    );
    await stack.expireFixtureAttempt(work.claim.attemptId);
    const replacement = await fixture.claim(work.item, `${work.key}-retry-claim`);
    expect(replacement.attemptId).not.toBe(work.claim.attemptId);
    expect(replacement.generation).toBeGreaterThan(work.claim.generation);
    expect(replacement.processing?.processingId).toBe(work.item['processingId']);
    const old = await stack.ownerQuery(
      `SELECT a.lifecycle AS old_lifecycle,
              old_dispatch.dispatch_id AS old_dispatch_id,
              new_dispatch.dispatch_id AS new_dispatch_id
         FROM core.work_attempts a
         JOIN core.queue_dispatches old_dispatch
           ON old_dispatch.dispatch_id=a.dispatch_id
         JOIN core.work_attempts b ON b.attempt_id=$2::uuid
         JOIN core.queue_dispatches new_dispatch
           ON new_dispatch.dispatch_id=b.dispatch_id
        WHERE a.attempt_id=$1::uuid`,
      [work.claim.attemptId, replacement.attemptId],
    );
    expect(old.rows[0]).toMatchObject({ old_lifecycle: 'expired' });
    expect(old.rows[0]?.['old_dispatch_id']).toBe(old.rows[0]?.['new_dispatch_id']);
    const execution = await stack.post(
      `/v1/worker/attempts/${replacement.attemptId}/executions`,
      { generation: replacement.generation },
      stack.workerAttempt(replacement.token, `${work.key}-retry-execution`),
    );
    expect(execution.status, JSON.stringify(execution.body)).toBe(201);
    const checkpoint = await stack.post(
      `/v1/worker/executions/${String(execution.body['executionId'])}/checkpoints`,
      {
        generation: replacement.generation,
        payload: {
          format: 'agentdb.checkpoint.v2',
          cursor: { kind: 'deterministic', value: work.key },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          resumeFormat: 'agentdb.checkpoint.v2',
        },
      },
      stack.workerAttempt(replacement.token, `${work.key}-retry-checkpoint`),
    );
    expect(checkpoint.status, JSON.stringify(checkpoint.body)).toBe(201);
    const early = await stack.post(
      `/v1/worker/attempts/${replacement.attemptId}/park`,
      { generation: replacement.generation, checkpointId: checkpoint.body['checkpointId'] },
      stack.workerAttempt(replacement.token, `${work.key}-early-park`),
    );
    expect(early.status).toBe(409);
    const reasserted = await stack.post(
      `/v1/worker/attempts/${replacement.attemptId}/human-decisions`,
      {
        generation: replacement.generation,
        operationId: work.decision.operationId,
        payloadSha256: work.decision.payloadSha256,
        authorizedDeciderId: stack.ids.ada,
        expiresAt: work.expiresAt,
      },
      stack.workerAttempt(replacement.token, `${work.key}-retry-reassert`),
    );
    expect(reasserted.status, JSON.stringify(reasserted.body)).toBe(201);
    expect(reasserted.body['requestId']).toBe(work.requestId);
    const approved = await decide(work, 'approve');
    expect(approved['state']).toBe('approved');
    const parked = await stack.post(
      `/v1/worker/attempts/${replacement.attemptId}/park`,
      { generation: replacement.generation, checkpointId: checkpoint.body['checkpointId'] },
      stack.workerAttempt(replacement.token, `${work.key}-retry-park`),
    );
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    expect((parked.body['humanDecision'] as Record<string, unknown>)['state']).toBe('continued');
    const queued = await processing(work.item['processingId'], `${work.key}-retry-successor`);
    expect(queued['state']).toBe('queued');
    expect(queued['workItemId']).not.toBe(work.item['workItemId']);
  }, 120_000);

  it('rejects a parked decision into operator review without a successor or requeue bypass', async () => {
    const work = await claimedDecision('managed-reject');
    await park(work);
    const rejected = await decide(work, 'reject');
    expect(rejected['state']).toBe('rejected');
    const item = await processing(work.item['processingId'], `${work.key}-rejected`);
    expect(item).toMatchObject({
      processingId: work.item['processingId'],
      workItemId: work.item['workItemId'],
      state: 'review_required',
      reasonCode: 'human_decision_rejected',
    });
    await assertNoSuccessor(work.requestId);
    const requeue = await stack.post(
      `/v1/processing-items/${item['processingId']}/requeue`,
      { expectedVersion: item['version'], reasonCode: 'bypass' },
      stack.ada(`${work.key}-reject-requeue`),
    );
    expect(requeue.status).toBe(409);
    const late = await stack.post(
      `/v1/human-decisions/${work.requestId}/decide`,
      { ...work.decision, decision: 'approve' },
      stack.ada(`${work.key}-late-approve`),
    );
    expect(late.status).toBe(409);
  }, 120_000);

  it('expires a parked decision into operator review without a successor', async () => {
    const expiry = new Date(Date.now() + 60_000);
    const work = await claimedDecision('managed-expire', expiry);
    await park(work);
    try {
      await stack.ownerQuery('SELECT core.set_test_clock($1::timestamptz)', [
        new Date(expiry.getTime() + 1_000).toISOString(),
      ]);
      const expired = await stack.post(
        `/v1/human-decisions/${work.requestId}/wake`,
        {},
        stack.mailboxAdmin(`${work.key}-expire`),
      );
      expect(expired.status, JSON.stringify(expired.body)).toBe(200);
      expect(expired.body['state']).toBe('expired');
      const item = await processing(work.item['processingId'], `${work.key}-expired`);
      expect(item).toMatchObject({
        processingId: work.item['processingId'],
        workItemId: work.item['workItemId'],
        state: 'review_required',
        reasonCode: 'human_decision_expired',
      });
      await assertNoSuccessor(work.requestId);
      const requeue = await stack.post(
        `/v1/processing-items/${item['processingId']}/requeue`,
        { expectedVersion: item['version'], reasonCode: 'bypass' },
        stack.ada(`${work.key}-expire-requeue`),
      );
      expect(requeue.status).toBe(409);
    } finally {
      await stack.ownerQuery('SELECT core.set_test_clock(NULL::timestamptz)');
    }
  }, 120_000);
});
