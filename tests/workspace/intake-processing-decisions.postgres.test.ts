import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { platformHeaders } from './publication-stack.helpers.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';
import { storeOutput } from './runtime-journal-artifacts.helpers.ts';

/**
 * Drives the restored case intake, processing item, discovery checkpoint and human
 * decision routes (migration 20261223000500) through the real HTTP API and worker
 * credentials against a migrated PostgreSQL 17 database.
 */
let stack: QueryWaitStack;
const sha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

beforeAll(async () => {
  stack = await startQueryWaitStack({
    project: 'intake-processing-' + randomUUID().slice(0, 8),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
}, 300_000);

afterAll(async () => {
  await stack?.stop();
});

async function intakeRequest(key: string, source = 'api') {
  const artifact = await finalizeArtifactViaApi(stack, `intake:${key}`, `${key}-artifact`, {
    mediaType: 'application/json',
  });
  return {
    source,
    externalEventId: `${key}-${randomUUID()}`,
    artifactId: artifact.artifactId,
    artifact: {
      sha256: artifact.sha256,
      byteLength: artifact.byteLength,
      mediaType: artifact.mediaType,
      classification: artifact.classification,
    },
    sourceType: 'api.upload',
    sourceMetadata: { channel: source },
  };
}

async function accept(key: string) {
  const request = await intakeRequest(key);
  const response = await stack.post('/v1/case-intakes', request, stack.ada(`${key}-accept`));
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return { request, intake: response.body };
}

async function claimDispatch(dispatchId: string) {
  const result = await stack.withOnlyFixtureDispatch(dispatchId, () =>
    stack.post(
      '/v1/worker/claims',
      { poolId: stack.ids.pool },
      stack.worker('worker-1', randomUUID()),
    ),
  );
  expect(result.status, JSON.stringify(result.body)).toBe(201);
  return parseClaimResource(result.body);
}

async function startWork(dispatchId: string) {
  const work = await claimDispatch(dispatchId);
  const post = (path: string, body: object) =>
    stack.post(
      '/v1/worker/' + path,
      { generation: work.generation, ...body },
      stack.workerAttempt(work.token, randomUUID()),
    );
  const started = await post('attempts/' + work.attemptId + '/executions', {});
  expect(started.status, JSON.stringify(started.body)).toBe(201);
  const executionId = String(started.body['executionId']);
  const evidence = async (content: string) => {
    const ref = await storeOutput(stack, { resource: work, executionId }, content);
    const recorded = await post('executions/' + executionId + '/evidence', {
      sha256: ref.metadata.hash,
    });
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(200);
    return ref.id;
  };
  return { work, post, executionId, evidence };
}

describe('restored intake, processing and human decision routes on PostgreSQL 17', () => {
  it('accepts, rejects, quarantines, triages and resolves case intakes', async () => {
    const { request, intake } = await accept('accept');
    expect(intake).toMatchObject({
      source: 'api',
      externalEventId: request.externalEventId,
      artifactId: request.artifactId,
      lifecycle: 'accepted',
      quarantineStatus: 'none',
      version: 1,
    });
    const key = stack.ada('accept-replay');
    const first = await stack.post('/v1/case-intakes', request, key);
    expect(first.status).toBe(201);
    expect((await stack.post('/v1/case-intakes', request, key)).body).toEqual(first.body);
    const other = await finalizeArtifactViaApi(stack, 'other', 'accept-other');
    const conflict = await stack.post(
      '/v1/case-intakes',
      {
        ...request,
        artifactId: other.artifactId,
        artifact: { ...request.artifact, sha256: other.sha256, byteLength: other.byteLength },
      },
      stack.ada('accept-conflict'),
    );
    expect(conflict.status, JSON.stringify(conflict.body)).not.toBe(201);

    const intakeId = String(intake['intakeId']);
    const foreign = await stack.post(
      `/v1/case-intakes/${intakeId}/reject`,
      { expectedVersion: 1 },
      stack.bev('reject-foreign'),
    );
    expect(foreign.status).toBe(404);
    const stale = await stack.post(
      `/v1/case-intakes/${intakeId}/reject`,
      { expectedVersion: 7 },
      stack.ada('reject-stale'),
    );
    expect(stale.status).toBe(409);
    const rejected = await stack.post(
      `/v1/case-intakes/${intakeId}/reject`,
      { expectedVersion: 1, reasonCode: 'spam' },
      stack.ada('reject'),
    );
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
    expect(rejected.body).toMatchObject({ lifecycle: 'rejected', version: 2 });

    const quarantined = await accept('quarantine');
    const held = await stack.post(
      `/v1/case-intakes/${String(quarantined.intake['intakeId'])}/quarantine`,
      { expectedVersion: 1, reasonCode: 'malware_scan' },
      stack.ada('quarantine'),
    );
    expect(held.status, JSON.stringify(held.body)).toBe(200);
    expect(held.body).toMatchObject({
      quarantineStatus: 'quarantined',
      quarantineReasonCode: 'malware_scan',
      version: 2,
    });
    const blocked = await stack.post(
      `/v1/case-intakes/${String(quarantined.intake['intakeId'])}/triage`,
      { installationId: stack.ids.installationA },
      stack.ada('quarantine-triage'),
    );
    expect(blocked.status).toBe(409);

    const triaged = await accept('triage');
    const triageId = String(triaged.intake['intakeId']);
    const admitted = await stack.post(
      `/v1/case-intakes/${triageId}/triage`,
      { installationId: stack.ids.installationA },
      stack.ada('triage'),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    expect(admitted.body).toMatchObject({ intakeId: triageId, parentShape: 'run' });
    expect(admitted.body['dispatchId']).toBe(admitted.body['workItemId']);
    const run = await stack.ownerQuery(
      `SELECT r.lifecycle, w.lifecycle AS work, a.run_id::text AS bound
         FROM core.runs r JOIN core.work_items w USING (tenant_id, run_id)
         JOIN core.artifacts a ON a.tenant_id = r.tenant_id AND a.artifact_id = $2::uuid
        WHERE r.run_id = $1::uuid`,
      [admitted.body['runId'], triaged.request.artifactId],
    );
    expect(run.rows).toEqual([
      { lifecycle: 'queued', work: 'queued', bound: String(admitted.body['runId']) },
    ]);
    const receipt = await stack.post(
      '/v1/case-intakes/lookup',
      { source: 'api', externalEventId: triaged.request.externalEventId },
      stack.ada('receipt'),
    );
    expect(receipt.status, JSON.stringify(receipt.body)).toBe(200);
    expect(receipt.body).toMatchObject({
      intakeId: triageId,
      lifecycle: 'normalizing',
      triageRunId: admitted.body['runId'],
    });
    expect(
      (
        await stack.post(
          '/v1/case-intakes/lookup',
          { source: 'api', externalEventId: triaged.request.externalEventId },
          stack.bev('receipt-foreign'),
        )
      ).status,
    ).toBe(404);

    const candidate = await stack.post(
      `/v1/case-intakes/${triageId}/resolution-candidates`,
      {
        expectedVersion: 2,
        disposition: 'create',
        resolverVersion: 'restore-test.v1',
        confidence: 0.99,
        evidenceRefs: ['triage'],
      },
      stack.ada('candidate'),
    );
    expect(candidate.status, JSON.stringify(candidate.body)).toBe(201);
    expect(candidate.body).toMatchObject({ sequence: 1, requiresAttention: false });
    const foreignResolve = await stack.post(
      `/v1/case-intakes/${triageId}/resolve`,
      {
        expectedVersion: 3,
        candidateId: candidate.body['candidateId'],
        disposition: 'create',
        caseTitle: 'Foreign',
      },
      stack.bev('resolve-foreign'),
    );
    expect(foreignResolve.status).toBe(404);
    const resolved = await stack.post(
      `/v1/case-intakes/${triageId}/resolve`,
      {
        expectedVersion: 3,
        candidateId: candidate.body['candidateId'],
        disposition: 'create',
        caseTitle: 'Restored intake case',
      },
      stack.ada('resolve'),
    );
    expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
    expect(resolved.body).toMatchObject({
      intake: { lifecycle: 'created_case', version: 4 },
      case: { title: 'Restored intake case', lifecycle: 'open' },
      startedWork: [],
    });
    const events = await stack.ownerQuery(
      `SELECT event_type FROM core.events WHERE tenant_id = $1 AND payload->>'intakeId' = $2
        ORDER BY seq`,
      [stack.ids.tenantA, triageId],
    );
    expect(events.rows.map((row) => row['event_type'])).toEqual([
      'intake.accepted',
      'intake.triage.admitted',
      'intake.resolution.proposed',
      'case.created',
      'intake.resolved',
    ]);
  });

  it('puts and reads discovery checkpoints with optimistic versions', async () => {
    const body = {
      namespace: 'mailbox:restore',
      key: 'inbox',
      expectedVersion: 0,
      state: { a: 1 },
    };
    const put = await stack.post('/v1/discovery-checkpoints', body, stack.ada('checkpoint-put'));
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    expect(put.body).toEqual({
      namespace: 'mailbox:restore',
      key: 'inbox',
      version: 1,
      state: { a: 1 },
    });
    const stale = await stack.post(
      '/v1/discovery-checkpoints',
      body,
      stack.ada('checkpoint-stale'),
    );
    expect(stale.status).toBe(409);
    const next = await stack.post(
      '/v1/discovery-checkpoints',
      { ...body, expectedVersion: 1, state: { a: 2 } },
      stack.ada('checkpoint-next'),
    );
    expect(next.body).toMatchObject({ version: 2, state: { a: 2 } });
    const read = await stack.post(
      '/v1/discovery-checkpoints/lookup',
      { namespace: 'mailbox:restore', key: 'inbox' },
      stack.ada('checkpoint-read'),
    );
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({ version: 2 });
    const foreign = await stack.post(
      '/v1/discovery-checkpoints/lookup',
      { namespace: 'mailbox:restore', key: 'inbox' },
      stack.bev('checkpoint-foreign'),
    );
    expect(foreign.status).toBe(404);
  });

  async function admission(key: string) {
    const source = await finalizeArtifactViaApi(stack, `source:${key}`, `${key}-source`);
    const intake = await intakeRequest(`${key}-envelope`, 'processing');
    return {
      namespace: 'invoice:restore',
      sourceArtifactId: source.artifactId,
      contentSha256: source.sha256,
      configurationSha256: 'a'.repeat(64),
      installationId: stack.ids.installationA,
      inputAttachments: [
        {
          artifactId: source.artifactId,
          sha256: source.sha256,
          byteLength: source.byteLength,
          mediaType: source.mediaType,
        },
      ],
      maxAttempts: 2,
      intake: {
        source: intake.source,
        externalEventId: intake.externalEventId,
        artifactId: intake.artifactId,
        artifact: intake.artifact,
        sourceType: 'test.document',
      },
    };
  }

  it('admits, reads, settles, retries, requeues and imports processing items', async () => {
    const body = await admission('admit');
    const admitted = await stack.post('/v1/processing-items/admit', body, stack.ada('admit'));
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    const item = admitted.body;
    expect(item).toMatchObject({
      namespace: 'invoice:restore',
      contentSha256: body.contentSha256,
      state: 'queued',
      attempts: 0,
      maxAttempts: 2,
      version: 1,
    });
    const replay = await stack.post('/v1/processing-items/admit', body, stack.ada('admit'));
    expect(replay.body).toEqual(item);
    const job = await stack.ownerQuery(
      'SELECT job_id IS NOT NULL AS bound FROM core.work_items WHERE work_item_id = $1::uuid',
      [item['dispatchId']],
    );
    expect(job.rows).toEqual([{ bound: true }]);

    const processingId = String(item['processingId']);
    const got = await stack.get('/v1/processing-items/' + processingId, stack.ada('get'));
    expect(got.status, JSON.stringify(got.body)).toBe(200);
    expect(got.body).toMatchObject({ processingId, inputArtifactId: body.intake.artifactId });
    const lookup = await stack.post(
      '/v1/processing-items/lookup',
      { namespace: body.namespace, contentSha256: body.contentSha256 },
      stack.ada('lookup'),
    );
    expect(lookup.body).toMatchObject({ processingId });
    const receipt = await stack.post(
      '/v1/case-intakes/lookup',
      { source: 'processing', externalEventId: body.intake.externalEventId },
      stack.ada('lookup-receipt'),
    );
    expect(receipt.body).toMatchObject({ processingId });
    const batch = await stack.post(
      `/v1/tenants/${stack.ids.tenantA}/processing-items/queries/batch`,
      { processingIds: [processingId, randomUUID()] },
      stack.ada('batch'),
    );
    expect(batch.status, JSON.stringify(batch.body)).toBe(200);
    expect(
      (batch.body['items'] as Array<Record<string, unknown>>).map((row) => row['status']),
    ).toEqual(['available', 'unavailable']);
    // Wrong tenant and a member who did not admit the item both read nothing.
    expect(
      (await stack.get('/v1/processing-items/' + processingId, stack.bev('get-b'))).status,
    ).toBe(404);
    expect(
      (await stack.get('/v1/processing-items/' + processingId, stack.approver('get-other'))).status,
    ).toBe(404);
    // The per-item hold and release commands leave managed items to the managed commands:
    // a member without the run's authority sees nothing, the admitter must use requeue.
    for (const verb of ['hold', 'release']) {
      const other = await stack.post(
        `/v1/processing-items/${processingId}/${verb}`,
        { reason: 'not mine' },
        stack.approver(`${verb}-other`),
      );
      expect(other.status, JSON.stringify(other.body)).toBe(404);
    }
    const ownHold = await stack.post(
      `/v1/processing-items/${processingId}/hold`,
      { reason: 'managed' },
      stack.ada('hold-own'),
    );
    expect(ownHold.status, JSON.stringify(ownHold.body)).toBe(409);
    expect(
      (
        await stack.ownerQuery(
          'SELECT state, version::int AS version FROM core.processing_items WHERE processing_id = $1::uuid',
          [processingId],
        )
      ).rows,
    ).toEqual([{ state: 'queued', version: 1 }]);
    const foreignBatch = await stack.post(
      `/v1/tenants/${stack.ids.tenantA}/processing-items/queries/batch`,
      { processingIds: [processingId] },
      stack.bev('batch-foreign'),
    );
    expect(foreignBatch.status).toBe(404);

    // Claim, attach result evidence, and settle with review_required.
    const active = await startWork(String(item['dispatchId']));
    const claimed = await stack.ownerQuery(
      'SELECT state, attempts FROM core.processing_items WHERE processing_id = $1::uuid',
      [processingId],
    );
    expect(claimed.rows).toEqual([{ state: 'processing', attempts: 1 }]);
    const result = await active.evidence('{"result":"review"}');
    const settled = await stack.post(
      `/v1/worker/attempts/${active.work.attemptId}/processing-outcome`,
      {
        generation: active.work.generation,
        outcome: 'review_required',
        reasonCode: 'needs_review',
        resultArtifactId: result,
      },
      stack.workerAttempt(active.work.token, 'settle'),
    );
    expect(settled.status, JSON.stringify(settled.body)).toBe(200);
    expect(settled.body).toMatchObject({
      state: 'review_required',
      reasonCode: 'needs_review',
      resultArtifactId: result,
      version: 3,
    });

    const foreignRequeue = await stack.post(
      `/v1/processing-items/${processingId}/requeue`,
      { expectedVersion: 3, reasonCode: 'operator_retry' },
      stack.bev('requeue-foreign'),
    );
    expect(foreignRequeue.status).toBe(404);
    const staleRequeue = await stack.post(
      `/v1/processing-items/${processingId}/requeue`,
      { expectedVersion: 2, reasonCode: 'operator_retry' },
      stack.ada('requeue-stale'),
    );
    expect(staleRequeue.status).toBe(409);
    const requeued = await stack.post(
      `/v1/processing-items/${processingId}/requeue`,
      { expectedVersion: 3, reasonCode: 'operator_retry' },
      stack.ada('requeue'),
    );
    expect(requeued.status, JSON.stringify(requeued.body)).toBe(202);
    expect(requeued.body).toMatchObject({ state: 'queued', attempts: 0, version: 4 });
    const audit = await stack.ownerQuery(
      `SELECT payload FROM core.events WHERE event_type = 'processing.requeued'
          AND payload->'current'->>'processingId' = $1`,
      [processingId],
    );
    expect(audit.rows[0]?.['payload']).toMatchObject({
      actorPrincipalId: stack.ids.ada,
      previous: { state: 'review_required', version: 3 },
      current: { state: 'queued', version: 4 },
    });

    // A retry outcome travels the queue failure path and keeps the same dispatch.
    const retryBody = await admission('retry');
    const retryItem = (await stack.post('/v1/processing-items/admit', retryBody, stack.ada('r')))
      .body;
    const retrying = await startWork(String(retryItem['dispatchId']));
    const retryResult = await retrying.evidence('{"result":"retry"}');
    const retried = await stack.post(
      `/v1/worker/attempts/${retrying.work.attemptId}/processing-outcome`,
      {
        generation: retrying.work.generation,
        outcome: 'retry',
        reasonCode: 'transient',
        resultArtifactId: retryResult,
      },
      stack.workerAttempt(retrying.work.token, 'retry-settle'),
    );
    expect(retried.status, JSON.stringify(retried.body)).toBe(200);
    const retryState = await stack.ownerQuery(
      `SELECT p.state, p.reason_code, w.lifecycle, w.generation FROM core.processing_items p
         JOIN core.work_items w USING (tenant_id, work_item_id) WHERE p.processing_id = $1::uuid`,
      [retryItem['processingId']],
    );
    expect(retryState.rows).toEqual([
      {
        state: 'retry',
        reason_code: 'transient',
        lifecycle: 'queued',
        generation: retrying.work.generation + 1,
      },
    ]);

    // Governed admission needs a governance snapshot store the baseline does not have.
    const governed = await stack.post(
      '/v1/processing-items/admit',
      { ...(await admission('governed')), governanceSnapshotId: randomUUID() },
      stack.ada('governed'),
    );
    expect(governed.status).toBe(400);

    // Import is reserved to tenant administrators.
    const importBody = async (key: string) => {
      const outcome = await finalizeArtifactViaApi(stack, `outcome:${key}`, `${key}-outcome`);
      return {
        admission: await admission(key),
        state: 'completed',
        reasonCode: 'legacy_completed',
        resultArtifactId: outcome.artifactId,
        attempts: 1,
        legacyId: `legacy-${key}`,
      };
    };
    const denied = await stack.post(
      '/v1/processing-items/import',
      await importBody('import-denied'),
      stack.ada('import-denied'),
    );
    expect(denied.status).toBe(403);
    const imported = await stack.post(
      '/v1/processing-items/import',
      await importBody('import'),
      stack.mailboxAdmin('import'),
    );
    expect(imported.status, JSON.stringify(imported.body)).toBe(201);
    expect(imported.body).toMatchObject({ state: 'completed', attempts: 1, version: 2 });
  });

  it('requests, decides and wakes a human decision bound to a parked attempt', async () => {
    const grant = await stack.post(
      `/v1/admin/tenants/${stack.ids.tenantA}/capability-grants`,
      { principalId: stack.ids.approver, capability: 'human.decide', scope: {} },
      platformHeaders('human-decide-grant'),
    );
    expect(grant.status, JSON.stringify(grant.body)).toBe(201);
    const query = await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, input: { text: 'decide' } },
      stack.ada('decision-query'),
    );
    expect(query.status, JSON.stringify(query.body)).toBe(202);
    const active = await startWork(String(query.body['dispatchId']));
    const request = {
      operationId: 'invoice.approve',
      payloadSha256: sha('payload'),
      authorizedDeciderId: stack.ids.approver,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    };
    const self = await active.post(`attempts/${active.work.attemptId}/human-decisions`, {
      ...request,
      authorizedDeciderId: stack.ids.ada,
    });
    expect(self.status).toBe(403);
    const asked = await active.post(`attempts/${active.work.attemptId}/human-decisions`, request);
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(asked.body).toMatchObject({ state: 'pending', operationId: 'invoice.approve' });
    const requestId = String(asked.body['requestId']);

    const checkpoint = await active.post(`executions/${active.executionId}/checkpoints`, {
      payload: {
        format: 'agentdb.checkpoint.v2',
        resumeFormat: 'agentdb.checkpoint.v2',
        cursor: { kind: 'proof', value: 'decision' },
        completedActions: [],
        pendingWaits: [],
        pendingActions: [],
      },
    });
    expect(checkpoint.status, JSON.stringify(checkpoint.body)).toBe(201);
    const parked = await active.post(`attempts/${active.work.attemptId}/park`, {
      checkpointId: checkpoint.body['checkpointId'],
    });
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    expect(parked.body).toMatchObject({ waiting: true, humanDecision: { state: 'pending' } });
    // The generic wait and attention commands cannot settle a decision-bound wait.
    const satisfy = await stack.post(
      `/v1/waits/${String(asked.body['waitId'])}/satisfy`,
      {},
      stack.ada('wait-satisfy'),
    );
    expect(satisfy.status, JSON.stringify(satisfy.body)).toBe(403);
    const resolveAttention = await stack.post(
      `/v1/attention/${String(asked.body['attentionId'])}/resolve`,
      {},
      stack.ada('attention-resolve'),
    );
    expect(resolveAttention.status, JSON.stringify(resolveAttention.body)).toBe(403);

    const decision = {
      decision: 'approve',
      operationId: 'invoice.approve',
      payloadSha256: request.payloadSha256,
      agentVersionId: asked.body['agentVersionId'],
      packagePinsSha256: asked.body['packagePinsSha256'],
    };
    const foreign = await stack.post(
      `/v1/human-decisions/${requestId}/decide`,
      decision,
      stack.bev('decide-foreign'),
    );
    expect(foreign.status).toBe(404);
    const notDecider = await stack.post(
      `/v1/human-decisions/${requestId}/decide`,
      decision,
      stack.ada('decide-other'),
    );
    expect(notDecider.status).toBe(403);
    const decided = await stack.post(
      `/v1/human-decisions/${requestId}/decide`,
      decision,
      stack.approver('decide'),
    );
    expect(decided.status, JSON.stringify(decided.body)).toBe(200);
    expect(decided.body).toMatchObject({ state: 'continued', decision: 'approve' });
    const successor = String(decided.body['successorWorkItemId']);
    const lineage = await stack.ownerQuery(
      `SELECT parent_work_item_id::text AS parent, lifecycle, payload->'resume'->>'checkpointId' AS cp
         FROM core.work_items WHERE work_item_id = $1::uuid`,
      [successor],
    );
    expect(lineage.rows).toEqual([
      {
        parent: active.work.workItemId,
        lifecycle: 'queued',
        cp: String(checkpoint.body['checkpointId']),
      },
    ]);
    const woken = await stack.post(
      `/v1/human-decisions/${requestId}/wake`,
      {},
      stack.approver('wake'),
    );
    expect(woken.status, JSON.stringify(woken.body)).toBe(200);
    expect(woken.body).toMatchObject({ state: 'continued', successorWorkItemId: successor });
    expect(
      (await stack.post(`/v1/human-decisions/${requestId}/wake`, {}, stack.ada('wake-other')))
        .status,
    ).toBe(403);
  });

  it('refuses to redrive work that a rejected human decision stopped', async () => {
    const query = await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, input: { text: 'reject then redrive' } },
      stack.ada('reject-redrive-query'),
    );
    expect(query.status, JSON.stringify(query.body)).toBe(202);
    const active = await startWork(String(query.body['dispatchId']));
    const request = {
      operationId: 'invoice.approve',
      payloadSha256: sha('reject-redrive'),
      authorizedDeciderId: stack.ids.approver,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    };
    const asked = await active.post(`attempts/${active.work.attemptId}/human-decisions`, request);
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    const checkpoint = await active.post(`executions/${active.executionId}/checkpoints`, {
      payload: {
        format: 'agentdb.checkpoint.v2',
        resumeFormat: 'agentdb.checkpoint.v2',
        cursor: { kind: 'proof', value: 'reject-redrive' },
        completedActions: [],
        pendingWaits: [],
        pendingActions: [],
      },
    });
    expect(checkpoint.status, JSON.stringify(checkpoint.body)).toBe(201);
    const parked = await active.post(`attempts/${active.work.attemptId}/park`, {
      checkpointId: checkpoint.body['checkpointId'],
    });
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    const rejected = await stack.post(
      `/v1/human-decisions/${String(asked.body['requestId'])}/decide`,
      {
        decision: 'reject',
        operationId: request.operationId,
        payloadSha256: request.payloadSha256,
        agentVersionId: asked.body['agentVersionId'],
        packagePinsSha256: asked.body['packagePinsSha256'],
      },
      stack.approver('reject-redrive-decide'),
    );
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
    expect(rejected.body).toMatchObject({ state: 'rejected', decision: 'reject' });
    const dead = await stack.ownerQuery(
      `SELECT lifecycle FROM core.work_items WHERE work_item_id = $1::uuid`,
      [active.work.workItemId],
    );
    expect(dead.rows).toEqual([{ lifecycle: 'dead' }]);

    // The run admitter holds run.cancel, but cannot redrive past the decider's refusal.
    const redrive = await stack.post(
      `/v1/queue/dead-letter/${active.work.workItemId}/redrive`,
      {},
      stack.ada('reject-redrive'),
    );
    expect(redrive.status, JSON.stringify(redrive.body)).toBe(403);
    const successors = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.work_items WHERE parent_work_item_id = $1::uuid`,
      [active.work.workItemId],
    );
    expect(successors.rows).toEqual([{ n: 0 }]);
  });
});
