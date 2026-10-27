import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { readFile } from 'node:fs/promises';
import { expect } from 'vitest';
import {
  startActionArtifactStack,
  sha256Hex,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { createCoordinatorCommandPort } from '../../packages/database/src/commands/coordinator.ts';
import { createUniversalPolicyFixture, type Json } from './universal-policy-postgres.helpers.ts';

/** Differential proof in this fixture only: keep 212's independent attribution fix. */
export async function withReleasedLateReview(
  stack: ActionArtifactStack,
  proof: () => Promise<void>,
) {
  const released = await readFile(
    new URL('../../migrations/core/000208__universal_policy_action_gate.sql', import.meta.url),
    'utf8',
  );
  const fixed = await readFile(
    new URL(
      '../../migrations/core/000213__managed_policy_review_continuation.sql',
      import.meta.url,
    ),
    'utf8',
  );
  const replace = async (source: string) => {
    for (const name of ['universal_policy_review', 'cmd_review_universal_policy']) {
      const definition = source.match(
        new RegExp('CREATE (?:OR REPLACE )?FUNCTION core\\.' + name + '\\([\\s\\S]*?END \\$\\$;'),
      )?.[0];
      if (!definition) throw new Error('Missing migration function ' + name);
      await stack.ownerQuery(definition.replace('CREATE FUNCTION', 'CREATE OR REPLACE FUNCTION'));
    }
  };
  await replace(released);
  try {
    await proof();
  } finally {
    await replace(fixed);
  }
}

export async function startLatePolicyStack(): Promise<ActionArtifactStack> {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing owned fixture port');
  const port = address.port;
  await new Promise<void>((done, reject) =>
    server.close((error) => (error ? reject(error) : done())),
  );
  const stack = await startActionArtifactStack({
    project: 'late-policy-' + randomUUID().slice(0, 8),
    port,
    adminPort: 0,
  });
  await stack.ownerQuery(
    `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
     VALUES($1,gen_random_uuid(),$2,'universal.policy.target','{}'),
      ($1,gen_random_uuid(),$2,'human.decide','{}'),($1,gen_random_uuid(),$3,'human.decide','{}')`,
    [stack.ids['tenantA'], stack.ids['approver'], stack.ids['cam']],
  );
  await createCoordinatorCommandPort({
    query: (text, values) => stack.coordinatorQuery(text, values),
  }).execute({
    name: 'coordinator.providers.configure',
    input: {
      tenantId: stack.ids['tenantA'],
      provider: 'test',
      credentialAccount: 'late-policy-fixture',
      resourceKey: 'fake-resource-' + randomUUID(),
    },
    fence: 'action',
  });
  return stack;
}

export function latePolicyFixture(stack: ActionArtifactStack) {
  const processing = processingFixture(stack);
  const policy = createUniversalPolicyFixture(() => stack);
  async function managed() {
    const key = randomUUID();
    const admitted = await processing.admit(key);
    const manifest = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({
        kind: 'synthetic-action',
        sourceArtifactId: admitted.body.sourceArtifactId,
      }),
      key + '-manifest',
      { mediaType: 'application/json' },
    );
    const active = await processing.claim(admitted.item, key);
    const evidence = await processing.workerEvidence(active, key);
    const origin = (
      await stack.ownerQuery(
        `SELECT e.execution_id,w.work_item_id,r.definition_id,i.agent_principal_id
       FROM core.executions e JOIN core.work_attempts attempt USING(tenant_id,attempt_id)
       JOIN core.work_items w ON w.tenant_id=attempt.tenant_id AND w.work_item_id=attempt.work_item_id JOIN core.runs r ON r.tenant_id=w.tenant_id AND r.run_id=w.run_id
       JOIN core.agent_installations i ON i.tenant_id=r.tenant_id AND i.installation_id=r.installation_id
       WHERE e.tenant_id=$1 AND attempt.attempt_id=$2`,
        [stack.ids['tenantA'], active.attemptId],
      )
    ).rows[0]!;
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
       SELECT tenant_id,gen_random_uuid(),worker_principal_id,'action.execute','{}'
       FROM core.work_attempts WHERE tenant_id=$1 AND attempt_id=$2 AND NOT EXISTS(
        SELECT 1 FROM core.capability_grants g WHERE g.tenant_id=$1 AND g.principal_id=worker_principal_id
         AND g.capability='action.execute' AND g.revoked_at IS NULL AND g.scope='{}'::jsonb)`,
      [stack.ids['tenantA'], active.attemptId],
    );
    await stack.ownerQuery(
      "INSERT INTO core.artifact_links(tenant_id,link_id,artifact_id,object_id,rel) VALUES($1,gen_random_uuid(),$2,$3,'input') ON CONFLICT DO NOTHING",
      [stack.ids['tenantA'], manifest.artifactId, admitted.item['runId']],
    );
    const prepared = await stack.post(
      `/v1/worker/executions/${origin['execution_id']}/actions`,
      {
        generation: active.generation,
        provider: 'test',
        credentialAccount: 'late-policy-fixture',
        operation: 'approve_me',
        idempotencyKey: randomUUID(),
        inputSha256: manifest.sha256,
        inputArtifactId: manifest.artifactId,
      },
      stack.workerAttempt(active.token, randomUUID()),
    );
    expect(prepared.status, JSON.stringify(prepared.body)).toBe(201);
    const paused = await stack.post(
      `/v1/worker/attempts/${active.attemptId}/processing-outcome`,
      {
        generation: active.generation,
        outcome: 'paused',
        reasonCode: 'awaiting_action',
        awaitedActionId: prepared.body['actionId'],
        resultArtifactId: evidence['artifactId'],
      },
      stack.workerAttempt(active.token, randomUUID()),
    );
    expect(paused.status, JSON.stringify(paused.body)).toBe(200);
    await policy.target(prepared.body);
    return { action: prepared.body, item: paused.body, active, origin };
  }
  async function requireReview(reviewer = stack.ids['approver']!, deadlineSeconds = 3600) {
    const version = await policy.publish('organization', 'required_review.v1', {
      reviewerPrincipalId: reviewer,
      deadlineSeconds,
    });
    const binding = await policy.bind(version, 'organization');
    return {
      version,
      binding,
      remove: () =>
        policy.bind(version, 'organization', {
          expectedVersion: binding['version'],
          active: false,
        }),
    };
  }
  async function review(
    a: Json,
    decision: Json,
    choice = 'approve',
    headers = stack.approver(randomUUID()),
  ) {
    return stack.post(
      '/v1/universal-policy/reviews',
      {
        contractVersion: 'universal-policy.v1',
        actionId: a['actionId'],
        requirementKey: (decision['reviews'] as Json[])[0]!['requirementKey'],
        decision: choice,
      },
      headers,
    );
  }
  async function state(a: Json) {
    return (
      await stack.ownerQuery(
        `SELECT a.lifecycle,a.version,a.review_reason,p.state,p.reason_code,p.awaited_action_id,
       w.lifecycle AS work_lifecycle,w.current_attempt_id,e.lifecycle AS execution_lifecycle,
       (SELECT count(*)::int FROM core.action_queue_jobs q WHERE q.tenant_id=a.tenant_id AND q.action_id=a.action_id AND kind='review') AS jobs
       FROM core.actions a JOIN core.executions e USING(tenant_id,execution_id)
       JOIN core.work_attempts attempt ON attempt.tenant_id=e.tenant_id AND attempt.attempt_id=e.attempt_id JOIN core.work_items w ON w.tenant_id=attempt.tenant_id AND w.work_item_id=attempt.work_item_id
       JOIN core.processing_items p ON p.tenant_id=w.tenant_id AND p.work_item_id=w.work_item_id WHERE a.tenant_id=$1 AND a.action_id=$2`,
        [stack.ids['tenantA'], a['actionId']],
      )
    ).rows[0]!;
  }
  async function claimReview(a: Json) {
    for (let index = 0; index < 5; index++) {
      const claim = await stack.post('/v1/action-reviews/claims', {}, stack.approver(randomUUID()));
      if (claim.status === 204) continue;
      expect(claim.status, JSON.stringify(claim.body)).toBe(201);
      expect(claim.body['actionId']).toBe(a['actionId']);
      return claim.body;
    }
    throw new Error('Fresh review delivery missing');
  }
  async function dispatchApproved(a: Json) {
    const claim = await stack.actionQueue!.claim('dispatch');
    expect(claim?.actionId).toBe(a['actionId']);
    if (!claim) throw new Error('Dispatch missing');
    const headers = {
      authorization: 'Bearer ' + claim.dispatchToken,
      'idempotency-key': randomUUID(),
    };
    const consumed = await stack.post(
      `/v1/provider-dispatches/${claim.attemptId}/consume`,
      { generation: claim.generation, inputSha256: claim.inputSha256 },
      headers,
    );
    expect(consumed.status, JSON.stringify(consumed.body)).toBe(200);
    const content = JSON.stringify({
      schema_version: 'invoice.provider-result.v1',
      status: 'applied',
      fixture: randomUUID(),
    });
    const evidence = await stack.post(
      `/v1/provider-dispatches/${claim.attemptId}/evidence`,
      {
        generation: claim.generation,
        mediaType: 'application/json',
        sha256: sha256Hex(content),
        content,
      },
      headers,
    );
    expect(evidence.status, JSON.stringify(evidence.body)).toBe(201);
    expect((await stack.provider.dispatch(claim)).status).toBe('succeeded');
    await stack.actionQueue!.settle(claim, 'dispatch', 'succeeded');
  }
  return { ...policy, managed, requireReview, review, state, claimReview, dispatchApproved };
}
