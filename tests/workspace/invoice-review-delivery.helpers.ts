import { createHash, randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { rfc8785 } from '../../packages/contracts/src/index.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
/** Exercises canonical action and provider authority, entirely inside the isolated fixture. */
export async function deliverReviewFixture(
  stack: GovernanceStack,
  source: Record<string, unknown>,
) {
  const own = { ...stack, ada: stack.cam };
  const input = await finalizeArtifactViaApi(own, rfc8785(source), randomUUID(), {
    mediaType: 'application/json',
  });
  const commitment = {
    artifactId: input.artifactId,
    sha256: input.sha256,
    byteLength: input.byteLength,
    mediaType: 'application/json',
  };
  const plan = {
    ...source,
    destination_alias: 'review-test',
    agent_name: 'Invoice processor',
    template_version:
      source['schema'] === 'teams.notification.source.v3' ? 'attention.review.v1' : 'attention.v2',
  };
  delete (plan as Record<string, unknown>)['schema'];
  const manifest = {
    schema:
      source['schema'] === 'teams.notification.source.v3'
        ? 'teams.notification.action.v3'
        : 'teams.notification.action.v2',
    plan,
    plan_sha256: sha(rfc8785(plan)),
    source: commitment,
  };
  const artifact = await finalizeArtifactViaApi(own, rfc8785(manifest), randomUUID(), {
    mediaType: 'application/json',
  });
  const marker = sha(
    rfc8785({
      tenant_id: source['tenant_id'],
      destination_alias: 'review-test',
      incident_anchor: source['incident_anchor'],
      transition_kind: source['transition_kind'],
      source_sha256: input.sha256,
    }),
  );
  const request = {
    provider: 'microsoft-teams',
    credentialAccount: 'review-alerts',
    operation: 'notification.send',
    idempotencyKey: 'teams-notification:' + marker,
    inputArtifactId: artifact.artifactId,
    inputSha256: artifact.sha256,
    inputAttachments: [commitment],
  };
  if (source['schema'] === 'teams.notification.source.v3') {
    const forged = await finalizeArtifactViaApi(
      own,
      rfc8785({
        ...source,
        review: {
          ...(source['review'] as object),
          nonce: Buffer.alloc(32, 9).toString('base64url'),
        },
      }),
      randomUUID(),
      { mediaType: 'application/json' },
    );
    const denied = await stack.post(
      '/v1/actions',
      {
        ...request,
        idempotencyKey: randomUUID(),
        inputAttachments: [
          {
            ...commitment,
            artifactId: forged.artifactId,
            sha256: forged.sha256,
            byteLength: forged.byteLength,
          },
        ],
      },
      stack.cam(randomUUID()),
    );
    expect(denied.status, JSON.stringify(denied.body)).toBe(403);
  }
  const created = await stack.post('/v1/actions', request, stack.cam(randomUUID()));
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const d = await stack.actionQueue!.claim('dispatch');
  expect(d?.actionId).toBe(created.body['actionId']);
  if (!d) throw new Error('fixture notification was not claimable');
  const base = stack.apiBaseUrl() + '/v1/provider-dispatches/' + d.attemptId;
  const headers = {
    authorization: 'Bearer ' + d.dispatchToken,
    'content-type': 'application/json',
  };
  const context = await fetch(base, { headers });
  expect(context.status).toBe(200);
  const body = (await context.json()) as Record<string, unknown>;
  expect(body['actionId']).toBe(created.body['actionId']);
  for (const proof of [commitment, { artifactId: artifact.artifactId, sha256: artifact.sha256 }]) {
    const response = await fetch(base + '/artifacts/' + proof.artifactId + '/bytes', { headers });
    expect(response.status).toBe(200);
    expect(
      createHash('sha256')
        .update(Buffer.from(await response.arrayBuffer()))
        .digest('hex'),
    ).toBe(proof.sha256);
  }
  const consumed = await fetch(base + '/consume', {
    method: 'POST',
    headers,
    body: JSON.stringify({ generation: d.generation, inputSha256: d.inputSha256 }),
  });
  expect(consumed.status).toBe(200);
  expect(await consumed.json()).toMatchObject({ consumed: true });
  const content = rfc8785({
    schema: 'teams.notification.provider-result.v1',
    action_id: d.actionId,
    operation: 'notification.send',
    input_sha256: d.inputSha256,
    result: {
      status: 'delivered',
      message_id: 'isolated-fixture-no-network',
      marker,
      body_sha256: sha(rfc8785(plan)),
    },
  });
  const evidence = await fetch(base + '/evidence', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      generation: d.generation,
      mediaType: 'application/json',
      sha256: sha(content),
      content,
    }),
  });
  expect(evidence.status).toBe(201);
  await stack.actionQueue!.settle(d, 'dispatch', 'succeeded');
  const settled = await stack.get(
    '/v1/actions/' + String(created.body['actionId']),
    stack.cam(randomUUID()),
  );
  expect(settled.status).toBe(200);
  expect(settled.body['lifecycle']).toBe('succeeded');
  return {
    actionId: created.body['actionId'],
    sourceSha256: input.sha256,
    manifestSha256: artifact.sha256,
  };
}
