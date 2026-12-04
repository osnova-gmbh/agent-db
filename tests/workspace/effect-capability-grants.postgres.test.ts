import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { httpJson, platformHeaders, tenantHeaders } from './publication-stack.helpers.ts';
import {
  startCapabilityAdministration,
  seedClaimInstallation,
  readClaimCapabilities,
} from './capability-administration.helpers.ts';
import {
  seedEffectArtifact,
  seedEffectReader,
  seedEffectSettingsModule,
  seedEffectEvent,
  assertInvalidDatabaseEffectScopes,
} from './effect-grant.helpers.ts';

describe('canonical effect-specific grant administration', () => {
  let f: Awaited<ReturnType<typeof startCapabilityAdministration>>;
  let path: string, reader: string, object: string, sibling: string;
  let visibleEvent: string, restrictedEvent: string, siblingEvent: string;
  let target: Awaited<ReturnType<typeof seedClaimInstallation>>;
  const post = (body: unknown, key = randomUUID(), suffix = '') =>
    httpJson(f.endpoint, 'POST', path + suffix, body, platformHeaders(key));
  const body = (capability: string, scope: unknown) => ({ principalId: reader, capability, scope });
  const revoke = (grant: Record<string, unknown>) =>
    post({ expectedVersion: 1 }, randomUUID(), `/${grant['grantId']}/revoke`);
  const member = () => tenantHeaders('https://idp.example', 'cam', f.tenantId, randomUUID());
  const timeline = (id = object, purpose = 'audit') =>
    httpJson(
      f.endpoint,
      'GET',
      `/v1/objects/${id}/timeline?purpose=${purpose}`,
      undefined,
      member(),
    );
  const settings = (installationId = target.installationId, write = false, version = 0) =>
    httpJson(
      f.endpoint,
      'POST',
      write ? '/v1/agent-settings' : '/v1/agent-settings/lookup',
      {
        installationId,
        settingsKey: 'effect-settings',
        ...(write
          ? {
              schemaKey: 'fixture.effect-settings.v1',
              expectedVersion: version,
              values: { enabled: true },
            }
          : {}),
      },
      member(),
    );

  beforeAll(async () => {
    f = await startCapabilityAdministration();
    path = `/v1/admin/tenants/${f.tenantId}/capability-grants`;
    reader = await seedEffectReader(f);
    object = await seedEffectArtifact(f);
    sibling = await seedEffectArtifact(f);
    visibleEvent = await seedEffectEvent(f, object, 'internal');
    restrictedEvent = await seedEffectEvent(f, object, 'restricted');
    siblingEvent = await seedEffectEvent(f, sibling, 'internal');
    target = await seedClaimInstallation(f);
    await seedEffectSettingsModule(f, target.installationId);
  }, 240_000);
  afterAll(async () => {
    await f?.stop();
  }, 120_000);

  it('persists exact object scope, normalizes timestamps and proves purpose, classification, sibling and revocation isolation through real HTTP', async () => {
    expect((await timeline()).status).toBe(404);
    const scope = {
      objectId: object,
      purpose: 'audit',
      maxClassification: 'internal',
      validFrom: '2026-01-01T02:00:00+02:00',
      validUntil: '2099-01-01T00:00:00Z',
    };
    const value = body('object.events.read', scope),
      key = randomUUID();
    const created = await post(value, key);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body['scope']).toEqual({
      ...scope,
      validFrom: '2026-01-01T00:00:00.000Z',
      validUntil: '2099-01-01T00:00:00.000Z',
    });
    expect(await post(value, key)).toEqual(created);
    expect(
      (await post(body('object.events.read', { ...scope, purpose: 'export' }), key)).status,
    ).toBe(409);
    const allowed = await timeline();
    expect(allowed.status).toBe(200);
    const events = allowed.body['items'] as Array<Record<string, unknown>>;
    expect(events.map((event) => event['eventId'])).toContain(visibleEvent);
    expect(events.map((event) => event['eventId'])).not.toContain(restrictedEvent);
    expect(events.map((event) => event['eventId'])).not.toContain(siblingEvent);
    expect(events.find((event) => event['eventId'] === visibleEvent)?.['payload']).toMatchObject({
      marker: 'internal-effect-proof',
    });
    expect((await timeline(sibling)).status).toBe(404);
    expect((await timeline(object, 'export')).status).toBe(404);
    expect((await revoke(created.body)).status).toBe(200);
    expect((await timeline()).status).toBe(404);
    expect(
      (await post({ expectedVersion: 1 }, randomUUID(), `/${created.body['grantId']}/revoke`))
        .status,
    ).toBe(409);
    expect(await post(value, key)).toEqual(created);
    expect((await timeline()).status).toBe(404);
    const low = await post(body('object.read', { objectId: object, maxClassification: 'public' }));
    expect(low.status).toBe(201);
    expect((await timeline()).status).toBe(404);
    await revoke(low.body);
    const read = await post(
      body('object.read', { objectId: object, maxClassification: 'internal' }),
    );
    expect(read.status).toBe(201);
    expect(
      ((await timeline()).body['items'] as Array<Record<string, unknown>>).map(
        (event) => event['eventId'],
      ),
    ).toContain(visibleEvent);
    await revoke(read.body);
  });

  it('rejects expired and future object authority through the owning effect', async () => {
    for (const window of [
      { validUntil: '2000-01-01T00:00:00Z' },
      { validFrom: '2099-01-01T00:00:00Z' },
    ]) {
      const grant = await post(body('object.read', { objectId: object, ...window }));
      expect(grant.status).toBe(201);
      expect((await timeline()).status).toBe(404);
      await revoke(grant.body);
    }
    // Docker's database clock can differ from the host clock. Observe the same
    // clock that enforces authority, without changing either system's time.
    const clock = await f.observer.query<{ deadline: Date }>(
      "SELECT clock_timestamp() + interval '3 seconds' AS deadline",
    );
    const deadline = clock.rows[0]!.deadline.toISOString();
    const live = await post(body('object.read', { objectId: object, validUntil: deadline }));
    expect(live.status).toBe(201);
    expect((await timeline()).status).toBe(200);
    await expect
      .poll(
        async () => {
          const expired = await f.observer.query<{ expired: boolean }>(
            'SELECT clock_timestamp() >= $1::timestamptz AS expired',
            [deadline],
          );
          return expired.rows[0]!.expired;
        },
        { timeout: 10000 },
      )
      .toBe(true);
    expect((await timeline()).status).toBe(404);
    await revoke(live.body);
  });

  it('grants read and write independently for one installation and denies fresh effects after revoke', async () => {
    const other = await seedClaimInstallation(f);
    expect((await settings()).status).toBe(403);
    expect((await settings(target.installationId, true)).status).toBe(403);
    const write = await post(
      body('agent.settings.write', { installationId: target.installationId }),
    );
    expect(write.status).toBe(201);
    expect((await settings()).status).toBe(403);
    const effect = await settings(target.installationId, true);
    expect(effect.status, JSON.stringify(effect.body)).toBe(200);
    expect(effect.body).toMatchObject({
      version: 1,
      values: { enabled: true },
      actorPrincipalId: reader,
    });
    const read = await post(body('agent.settings.read', { installationId: target.installationId }));
    expect(read.status).toBe(201);
    expect((await settings()).body['values']).toEqual({ enabled: true });
    expect((await settings(other.installationId)).status).toBe(403);
    expect((await settings(other.installationId, true)).status).toBe(403);
    await revoke(write.body);
    expect((await settings(target.installationId, true, 1)).status).toBe(403);
    expect((await settings()).status).toBe(200);
    await revoke(read.body);
    expect((await settings()).status).toBe(403);
    const stored = await f.observer.query(
      'SELECT count(*)::integer AS n FROM core.agent_settings_versions WHERE tenant_id=$1 AND installation_id=$2',
      [f.tenantId, target.installationId],
    );
    expect(stored.rows[0].n).toBe(1);
  });

  it('keeps effect scopes out of invocation claims and preserves grantee/effect distinction', async () => {
    const grantee = await seedClaimInstallation(f);
    const one = await post({
      installationId: grantee.installationId,
      capability: 'agent.settings.read',
      scope: { installationId: target.installationId },
    });
    const two = await post({
      installationId: grantee.installationId,
      capability: 'object.read',
      scope: { objectId: object },
    });
    expect(one.status).toBe(201);
    expect(two.status).toBe(201);
    expect(one.body['principalId']).toBe(grantee.principalId);
    expect(await readClaimCapabilities(f, grantee.installationId, grantee.principalId)).toEqual([]);
  });

  it('rejects missing and foreign resources, unsupported object types and unsafe shapes in both API and database', async () => {
    const caseObject = await httpJson(
      f.endpoint,
      'POST',
      '/v1/cases',
      { title: 'Not object-grant authority' },
      { authorization: 'Bearer ada', 'idempotency-key': randomUUID() },
    );
    expect(caseObject.status).toBe(201);
    for (const value of [
      body('action.execute', { objectId: object }),
      body('action.execute', { installationId: target.installationId }),
      body('object.read', { objectId: object, moduleKey: 'fixture.test' }),
      body('object.read', { objectId: object, installationId: target.installationId }),
      body('object.read', { objectId: object, unknown: true }),
      body('agent.settings.read', {
        installationId: target.installationId,
        validUntil: '2099-01-01T00:00:00Z',
      }),
      body('object.read', { objectId: caseObject.body['caseId'] }),
    ])
      expect((await post(value)).status).toBe(400);
    expect((await post(body('object.read', { objectId: randomUUID() }))).status).toBe(404);
    expect((await post(body('agent.settings.read', { installationId: randomUUID() }))).status).toBe(
      404,
    );
    const foreignTenant = randomUUID();
    await f.observer.query(
      "INSERT INTO core.tenants(tenant_id,slug,display_name,lifecycle) VALUES($1,$2,'Foreign effect tenant','active')",
      [foreignTenant, `foreign-${foreignTenant}`],
    );
    const foreign = await seedEffectArtifact(f, foreignTenant);
    expect((await post(body('object.read', { objectId: foreign }))).status).toBe(404);
    const foreignInstallation = await seedClaimInstallation({ ...f, tenantId: foreignTenant });
    expect(
      (
        await post(
          body('agent.settings.read', { installationId: foreignInstallation.installationId }),
        )
      ).status,
    ).toBe(404);
    await assertInvalidDatabaseEffectScopes(f, reader, object, target.installationId);
  });

  it('serializes scoped duplicates and rolls back grant, audit, outbox and replay records atomically', async () => {
    const value = body('object.events.read', { objectId: sibling, purpose: 'concurrent' });
    const results = await Promise.all(Array.from({ length: 4 }, () => post(value)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(3);
    const winner = results.find((r) => r.status === 201)!;
    const history = await f.observer.query(
      "SELECT (SELECT count(*)::integer FROM core.events WHERE type_key='capability.granted' AND payload->>'grantId'=$1) AS events,(SELECT count(*)::integer FROM core.outbox_messages o JOIN core.events e ON e.event_id=(o.payload->>'eventId')::uuid WHERE e.payload->>'grantId'=$1) AS outbox",
      [winner.body['grantId']],
    );
    expect(history.rows[0]).toEqual({ events: 1, outbox: 1 });
    const counts = () =>
      f.observer.query(
        'SELECT (SELECT count(*) FROM core.capability_grants) AS grants,(SELECT count(*) FROM core.events) AS events,(SELECT count(*) FROM core.outbox_messages) AS outbox,(SELECT count(*) FROM core.idempotency_records) AS keys',
      );
    const before = await counts();
    process.env['AGENTDB_FAILPOINT'] = 'capability_grant_after_event';
    try {
      expect(
        (await post(body('agent.settings.read', { installationId: target.installationId }))).status,
      ).toBe(500);
    } finally {
      delete process.env['AGENTDB_FAILPOINT'];
    }
    expect((await counts()).rows).toEqual(before.rows);
    process.env['AGENTDB_FAILPOINT'] = 'capability_grant_after_event';
    try {
      expect((await revoke(winner.body)).status).toBe(500);
    } finally {
      delete process.env['AGENTDB_FAILPOINT'];
    }
    expect((await counts()).rows).toEqual(before.rows);
    expect(
      (
        await f.observer.query('SELECT revoked_at FROM core.capability_grants WHERE grant_id=$1', [
          winner.body['grantId'],
        ])
      ).rows[0].revoked_at,
    ).toBeNull();
    const historical = await httpJson(
      f.endpoint,
      'GET',
      path,
      undefined,
      platformHeaders(randomUUID()),
    );
    expect(historical.status).toBe(200);
    expect(
      (historical.body['items'] as Array<Record<string, unknown>>).some(
        (row) =>
          row['revokedAt'] &&
          (row['scope'] as Record<string, unknown>)['installationId'] === target.installationId,
      ),
    ).toBe(true);
  });
});
