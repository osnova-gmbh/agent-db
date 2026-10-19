import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { ClaimMaterializationStack } from './claim-materialization.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';

export async function enableProcessingModelPolicy(stack: ClaimMaterializationStack) {
  const version = 'processing-model-' + randomUUID();
  await stack.ownerQuery(
    `INSERT INTO core.model_price_versions(price_version,currency,rates,content_sha256,reviewed_by)
     VALUES($1,'USD',$2::jsonb,decode(repeat('00',32),'hex'),'test-reviewer')`,
    [version, JSON.stringify({ 'test:model': { inputPerMillion: '1', outputPerMillion: '1' } })],
  );
  await stack.ownerQuery(
    `UPDATE core.memberships SET role_name='tenant_admin'
      WHERE tenant_id=$1::uuid AND principal_id=$2::uuid`,
    [stack.ids.tenantA, stack.ids.ada],
  );
  const policy = await stack.post(
    '/v1/agent-settings',
    {
      installationId: stack.ids.installationA,
      settingsKey: 'model-spend',
      schemaKey: 'model.spend.v1',
      expectedVersion: 0,
      values: { currency: 'USD', priceVersion: version, maxRunCost: '1' },
    },
    stack.ada(randomUUID()),
  );
  expect(policy.status, JSON.stringify(policy.body)).toBe(200);
  return version;
}

export async function processingModelFixture(stack: ClaimMaterializationStack, version: string) {
  const fixture = processingFixture(stack);
  const { item } = await fixture.admit('model-checkpoint-' + randomUUID());
  const active = await fixture.claim(item, randomUUID());
  const model = await fixture.workerEvidence(active, randomUUID());
  const lineage = await stack.ownerQuery(
    `SELECT execution.execution_id, work.root_work_item_id
       FROM core.work_items work JOIN core.executions execution USING(tenant_id,work_item_id)
      WHERE work.work_item_id=$1::uuid AND execution.attempt_id=$2::uuid`,
    [item['workItemId'], active.attemptId],
  );
  const executionId = String(lineage.rows[0]?.['execution_id']);
  const rootWorkId = String(lineage.rows[0]?.['root_work_item_id']);
  const callId = randomUUID();
  const commitment = {
    call_id: callId,
    request_id: 'runtime-model:' + callId,
    request_sha256: 'a'.repeat(64),
    model_key: 'test:model',
    max_input_tokens: 100,
    max_output_tokens: 100,
  };
  const reservation = await stack.post(
    `/v1/worker/executions/${executionId}/model-spend/reservations`,
    {
      generation: active.generation,
      callId,
      requestId: commitment.request_id,
      requestSha256: commitment.request_sha256,
      modelKey: commitment.model_key,
      priceVersion: version,
      currency: 'USD',
      maxInputTokens: commitment.max_input_tokens,
      maxOutputTokens: commitment.max_output_tokens,
    },
    stack.workerAttempt(active.token, randomUUID()),
  );
  expect(reservation.status, JSON.stringify(reservation.body)).toBe(201);
  const settled = await stack.post(
    `/v1/worker/executions/${executionId}/model-spend/reservations/${callId}/settle`,
    {
      generation: active.generation,
      actualInputTokens: 10,
      actualOutputTokens: 10,
      evidenceSha256: 'b'.repeat(64),
    },
    stack.workerAttempt(active.token, randomUUID()),
  );
  expect(settled.status, JSON.stringify(settled.body)).toBe(200);
  const slotKey = 'processor/interpret/0' as const;
  const payload = {
    format: 'agentdb.checkpoint.v2',
    resumeFormat: 'agentdb.checkpoint.v2',
    cursor: { kind: 'cogit.runtime.continuation.v1', value: '1' },
    completedActions: [],
    pendingWaits: [],
    pendingActions: [],
    runtime: {
      format: 'cogit.runtime.continuation.v1',
      execution_id: executionId,
      original_work_id: rootWorkId,
      model_slots: {
        [slotKey]: {
          phase: 'completed',
          commitment,
          response: {
            id: String(model['artifactId']),
            mime_type: String(model['mediaType']),
            size: Number(model['byteLength']),
            metadata: { hash: String(model['sha256']) },
          },
        },
      },
    },
  };
  async function checkpoint(value: object = payload) {
    const result = await stack.post(
      `/v1/worker/executions/${executionId}/checkpoints`,
      { generation: active.generation, payload: value },
      stack.workerAttempt(active.token, randomUUID()),
    );
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    return result.body;
  }
  async function outcome(reasonCode = 'provider_schema', outcome = 'review_required') {
    const result = await stack.post(
      `/v1/worker/attempts/${active.attemptId}/processing-outcome`,
      { generation: active.generation, outcome, reasonCode, resultArtifactId: model['artifactId'] },
      stack.workerAttempt(active.token, randomUUID()),
    );
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    return result.body;
  }
  async function requeue(failed: Record<string, unknown>, reasonCode = 'resume_committed_model') {
    return stack.post(
      `/v1/processing-items/${item['processingId']}/requeue`,
      { expectedVersion: failed['version'], reasonCode },
      stack.ada(randomUUID()),
    );
  }
  return {
    item,
    active,
    model,
    executionId,
    callId,
    payload,
    slotKey,
    checkpoint,
    outcome,
    requeue,
  };
}
