import { rfc8785 } from '@agentdb/contracts';
import { createHash, randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
export async function assertNotificationAuthority(
  stack: GovernanceStack,
  route: Record<string, unknown>,
): Promise<void> {
  const notificationStack = { ...stack, ada: stack.cam };
  const transitions = await stack.post(
    '/v1/operational-attention/query',
    route,
    stack.cam(randomUUID()),
  );
  expect(transitions.status).toBe(200);
  const source = (transitions.body['items'] as Array<Record<string, unknown>>)[0]!['source'];
  const evidence = await finalizeArtifactViaApi(
    notificationStack,
    rfc8785(source),
    'notify-source',
    { mediaType: 'application/json' },
  );
  const manifest = await finalizeArtifactViaApi(
    notificationStack,
    '{"manifest":"attention-fixture"}',
    'notify-manifest',
    { mediaType: 'application/json' },
  );
  const attachment = {
    artifactId: evidence.artifactId,
    sha256: evidence.sha256,
    byteLength: evidence.byteLength,
    mediaType: 'application/json',
  };
  const ownLookup = await stack.post(
    '/v1/notification-artifacts/lookup',
    { sha256: manifest.sha256 },
    stack.cam(randomUUID()),
  );
  expect(ownLookup.status).toBe(200);
  expect((ownLookup.body['artifact'] as Record<string, unknown>)['artifactId']).toBe(
    manifest.artifactId,
  );
  const duplicate = await finalizeArtifactViaApi(
    notificationStack,
    '{\"manifest\":\"attention-fixture\"}',
    'notify-manifest-second',
    { mediaType: 'application/json' },
  );
  expect(duplicate.artifactId).toBe(manifest.artifactId);
  await stack.ownerQuery(
    "INSERT INTO core.provider_account_resources(tenant_id,provider,credential_account,resource_key) VALUES($1,'microsoft-teams','alerts','attention-fixture')",
    [stack.ids.tenantA],
  );
  const request = {
    provider: 'microsoft-teams',
    credentialAccount: 'alerts',
    operation: 'notification.send',
    idempotencyKey: 'notification-fixture',
    inputArtifactId: manifest.artifactId,
    inputSha256: manifest.sha256,
    inputAttachments: [attachment],
  };
  const forged = await finalizeArtifactViaApi(
    notificationStack,
    rfc8785({ ...(source as Record<string, unknown>), source_version: 'event:' + randomUUID() }),
    'forged-source',
    { mediaType: 'application/json' },
  );
  const denied = await stack.post(
    '/v1/actions',
    {
      ...request,
      idempotencyKey: 'forged-source',
      inputAttachments: [
        {
          artifactId: forged.artifactId,
          sha256: forged.sha256,
          byteLength: forged.byteLength,
          mediaType: 'application/json',
        },
      ],
    },
    stack.cam('forged-action'),
  );
  expect(denied.status, JSON.stringify(denied.body)).toBe(403);
  const created = await stack.post('/v1/actions', request, stack.cam('notification-create'));
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  expect(
    (await stack.post('/v1/actions', request, stack.cam('notification-create'))).body['actionId'],
  ).toBe(created.body['actionId']);
  for (const change of [
    { operation: 'voucher_ingestion' },
    { credentialAccount: 'finance' },
    { provider: 'lexware' },
  ])
    expect(
      (
        await stack.post(
          '/v1/actions',
          { ...request, ...change, idempotencyKey: randomUUID() },
          stack.cam(randomUUID()),
        )
      ).status,
    ).toBe(403);
  const privateArtifact = await finalizeArtifactViaApi(stack, 'private-invoice', 'private-invoice');
  expect(
    (await stack.get('/v1/artifacts/' + privateArtifact.artifactId, stack.cam(randomUUID())))
      .status,
  ).toBe(404);
  expect(
    (
      await stack.putContent(
        '/v1/artifact-uploads/' + privateArtifact.uploadId + '/content',
        'private-invoice',
        stack.cam(randomUUID()),
      )
    ).status,
  ).toBe(404);
  const replay = await stack.post(
    '/v1/artifact-uploads/' + manifest.uploadId + '/finalize',
    { sha256: manifest.sha256, byteLength: manifest.byteLength },
    stack.cam('notify-manifest-fin'),
  );
  expect(replay.status, JSON.stringify(replay.body)).toBe(200);
  expect(replay.body['artifactId']).toBe(manifest.artifactId);
  const unknown = await stack.post(
    '/v1/notification-artifacts/lookup',
    { sha256: privateArtifact.sha256 },
    stack.cam(randomUUID()),
  );
  expect(unknown.body['artifact']).toBeNull();
  const deliveryQuery = async (account = 'alerts') =>
    stack.post(
      '/v1/operational-attention/query',
      { ...route, credentialAccount: account },
      stack.cam(randomUUID()),
    );
  expect((await deliveryQuery('different-account')).status).toBe(403);
  const initial = await deliveryQuery();
  expect(initial.status, JSON.stringify(initial.body)).toBe(200);
  const firstEvent = (transitions.body['items'] as Array<Record<string, unknown>>)[0]!['eventId'];
  const visible = (page: Record<string, unknown>) =>
    (page['items'] as Array<Record<string, unknown>>).some(
      (item) => item['eventId'] === firstEvent,
    );
  expect(visible(initial.body)).toBe(true);
  const filtering = await stack.post(
    '/v1/actions',
    { ...request, idempotencyKey: 'notification-filter-fixture' },
    stack.cam('notification-filter-fixture'),
  );
  expect(filtering.status).toBe(201);
  for (const lifecycle of ['failed', 'reconciliation_required', 'succeeded']) {
    await stack.ownerQuery(
      'UPDATE core.actions SET lifecycle=$3 WHERE tenant_id=$1 AND action_id=$2',
      [stack.ids.tenantA, filtering.body['actionId'], lifecycle],
    );
    expect(visible((await deliveryQuery()).body)).toBe(lifecycle !== 'succeeded');
  }
  expect(
    visible(
      (await stack.post('/v1/operational-attention/query', route, stack.cam(randomUUID()))).body,
    ),
  ).toBe(true);
  expect(stack.actionQueue).toBeDefined();
  let claim = await stack.actionQueue!.claim('dispatch');
  for (let attempt = 0; attempt < 4 && claim?.actionId !== created.body['actionId']; attempt++)
    claim = await stack.actionQueue!.claim('dispatch');
  expect(claim?.actionId).toBe(created.body['actionId']);
  const headers = {
    authorization: 'Bearer ' + claim!.dispatchToken,
    'x-agentdb-correlation-id': randomUUID(),
  };
  const authority = await stack.get('/v1/provider-dispatches/' + claim!.attemptId, headers);
  expect(authority.status, JSON.stringify(authority.body)).toBe(200);
  const content = rfc8785({
    schema: 'teams.notification.provider-result.v1',
    action_id: created.body['actionId'],
    operation: 'notification.send',
    input_sha256: manifest.sha256,
    result: {
      source_sha256: evidence.sha256,
      marker: 'a'.repeat(64),
      delivery: { status: 'delivered', message_id: 'fixture-message', body_sha256: 'b'.repeat(64) },
    },
  });
  const evidenceBody = {
    generation: claim!.generation,
    mediaType: 'application/json',
    content,
    sha256: createHash('sha256').update(content).digest('hex'),
  };
  const saved = await stack.post(
    '/v1/provider-dispatches/' + claim!.attemptId + '/evidence',
    evidenceBody,
    headers,
  );
  expect(saved.status, JSON.stringify(saved.body)).toBe(201);
  const evidenceReplay = await stack.post(
    '/v1/provider-dispatches/' + claim!.attemptId + '/evidence',
    evidenceBody,
    headers,
  );
  expect(evidenceReplay.status).toBe(201);
  expect(evidenceReplay.body['artifactId']).toBe(saved.body['artifactId']);
  const readable = await stack.get(
    '/v1/artifacts/' + saved.body['artifactId'] + '/content',
    stack.cam(randomUUID()),
  );
  expect(readable.status, JSON.stringify(readable.body)).toBe(200);
  expect(readable.body['content']).toBe(content);
  expect(readable.body['sha256']).toBe(evidenceBody.sha256);
  const ownAction = await stack.get(
    '/v1/actions/' + created.body['actionId'],
    stack.cam(randomUUID()),
  );
  expect(ownAction.status).toBe(200);
  expect(ownAction.body['evidenceArtifacts']).toEqual([saved.body]);

  await stack.ownerQuery(
    "UPDATE core.capability_grants SET revoked_at=core.now() WHERE tenant_id=$1 AND principal_id=$2 AND capability='operational.attention.read'",
    [stack.ids.tenantA, stack.ids.cam],
  );
  expect((await stack.get('/v1/provider-dispatches/' + claim!.attemptId, headers)).status).toBe(
    403,
  );
  await stack.ownerQuery(
    "UPDATE core.capability_grants SET revoked_at=core.now() WHERE tenant_id=$1 AND principal_id=$2 AND capability='notification.send'",
    [stack.ids.tenantA, stack.ids.cam],
  );
  expect((await stack.get('/v1/provider-dispatches/' + claim!.attemptId, headers)).status).toBe(
    403,
  );
  expect(
    (await stack.get('/v1/artifacts/' + privateArtifact.artifactId, stack.cam(randomUUID())))
      .status,
  ).toBe(404);
}
