import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/index.ts';
import {
  acceptQueryWithFinalizedInput,
  countAttempts,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';

describe('same-worker claim replay (WS3-T03 postgres)', () => {
  let stack: ClaimMaterializationStack;

  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-ws3-claim-replay',
      port: 55501,
      adminPort: 18141,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('rotates the bearer on idempotency replay without changing attempt identity', async () => {
    const { query } = await acceptQueryWithFinalizedInput(
      stack,
      'ws3-replay-idem',
      'claim-replay-input',
    );
    const dispatchId = String(query.body['dispatchId']);
    const headers = stack.worker('worker-1', 'ws3-replay-idem-claim');
    const first = await stack.post('/v1/worker/claims', {}, headers);
    expect(first.status).toBe(201);
    expect(first.body['dispatchId']).toBe(dispatchId);
    const firstClaim = parseClaimResource(first.body);
    const before = await countAttempts(stack.ownerQuery);

    const replay = await stack.post('/v1/worker/claims', {}, headers);
    expect(replay.status).toBe(201);
    const replayClaim = parseClaimResource(replay.body);
    expect(replayClaim.attemptId).toBe(firstClaim.attemptId);
    expect(replayClaim.generation).toBe(firstClaim.generation);
    expect(replayClaim.token).not.toBe(firstClaim.token);
    expect(replayClaim.leaseExpiresAt).toBe(firstClaim.leaseExpiresAt);
    expect(await countAttempts(stack.ownerQuery)).toBe(before);

    const stale = await stack.post(
      `/v1/worker/attempts/${firstClaim.attemptId}/heartbeat`,
      { generation: firstClaim.generation },
      stack.workerAttempt(firstClaim.token, 'ws3-replay-old-token'),
    );
    expect([401, 409]).toContain(stale.status);
    const current = await stack.post(
      `/v1/worker/attempts/${replayClaim.attemptId}/heartbeat`,
      { generation: replayClaim.generation },
      stack.workerAttempt(replayClaim.token, 'ws3-replay-new-token'),
    );
    expect(current.status).toBe(200);

    const stored = await stack.ownerQuery(
      `SELECT claim_key, dispatch_id, pgboss_job_id
         FROM core.queue_claim_receipts WHERE attempt_id = $1::uuid`,
      [firstClaim.attemptId],
    );
    expect(stored.rows).toHaveLength(1);
    expect(stored.rows[0]?.['dispatch_id']).toBe(dispatchId);
    expect(stored.rows[0]?.['pgboss_job_id']).toBeTruthy();
    expect(JSON.stringify(stored.rows[0])).not.toContain(replayClaim.token);
  });

  it('does not reclaim an active delivery with a new idempotency key', async () => {
    const { query } = await acceptQueryWithFinalizedInput(
      stack,
      'ws3-replay-redelivery',
      'claim-redelivery-input',
    );
    const dispatchId = String(query.body['dispatchId']);
    const first = await stack.post(
      '/v1/worker/claims',
      {},
      stack.worker('worker-1', 'ws3-replay-redelivery-first'),
    );
    expect(first.status).toBe(201);
    expect(first.body['dispatchId']).toBe(dispatchId);
    const attemptsAfterFirst = await countAttempts(stack.ownerQuery);
    const second = await stack.post(
      '/v1/worker/claims',
      {},
      stack.worker('worker-1', 'ws3-replay-redelivery-second'),
    );
    expect(second.status).toBe(204);
    expect(await countAttempts(stack.ownerQuery)).toBe(attemptsAfterFirst);
  });

  it('serializes concurrent rotations so exactly one returned bearer remains current', async () => {
    const { query } = await acceptQueryWithFinalizedInput(
      stack,
      'ws3-replay-race',
      'claim-replay-race-input',
    );
    const dispatchId = String(query.body['dispatchId']);
    const first = await stack.post(
      '/v1/worker/claims',
      {},
      stack.worker('worker-1', 'ws3-replay-race-first'),
    );
    expect(first.body['dispatchId']).toBe(dispatchId);
    const before = await countAttempts(stack.ownerQuery);
    const [left, right] = await Promise.all([
      stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'ws3-replay-race-first')),
      stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'ws3-replay-race-first')),
    ]);
    expect(left.status).toBe(201);
    expect(right.status).toBe(201);
    expect(left.body['attemptId']).toBe(first.body['attemptId']);
    expect(right.body['attemptId']).toBe(first.body['attemptId']);
    expect(await countAttempts(stack.ownerQuery)).toBe(before);

    const validity = await stack.ownerQuery(
      `SELECT
         token_hash = core.hash_attempt_token(decode($2, 'hex')) AS left_valid,
         token_hash = core.hash_attempt_token(decode($3, 'hex')) AS right_valid
       FROM core.work_attempts
       WHERE attempt_id = $1::uuid`,
      [first.body['attemptId'], left.body['token'], right.body['token']],
    );
    const row = validity.rows[0]!;
    expect(Number(Boolean(row['left_valid'])) + Number(Boolean(row['right_valid']))).toBe(1);
  });

  it('preserves intake-bound triage and run-plus-task parent shapes on replay', async () => {
    const triageInput = await acceptQueryWithFinalizedInput(
      stack,
      'ws3-replay-triage-artifact',
      'triage-artifact-input',
    );
    const intakeId = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.case_intakes (
         tenant_id, intake_id, source, external_event_id, artifact_id, artifact_sha256,
         artifact_byte_length, artifact_media_type, artifact_classification, source_type,
         lifecycle, triage_run_id, triage_work_item_id, triage_dispatch_id, version
       ) VALUES (
         $1::uuid, $2::uuid, 'api', $3, $4::uuid, decode($5, 'hex'), $6, $7, $8,
         'api.upload', 'normalizing', $9::uuid, $10::uuid, $11::uuid, 1
       )`,
      [
        stack.ids.tenantA,
        intakeId,
        `triage-${randomUUID()}`,
        triageInput.input.artifactId,
        triageInput.input.sha256,
        triageInput.input.byteLength,
        triageInput.input.mediaType,
        triageInput.input.classification,
        triageInput.query.body['runId'],
        triageInput.query.body['workItemId'],
        triageInput.query.body['dispatchId'],
      ],
    );
    const triageHeaders = stack.worker('worker-1', 'ws3-replay-triage');
    const triageFirst = await stack.post('/v1/worker/claims', {}, triageHeaders);
    const triageReplay = await stack.post('/v1/worker/claims', {}, triageHeaders);
    expect(triageFirst.status).toBe(201);
    expect(triageFirst.body['dispatchId']).toBe(triageInput.query.body['dispatchId']);
    expect(triageReplay.status).toBe(201);
    expect(parseClaimResource(triageReplay.body).parents).toEqual(
      parseClaimResource(triageFirst.body).parents,
    );
    expect(triageReplay.body['parents']).toMatchObject({
      parentShape: 'run',
      intakeId,
    });

    const opened = await stack.post(
      '/v1/cases',
      { title: 'claim replay case' },
      stack.ada('ws3-replay-case'),
    );
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'claim replay task' },
      stack.ada('ws3-replay-task'),
    );
    const taskId = String(task.body['taskId']);
    const accepted = await acceptQueryWithFinalizedInput(
      stack,
      'ws3-replay-run-task',
      'run-plus-task-input',
      { caseId, taskId },
    );
    const runTaskHeaders = stack.worker('worker-1', 'ws3-replay-run-task-claim');
    const runTaskFirst = await stack.post('/v1/worker/claims', {}, runTaskHeaders);
    const runTaskReplay = await stack.post('/v1/worker/claims', {}, runTaskHeaders);
    expect(runTaskFirst.body['dispatchId']).toBe(accepted.query.body['dispatchId']);
    const firstResource = parseClaimResource(runTaskFirst.body);
    const replayResource = parseClaimResource(runTaskReplay.body);
    expect(replayResource.parents).toEqual(firstResource.parents);
    expect(replayResource.parents).toMatchObject({
      parentShape: 'run_plus_task',
      caseId,
      taskId,
      runId: accepted.query.body['runId'],
    });
  });
});
