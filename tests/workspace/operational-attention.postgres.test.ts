import { processingFixture } from './durable-processing.helpers.ts';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { assertNotificationAuthority } from './operational-attention-authority.helpers.ts';
let stack: GovernanceStack;
let route: Record<string, unknown>;
const source = 'gmail:' + 'e'.repeat(64);
async function observe(key: string) {
  const result = await stack.post('/v1/operational-attention/observe', route, stack.cam(key));
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body;
}
async function query(extra: Record<string, unknown> = {}) {
  const result = await stack.post(
    '/v1/operational-attention/query',
    { ...route, ...extra },
    stack.cam(randomUUID()),
  );
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body;
}
describe('canonical operational attention and narrow notification authority', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('attention', 18872);
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability) VALUES($1,gen_random_uuid(),$2,'discovery.scan')",
      [stack.ids.tenantA, stack.ids.ada],
    );
    const registered = await stack.post(
      '/v1/mailbox-sources',
      {
        source,
        namespace: 'invoice:test-account',
        checkpointKey: 'attention-test',
        scannerPrincipalId: stack.ids.ada,
      },
      stack.mailboxAdmin('attention-register'),
    );
    expect(registered.status, JSON.stringify(registered.body)).toBe(201);
    route = {
      namespace: 'invoice:test-account',
      installationId: stack.ids.installationA,
      sourceId: registered.body['sourceId'],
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
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,'notification.send',$3)",
      [
        stack.ids.tenantA,
        stack.ids.cam,
        {
          provider: 'microsoft-teams',
          credentialAccount: 'alerts',
          operation: 'notification.send',
        },
      ],
    );
    await stack.ownerQuery(
      "INSERT INTO core.provider_operations(provider,operation,idempotent,has_status_lookup,risk_class,requires_approval) VALUES('microsoft-teams','notification.send',false,true,'low',false) ON CONFLICT DO NOTHING",
    );
  }, 240000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);
  it('records one stale-source incident, replays immutable evidence, and preserves recovery anchor', async () => {
    await stack.ownerQuery(
      "UPDATE core.mailbox_queue_sources SET created_at=core.now()-interval '2 hours' WHERE source_id=$1",
      [route['sourceId']],
    );
    const concurrent = await Promise.all([
      observe('observe-failure'),
      observe('observe-concurrent'),
    ]);
    expect(concurrent.reduce((n, x) => n + Number(x['transitionsCreated']), 0)).toBe(1);
    const first = concurrent[0]!;
    expect(await observe('observe-failure')).toEqual(first);
    expect((await observe('observe-repeat'))['transitionsCreated']).toBe(0);
    const page = await query({ limit: 1 });
    const failure = (page['items'] as Record<string, unknown>[])[0]!;
    expect(failure['reasonCode']).toBe('discovery_stale');
    await stack.ownerQuery(
      'UPDATE core.mailbox_queue_sources SET last_scan_completed_at=core.now() WHERE source_id=$1',
      [route['sourceId']],
    );
    expect((await observe('observe-recovery'))['transitionsCreated']).toBe(1);
    const old = await query({ through: page['through'] });
    expect(old['items']).toEqual(page['items']);
    const recovered = await query({ after: page['through'] });
    const recovery = (recovered['items'] as Record<string, unknown>[])[0]!;
    expect(recovery['incidentAnchor']).toBe(failure['incidentAnchor']);
    expect(recovery['transitionKind']).toBe('recovery');
    const paged = await query({ limit: 1 });
    expect(paged['nextAfter']).toBe(failure['position']);
    const next = await query({ after: paged['nextAfter'], through: paged['through'], limit: 1 });
    expect((next['items'] as Record<string, unknown>[])[0]!['eventId']).toBe(recovery['eventId']);
    expect(next['nextAfter']).toBeNull();
    expect((await observe('observe-healthy'))['transitionsCreated']).toBe(0);
  });
  it('detects scoped pre-admission reviews and their canonical resolution', async () => {
    const key = 'mail-triage:' + 'b'.repeat(64);
    const state = {
      source,
      message_id: 'message-fixture',
      scan_generation: 1,
      decision: {
        outcome: 'review',
        reason_code: 'ambiguous_invoice',
        policy_revision: 'a'.repeat(64),
        input_sha256: 'b'.repeat(64),
      },
    };
    const saved = await stack.post(
      '/v1/discovery-checkpoints',
      { namespace: route['namespace'], key, expectedVersion: 0, state },
      stack.ada('triage-save'),
    );
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const start = await query();
    expect((await observe('triage-failure'))['transitionsCreated']).toBe(1);
    const failed = await query({ after: start['through'] });
    expect((failed['items'] as Record<string, unknown>[])[0]!['reasonCode']).toBe('intake_review');
    const resolved = await stack.post(
      '/v1/discovery-checkpoints',
      {
        namespace: route['namespace'],
        key,
        expectedVersion: 1,
        state: { ...state, decision: { ...state.decision, outcome: 'process' } },
      },
      stack.ada('triage-resolve'),
    );
    expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
    expect((await observe('triage-recovery'))['transitionsCreated']).toBe(1);
    const result = await query({ after: failed['through'] });
    expect((result['items'] as Record<string, unknown>[])[0]!['transitionKind']).toBe('recovery');
  });
  it('keeps fresh awaiting actions quiet and exposes failed actions with recovery', async () => {
    const fixture = processingFixture(stack);
    const admitted = await fixture.admit('attention-process-' + randomUUID());
    const action = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'finance',
        operation: 'succeed',
        idempotencyKey: randomUUID(),
        inputSha256: 'c'.repeat(64),
      },
      stack.ada(randomUUID()),
    );
    expect(action.status, JSON.stringify(action.body)).toBe(201);
    await stack.ownerQuery(
      "UPDATE core.processing_items SET state='paused',reason_code='awaiting_action',awaited_action_id=$2 WHERE processing_id=$1",
      [admitted.item['processingId'], action.body['actionId']],
    );
    expect((await observe('processing-awaiting'))['transitionsCreated']).toBe(0);
    await stack.ownerQuery(
      "UPDATE core.actions SET lifecycle='failed',version=version+1 WHERE action_id=$1",
      [action.body['actionId']],
    );
    const before = await query();
    expect((await observe('processing-failed'))['transitionsCreated']).toBe(1);
    const failed = await query({ after: before['through'] });
    const incident = (failed['items'] as Record<string, unknown>[])[0]!;
    expect(incident['reasonCode']).toBe('review_required');
    await stack.ownerQuery(
      "UPDATE core.processing_items SET state='completed',version=version+1,reason_code='invoice_assignment_verified' WHERE processing_id=$1",
      [admitted.item['processingId']],
    );
    expect((await observe('processing-complete'))['transitionsCreated']).toBe(1);
    const recovered = await query({ after: failed['through'] });
    expect((recovered['items'] as Record<string, unknown>[])[0]!['incidentAnchor']).toBe(
      incident['incidentAnchor'],
    );
  });
  it('denies ungranted routes and forged incidents even for tenant members', async () => {
    for (const change of [
      { sourceId: randomUUID() },
      { installationId: randomUUID() },
      { namespace: 'other' },
      { configurationSha256: 'b'.repeat(64) },
      { scanGeneration: 2 },
    ]) {
      const result = await stack.post(
        '/v1/operational-attention/query',
        { ...route, ...change },
        stack.cam(randomUUID()),
      );
      expect(result.status).toBe(403);
    }
    expect(
      (
        await stack.post(
          '/v1/operational-attention/observe',
          { ...route, reasonCode: 'forged' },
          stack.cam(randomUUID()),
        )
      ).status,
    ).toBe(400);
    expect(
      (await stack.post('/v1/operational-attention/query', route, stack.bev(randomUUID()))).status,
    ).toBe(403);
  });
  it('cannot forge discovery evidence through the legacy checkpoint route', async () => {
    const denied = await stack.post(
      '/v1/discovery-checkpoints',
      { namespace: route['namespace'], key: 'fake', expectedVersion: 0, state: {} },
      stack.cam(randomUUID()),
    );
    expect(denied.status).toBe(403);
  });
  it('permits only own notification artifacts and exact action destination', async () => {
    await assertNotificationAuthority(stack, route);
  });
});
