import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { claimAndParse } from './claim-materialization.helpers.ts';

export async function workerPolicyAction(stack: GovernanceStack) {
  const artifact = await finalizeArtifactViaApi(
    stack,
    JSON.stringify({ fixture: randomUUID() }),
    randomUUID(),
    { mediaType: 'application/json' },
  );
  const admitted = await stack.post(
    '/v1/queries',
    { installationId: stack.ids['installationA'], input: { sha256: artifact.sha256 } },
    stack.ada(randomUUID()),
  );
  expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
  await stack.admitFixtureDispatch(String(admitted.body['dispatchId']));
  const { resource: claim } = await claimAndParse(
    stack,
    String(admitted.body['dispatchId']),
    randomUUID(),
  );
  await stack.ownerQuery(
    "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) SELECT tenant_id,gen_random_uuid(),worker_principal_id,'action.execute','{}' FROM core.work_attempts WHERE tenant_id=$1 AND attempt_id=$2 AND NOT EXISTS(SELECT 1 FROM core.capability_grants g WHERE g.tenant_id=$1 AND g.principal_id=worker_principal_id AND g.capability='action.execute' AND g.revoked_at IS NULL AND g.scope='{}'::jsonb)",
    [stack.ids['tenantA'], claim.attemptId],
  );
  const execution = await stack.post(
    `/v1/worker/attempts/${claim.attemptId}/executions`,
    { generation: claim.generation },
    stack.workerAttempt(claim.token, randomUUID()),
  );
  expect(execution.status, JSON.stringify(execution.body)).toBe(201);
  await stack.ownerQuery(
    "INSERT INTO core.artifact_links(tenant_id,link_id,artifact_id,object_id,rel) VALUES($1,gen_random_uuid(),$2,$3,'input') ON CONFLICT DO NOTHING",
    [stack.ids['tenantA'], artifact.artifactId, admitted.body['runId']],
  );
  const prepared = await stack.post(
    `/v1/worker/executions/${String(execution.body['executionId'])}/actions`,
    {
      provider: 'test',
      credentialAccount: 'worker-policy-fixture',
      operation: 'approve_me',
      idempotencyKey: randomUUID(),
      generation: claim.generation,
      inputSha256: artifact.sha256,
      inputArtifactId: artifact.artifactId,
    },
    stack.workerAttempt(claim.token, randomUUID()),
  );
  expect(prepared.status, JSON.stringify(prepared.body)).toBe(201);
  const checkpoint = await workerPolicyCheckpoint(
    stack,
    claim.attemptId,
    claim.generation,
    claim.token,
    String(execution.body['executionId']),
  );
  const agent = (
    await stack.ownerQuery(
      'SELECT r.definition_id,i.agent_principal_id FROM core.runs r JOIN core.agent_installations i USING(tenant_id,installation_id) WHERE r.tenant_id=$1 AND r.run_id=$2',
      [stack.ids['tenantA'], admitted.body['runId']],
    )
  ).rows[0]!;
  return {
    action: prepared.body,
    claim,
    checkpointId: checkpoint['checkpointId'],
    executionId: String(execution.body['executionId']),
    agentId: String(agent['definition_id']),
    agentPrincipalId: String(agent['agent_principal_id']),
  };
}
export async function workerPolicyCheckpoint(
  stack: GovernanceStack,
  attemptId: string,
  generation: number,
  token: string,
  executionId: string,
) {
  const checkpoint = await stack.post(
    `/v1/worker/executions/${executionId}/checkpoints`,
    {
      generation,
      payload: {
        format: 'agentdb.checkpoint.v2',
        cursor: { kind: 'deterministic', value: 'policy-review-fixture' },
        completedActions: [],
        pendingWaits: [],
        pendingActions: [],
        resumeFormat: 'agentdb.checkpoint.v2',
      },
    },
    stack.workerAttempt(token, randomUUID()),
  );
  expect(checkpoint.status, JSON.stringify(checkpoint.body)).toBe(201);
  return checkpoint.body;
}
