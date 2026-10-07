import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';
import { claimDispatch } from './work-lineage-settlement-kind.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';

describe('bounded runtime audit events', () => {
  let stack: GovernanceStack;
  let fixture: ReturnType<typeof processingFixture>;
  beforeAll(async () => {
    stack = await startGovernanceStack('runtime_audit', 18275);
    fixture = processingFixture(stack);
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  async function activeExecution() {
    const admitted = await fixture.admit('audit-' + randomUUID());
    const claim = await claimDispatch(stack, String(admitted.item['dispatchId']), randomUUID());
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    const attemptId = String(claim.body['attemptId']);
    const token = String(claim.body['token']);
    const generation = Number(claim.body['generation']);
    const execution = await stack.post(
      `/v1/worker/attempts/${attemptId}/executions`,
      { generation },
      stack.workerAttempt(token, randomUUID()),
    );
    expect(execution.status, JSON.stringify(execution.body)).toBe(201);
    return {
      ...admitted,
      attemptId,
      token,
      generation,
      executionId: String(execution.body['executionId']),
      runId: String(claim.body['runId']),
    };
  }

  it('appends one stable event, conflicts on altered content, and survives API restart', async () => {
    const work = await activeExecution();
    const path = `/v1/worker/executions/${work.executionId}/audit-events`;
    const body = {
      generation: work.generation,
      eventKey: 'model.call-one.result',
      kind: 'model',
      phase: 'succeeded',
      details: { model: 'test/model-v1', inputTokens: 3, outputTokens: 4 },
      payloadArtifact: work.body.inputAttachments[0],
    };
    const first = await stack.post(path, body, stack.workerAttempt(work.token, randomUUID()));
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body['replayed']).toBe(false);
    const replay = await stack.post(path, body, stack.workerAttempt(work.token, randomUUID()));
    expect(replay.status, JSON.stringify(replay.body)).toBe(201);
    expect(replay.body).toEqual({ ...first.body, replayed: true });
    const changed = await stack.post(
      path,
      { ...body, details: { model: 'test/model-v1', inputTokens: 5 } },
      stack.workerAttempt(work.token, randomUUID()),
    );
    expect(changed.status).toBe(409);
    const events = await stack.ownerQuery(
      `SELECT event_id,payload,payload_artifact_id FROM core.events
        WHERE tenant_id=$1 AND type_key='runtime.audit' AND payload->>'eventKey'=$2`,
      [stack.ids.tenantA, body.eventKey],
    );
    expect(events.rows).toHaveLength(1);
    expect(events.rows[0]['event_id']).toBe(first.body['eventId']);
    expect(events.rows[0]['payload_artifact_id']).toBe(body.payloadArtifact?.artifactId);
    expect(events.rows[0]['payload']).toMatchObject({
      executionId: work.executionId,
      attemptId: work.attemptId,
      runId: work.runId,
      eventKey: body.eventKey,
      details: body.details,
    });
    await stack.restartApi();
    const timeline = await stack.get(`/v1/runs/${work.runId}/events`, stack.ada(randomUUID()));
    expect(timeline.status, JSON.stringify(timeline.body)).toBe(200);
    expect(JSON.stringify(timeline.body)).toContain(String(first.body['eventId']));
  }, 120_000);

  it('rejects stale fences, wrong tenant, foreign artifacts, and unbounded payloads', async () => {
    const work = await activeExecution();
    const other = await activeExecution();
    const path = `/v1/worker/executions/${work.executionId}/audit-events`;
    const body = {
      generation: work.generation,
      eventKey: 'tool.call-one',
      kind: 'tool',
      phase: 'requested',
      details: { tool: 'test_tool' },
    };
    const stale = await stack.post(
      path,
      { ...body, generation: work.generation + 1 },
      stack.workerAttempt(work.token, randomUUID()),
    );
    expect(stale.status).toBe(409);
    const forged = await stack.post(path, body, stack.workerAttempt(other.token, randomUUID()));
    expect(forged.status).toBe(401);
    const crossTenant = await stack.post(path, body, stack.bev(randomUUID()));
    expect(crossTenant.status).toBe(401);
    const unrelated = await finalizeArtifactViaApi(stack, 'unrelated-audit', randomUUID());
    const alien = await stack.post(
      path,
      {
        ...body,
        payloadArtifact: {
          artifactId: unrelated.artifactId,
          sha256: unrelated.sha256,
          byteLength: unrelated.byteLength,
          mediaType: unrelated.mediaType,
        },
      },
      stack.workerAttempt(work.token, randomUUID()),
    );
    expect(alien.status).toBe(404);
    const unknown = await stack.post(
      path,
      { ...body, details: { prompt: 'never persist raw prompt' } },
      stack.workerAttempt(work.token, randomUUID()),
    );
    expect(unknown.status).toBe(400);
    const count = await stack.ownerQuery(
      "SELECT count(*)::int n FROM core.events WHERE type_key='runtime.audit' AND payload->>'eventKey'=$1",
      [body.eventKey],
    );
    expect(count.rows[0]['n']).toBe(0);
  }, 120_000);
});
