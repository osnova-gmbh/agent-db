import { createHash, randomUUID } from 'node:crypto';
import type { CoordinatorActionClaim } from '../../packages/application/src/index.ts';
import { expect } from 'vitest';
import { rfc8785 } from '@agentdb/contracts';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';

export async function startNotificationRecoveryFixture() {
  const stack = await startGovernanceStack('notification_recovery', 18877);
  await stack.ownerQuery(
    "UPDATE core.memberships SET role_name='tenant_admin' WHERE tenant_id=$1 AND principal_id=$2",
    [stack.ids.tenantA, stack.ids.ada],
  );
  await stack.ownerQuery(
    "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability) VALUES($1,gen_random_uuid(),$2,'discovery.scan')",
    [stack.ids.tenantA, stack.ids.ada],
  );
  const source = await stack.post(
    '/v1/mailbox-sources',
    {
      source: 'gmail:' + 'e'.repeat(64),
      namespace: 'invoice:test-account',
      checkpointKey: 'notification-recovery',
      scannerPrincipalId: stack.ids.ada,
    },
    stack.mailboxAdmin(randomUUID()),
  );
  expect(source.status, JSON.stringify(source.body)).toBe(201);
  const route = {
    namespace: 'invoice:test-account',
    installationId: stack.ids.installationA,
    sourceId: source.body['sourceId'],
    configurationSha256: 'a'.repeat(64),
    scanGeneration: 1,
  };
  await stack.ownerQuery(
    "UPDATE core.capability_grants SET revoked_at=core.now() WHERE tenant_id=$1 AND principal_id=$2 AND capability='action.execute'",
    [stack.ids.tenantA, stack.ids.cam],
  );
  for (const capability of ['operational.attention.read', 'operational.attention.observe'])
    await stack.ownerQuery(
      'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,$3,$4)',
      [stack.ids.tenantA, stack.ids.cam, capability, route],
    );
  await stack.ownerQuery(
    "INSERT INTO core.provider_operations(provider,operation,idempotent,has_status_lookup,risk_class,requires_approval) VALUES('microsoft-teams','notification.send',false,true,'low',false)",
  );
  await stack.ownerQuery(
    "UPDATE core.mailbox_queue_sources SET created_at=core.now()-interval '2 hours' WHERE source_id=$1",
    [route.sourceId],
  );
  expect(
    (await stack.post('/v1/operational-attention/observe', route, stack.cam(randomUUID()))).status,
  ).toBe(200);
  const transitions = await stack.post(
    '/v1/operational-attention/query',
    route,
    stack.cam(randomUUID()),
  );
  const canonical = (transitions.body['items'] as Array<Record<string, unknown>>)[0]!['source'];
  const sourceArtifact = await finalizeArtifactViaApi(
    { ...stack, ada: stack.cam },
    rfc8785(canonical),
    'recovery-source',
    { mediaType: 'application/json' },
  );
  const manifest = await finalizeArtifactViaApi(
    { ...stack, ada: stack.cam },
    '{"fixture":"immutable-notification-manifest"}',
    'recovery-manifest',
    { mediaType: 'application/json' },
  );
  return {
    stack,
    manifest,
    attachment: {
      artifactId: sourceArtifact.artifactId,
      sha256: sourceArtifact.sha256,
      byteLength: sourceArtifact.byteLength,
      mediaType: 'application/json',
    },
  };
}
export type RecoveryFixture = Awaited<ReturnType<typeof startNotificationRecoveryFixture>>;

export async function createHeldNotification(f: RecoveryFixture) {
  const { stack } = f;
  const account = 'alerts-' + randomUUID();
  await stack.ownerQuery(
    "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,'notification.send',$3)",
    [
      stack.ids.tenantA,
      stack.ids.cam,
      { provider: 'microsoft-teams', credentialAccount: account, operation: 'notification.send' },
    ],
  );
  const created = await stack.post(
    '/v1/actions',
    {
      provider: 'microsoft-teams',
      credentialAccount: account,
      operation: 'notification.send',
      idempotencyKey: randomUUID(),
      inputArtifactId: f.manifest.artifactId,
      inputSha256: f.manifest.sha256,
      inputAttachments: [f.attachment],
    },
    stack.cam(randomUUID()),
  );
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const actionId = String(created.body['actionId']);
  // Accelerate only this isolated fixture's retry counter. The real fetched-job
  // command must prove unclaimable delivery and project the canonical review.
  await stack.ownerQuery(
    `UPDATE pgboss.job j SET retry_count=retry_limit FROM core.action_queue_jobs q
    WHERE q.tenant_id=$1 AND q.action_id=$2 AND q.pgboss_job_id=j.id`,
    [stack.ids.tenantA, actionId],
  );
  let held = await stack.get('/v1/actions/' + actionId, stack.cam(randomUUID()));
  for (let n = 0; n < 8 && held.body['lifecycle'] === 'prepared'; n++) {
    expect(await stack.actionQueue!.claim('dispatch')).toBeUndefined();
    held = await stack.get('/v1/actions/' + actionId, stack.cam(randomUUID()));
  }
  expect(held.body).toMatchObject({ actionId, lifecycle: 'review_required', version: 2 });
  const resource = 'notification-recovery:' + actionId;
  await stack.ownerQuery(
    "INSERT INTO core.provider_account_resources VALUES($1,'microsoft-teams',$2,$3)",
    [stack.ids.tenantA, account, resource],
  );
  return { actionId, account, resource, original: created.body };
}
export async function resolveNotification(
  stack: GovernanceStack,
  actionId: string,
  key = randomUUID(),
  version = 2,
  member = false,
) {
  return stack.post(
    '/v1/actions/' + actionId + '/request-reconciliation',
    { expectedVersion: version },
    member ? stack.cam(key) : stack.ada(key),
  );
}
export async function projectReview(stack: GovernanceStack, actionId: string, reason: string) {
  await stack.ownerQuery(
    `WITH actor AS MATERIALIZED (SELECT core.begin_request('tenant',$1::uuid,$2::uuid,gen_random_uuid(),gen_random_uuid(),NULL))
    SELECT core.queue_project_action_review($1,$3,$4) FROM actor`,
    [stack.ids.tenantA, stack.ids.ada, actionId, reason],
  );
}

export async function settleDelivered(stack: GovernanceStack, claim: CoordinatorActionClaim) {
  const base = '/v1/provider-dispatches/' + claim.attemptId;
  const headers = {
    authorization: 'Bearer ' + claim.dispatchToken,
    'x-agentdb-correlation-id': randomUUID(),
  };
  const consumed = await stack.post(
    base + '/consume',
    { generation: claim.generation, inputSha256: claim.inputSha256 },
    headers,
  );
  expect(consumed.status, JSON.stringify(consumed.body)).toBe(200);
  const content = rfc8785({
    schema: 'teams.notification.provider-result.v1',
    action_id: claim.actionId,
    operation: 'notification.send',
    input_sha256: claim.inputSha256,
    result: { status: 'delivered', message_id: 'isolated-no-network' },
  });
  const evidence = await stack.post(
    base + '/evidence',
    {
      generation: claim.generation,
      mediaType: 'application/json',
      sha256: createHash('sha256').update(content).digest('hex'),
      content,
    },
    headers,
  );
  expect(evidence.status, JSON.stringify(evidence.body)).toBe(201);
  await stack.actionQueue!.settle(claim, 'dispatch', 'succeeded');
  expect(
    (await stack.get('/v1/actions/' + claim.actionId, stack.cam(randomUUID()))).body['lifecycle'],
  ).toBe('succeeded');
}
