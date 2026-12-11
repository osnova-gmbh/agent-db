import { randomUUID } from 'node:crypto';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/release-manifest.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { httpJson, platformHeaders } from './publication-stack.helpers.ts';
import {
  startCapabilityAdministration,
  seedClaimInstallation,
  readClaimCapabilities,
  seedClaimModule,
} from './capability-administration.helpers.ts';

describe('canonical capability administration', () => {
  let f: Awaited<ReturnType<typeof startCapabilityAdministration>>;
  let path: string;
  beforeAll(async () => {
    f = await startCapabilityAdministration();
    path = `/v1/admin/tenants/${f.tenantId}/capability-grants`;
  }, 240_000);
  afterAll(async () => {
    await f?.stop();
  }, 120_000);
  const post = (body: unknown, key = randomUUID(), suffix = '') =>
    httpJson(f.endpoint, 'POST', path + suffix, body, platformHeaders(key));
  const input = (capability = 'records.read') => ({
    principalId: f.principalId,
    capability,
    scope: {},
  });

  it('retains the published canonical worker contract after additive administration migration', async () => {
    const compatibility = await f.observer.query(
      'SELECT core.claim_release_compatibility() AS value',
    );
    expect(compatibility.rows[0].value).toEqual({
      productVersion: '0.1.0',
      apiVersion: '0.1.0',
      schemaSurface: '000217__operator_bootstrap',
      queueSurface: '12.27.0/37',
      sdkSurface: '1/0.1.12',
      claimPayloadVersion: 2,
    });
    const physical = await f.observer.query(
      'SELECT identity FROM core.schema_migrations ORDER BY sequence DESC LIMIT 1',
    );
    expect(physical.rows[0].identity).toBe('000342__request_context_one_row_per_backend');
    const openapi = await f.observer.query(
      "SELECT version FROM core.component_versions WHERE component='openapi'",
    );
    expect(openapi.rows[0].version).toBe(RELEASE_MANIFEST.components.openapi);
  });

  it('persists one grant and replays without duplicate audit/outbox; rejects conflicts', async () => {
    const body = input(),
      key = randomUUID();
    const a = await post(body, key);
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({
      tenantId: f.tenantId,
      principalId: f.principalId,
      capability: 'records.read',
      scope: {},
      version: 1,
      revokedAt: null,
    });
    expect(await post(body, key)).toEqual(a);
    expect((await post(input('records.write'), key)).status).toBe(409);
    expect((await post(body)).status).toBe(409);
    const events = await f.observer.query(
      "SELECT count(*)::integer AS n FROM core.events WHERE type_key='capability.granted' AND payload->>'grantId'=$1",
      [a.body['grantId']],
    );
    expect(events.rows[0].n).toBe(1);
    const outbox = await f.observer.query(
      "SELECT count(*)::integer AS n FROM core.outbox_messages o JOIN core.events e ON e.event_id=(o.payload->>'eventId')::uuid WHERE e.type_key='capability.granted' AND e.payload->>'grantId'=$1",
      [a.body['grantId']],
    );
    expect(outbox.rows[0].n).toBe(1);
    const list = await httpJson(f.endpoint, 'GET', path, undefined, platformHeaders('list'));
    expect(list.status).toBe(200);
    expect(list.body['items']).toContainEqual(a.body);
  });
  it('changes fresh canonical claim authority and permanently revokes it', async () => {
    const target = await seedClaimInstallation(f),
      body = { installationId: target.installationId, capability: 'records.write', scope: {} };
    expect(await readClaimCapabilities(f, target.installationId, target.principalId)).toEqual([]);
    const key = randomUUID(),
      a = await post(body, key);
    expect(a.status).toBe(201);
    expect(await readClaimCapabilities(f, target.installationId, target.principalId)).toEqual([
      { name: 'records.write', scope: {} },
    ]);
    const revokeKey = randomUUID(),
      suffix = `/${a.body['grantId']}/revoke`;
    expect((await post({ expectedVersion: 2 }, randomUUID(), suffix)).status).toBe(409);
    const r = await post({ expectedVersion: 1 }, revokeKey, suffix);
    expect(r.status).toBe(200);
    expect(r.body['version']).toBe(2);
    expect(r.body['revokedAt']).toBeTruthy();
    expect(await post({ expectedVersion: 1 }, revokeKey, suffix)).toEqual(r);
    expect((await post({ expectedVersion: 1 }, randomUUID(), suffix)).status).toBe(409);
    expect(await post(body, key)).toEqual(a);
    expect(await readClaimCapabilities(f, target.installationId, target.principalId)).toEqual([]);
  });
  it('rejects cross-tenant target, ambiguous target, run scope, unauthenticated and ordinary tokens', async () => {
    expect(
      (await post({ ...input('records.other'), principalId: f.otherOperatorPrincipalId })).status,
    ).toBe(403);
    expect((await post({ ...input(), installationId: randomUUID() })).status).toBe(400);
    expect((await post({ ...input(), scope: { runId: randomUUID() } })).status).toBe(400);
    expect(
      (await post({ installationId: randomUUID(), capability: 'records.read', scope: {} })).status,
    ).toBe(404);
    expect((await httpJson(f.endpoint, 'POST', path, input(), {})).status).toBe(401);
    expect(
      (await httpJson(f.endpoint, 'GET', path, undefined, { authorization: 'Bearer ada' })).status,
    ).toBe(403);
    expect(
      (
        await httpJson(f.endpoint, 'POST', path, input('records.forbidden'), {
          authorization: 'Bearer ada',
          'idempotency-key': randomUUID(),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await httpJson(f.endpoint, 'GET', path, undefined, {
          authorization: 'Bearer worker-secret',
        })
      ).status,
    ).toBe(401);
    expect((await post(input(), randomUUID(), `/${randomUUID()}/revoke`)).status).toBe(400);
    expect(
      (await post({ expectedVersion: 1 }, randomUUID(), `/${randomUUID()}/revoke`)).status,
    ).toBe(404);
  });
  it('grants only exact installed module exports and removes their fresh claim authority', async () => {
    const target = await seedClaimInstallation(f),
      moduleKey = await seedClaimModule(f, target.installationId);
    const body = {
      installationId: target.installationId,
      capability: 'records.read',
      scope: { moduleKey },
    };
    expect((await post({ ...body, capability: 'records.write' })).status).toBe(403);
    expect((await post({ ...body, scope: { moduleKey: 'fixture.missing' } })).status).toBe(403);
    const grant = await post(body);
    expect(grant.status).toBe(201);
    expect(await readClaimCapabilities(f, target.installationId, target.principalId)).toEqual([
      { name: 'records.read', scope: { moduleKey } },
    ]);
    expect(
      (await post({ expectedVersion: 1 }, randomUUID(), `/${grant.body['grantId']}/revoke`)).status,
    ).toBe(200);
    expect(await readClaimCapabilities(f, target.installationId, target.principalId)).toEqual([]);
  });
  it('serializes simultaneous equivalent grants and supports bounded pagination', async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, () => post(input('records.concurrent'))),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(5);
    const first = await httpJson(
      f.endpoint,
      'GET',
      path + '?limit=1',
      undefined,
      platformHeaders('page'),
    );
    expect(first.status).toBe(200);
    expect(first.body['items']).toHaveLength(1);
    expect(first.body['nextCursor']).toBeTruthy();
    const second = await httpJson(
      f.endpoint,
      'GET',
      path + `?limit=1&after=${first.body['nextCursor']}`,
      undefined,
      platformHeaders('page2'),
    );
    expect(second.status).toBe(200);
    expect(second.body['items']).not.toEqual(first.body['items']);
  });
  it('requires explicit principal targeting when installations share an authority identity', async () => {
    const first = await seedClaimInstallation(f);
    await seedClaimInstallation(f, first.principalId);
    const body = { installationId: first.installationId, capability: 'records.shared', scope: {} };
    expect((await post(body)).status).toBe(400);
    expect(await readClaimCapabilities(f, first.installationId, first.principalId)).toEqual([]);
    expect(
      (await post({ principalId: first.principalId, capability: 'records.shared', scope: {} }))
        .status,
    ).toBe(201);
    expect(await readClaimCapabilities(f, first.installationId, first.principalId)).toEqual([
      { name: 'records.shared', scope: {} },
    ]);
  });
  it('rolls back grant, event, outbox and idempotency on a post-event failure', async () => {
    const before = await f.observer.query(
      'SELECT (SELECT count(*) FROM core.capability_grants) AS grants,(SELECT count(*) FROM core.events) AS events,(SELECT count(*) FROM core.outbox_messages) AS outbox,(SELECT count(*) FROM core.idempotency_records) AS keys',
    );
    process.env['AGENTDB_FAILPOINT'] = 'capability_grant_after_event';
    try {
      expect((await post(input('records.rollback'))).status).toBe(500);
    } finally {
      delete process.env['AGENTDB_FAILPOINT'];
    }
    const after = await f.observer.query(
      'SELECT (SELECT count(*) FROM core.capability_grants) AS grants,(SELECT count(*) FROM core.events) AS events,(SELECT count(*) FROM core.outbox_messages) AS outbox,(SELECT count(*) FROM core.idempotency_records) AS keys',
    );
    expect(after.rows).toEqual(before.rows);
  });
});
