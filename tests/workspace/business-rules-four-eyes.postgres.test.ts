import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { startQueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

type Body = Record<string, unknown>;

const FACTS_SCHEMA = { 'refund.amount_cents': { type: 'integer_cents' } };
const limitRule = (cents: number) => ({
  kind: 'predicate',
  when: { op: 'gt', field: 'refund.amount_cents', value: cents },
});

it('takes a rule change into effect only after a second principal approves it, and serves an attempt only its effective rules', async () => {
  const stack = await startQueryWaitStack({
    project: 'rules4eyes-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const { tenantA, tenantB, installationA: installationId, ada, approver, bev } = stack.ids;
    const grant = (tenant: string, principal: string, capability: string) =>
      stack.ownerQuery(
        `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability, scope)
         VALUES ($1, gen_random_uuid(), $2, $3, '{}'::jsonb)`,
        [tenant, principal, capability],
      );
    // The maker also holds governance.approve: four-eyes must still refuse her own change.
    await grant(tenantA!, ada!, 'governance.publish');
    await grant(tenantA!, ada!, 'governance.approve');
    await grant(tenantA!, approver!, 'governance.approve');
    await grant(tenantB!, bev!, 'governance.publish');
    await grant(tenantB!, bev!, 'governance.approve');

    const asAda = (path: string, body: Body) => stack.post(path, body, stack.ada(randomUUID()));
    const asChecker = (path: string, body: Body) =>
      stack.post(path, body, stack.approver(randomUUID()));
    const publish = (setKey: string, cents: number, rationale = `limit ${cents} (T2196)`) =>
      asAda('/v1/business-rules/publish', {
        setKey,
        factsSchema: FACTS_SCHEMA,
        ruleAst: limitRule(cents),
        effect: 'deny',
        rationale,
      });
    const bind = (setKey: string, version: number, extra: Body = { scopeLevel: 'tenant' }) =>
      asAda('/v1/business-rules/bind', { setKey, version, ...extra });
    const decision = async (id: Body) =>
      (
        await stack.ownerQuery(
          `SELECT coalesce(v.status, b.approval) AS state, coalesce(v.published_by, b.bound_by)::text AS maker,
                  coalesce(v.decided_by, b.decided_by)::text AS checker,
                  coalesce(v.decided_at, b.decided_at) IS NOT NULL AS decided, b.active
             FROM (SELECT 1) one
             LEFT JOIN core.business_rule_versions v ON v.version_id = $1::uuid
             LEFT JOIN core.business_rule_bindings b ON b.binding_id = $2::uuid`,
          [id['versionId'] ?? null, id['bindingId'] ?? null],
        )
      ).rows[0];

    // ---- A claimed attempt of tenant A's installation reads its effective rules. ----
    const admitted = await stack.post(
      '/v1/queries',
      { installationId, input: { text: 'rules' } },
      stack.ada(randomUUID()),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    const itemId = String(admitted.body['itemId']);
    const claimed = await stack.withOnlyFixtureDispatch(itemId, () =>
      stack.post(
        '/v1/worker/claims',
        { poolId: stack.ids.pool },
        stack.worker('worker-1', randomUUID()),
      ),
    );
    expect(claimed.status, JSON.stringify(claimed.body)).toBe(201);
    const work = parseClaimResource(claimed.body);
    const rulesPath = `/v1/worker/attempts/${work.attemptId}/business-rules`;
    const readRules = (headers: Record<string, string> = {}) =>
      stack.get(rulesPath, {
        ...stack.workerAttempt(work.token, randomUUID(), 'worker-1'),
        ...headers,
      });
    const effective = async (): Promise<string[]> => {
      const read = await readRules();
      expect(read.status, JSON.stringify(read.body)).toBe(200);
      expect(read.body).toMatchObject({ attemptId: work.attemptId });
      return (read.body['rules'] as Array<Body>)
        .map((r) => `${String(r['scopeLevel'])}:${String(r['setKey'])}:v${String(r['version'])}`)
        .sort();
    };
    expect(await effective()).toEqual([]);

    // ---- 1. A new version starts pending_approval; the maker cannot approve or reject it. ----
    const v1 = await publish('refund.limit', 50_000);
    expect(v1.status, JSON.stringify(v1.body)).toBe(201);
    expect(v1.body).toMatchObject({ version: 1, status: 'pending_approval', created: true });
    const v1Id = { versionId: String(v1.body['versionId']) };
    for (const path of ['/v1/business-rules/approve', '/v1/business-rules/reject']) {
      const own = await asAda(path, v1Id);
      expect(own.status, `${path} by maker ${JSON.stringify(own.body)}`).toBe(403);
      expect(own.body['code']).toBe('permission_denied');
    }
    // Without governance.approve, and from another tenant, nobody decides it either.
    const noCapability = await stack.post(
      '/v1/business-rules/approve',
      v1Id,
      stack.scanner(randomUUID()),
    );
    expect(noCapability.status).toBe(403);
    const foreign = await stack.post('/v1/business-rules/approve', v1Id, stack.bev(randomUUID()));
    expect(foreign.status).toBe(404);
    expect(await decision(v1Id)).toMatchObject({
      state: 'pending_approval',
      maker: ada,
      decided: false,
    });
    // A pending version cannot be bound.
    expect((await bind('refund.limit', 1)).status).toBe(409);
    // The body names exactly one change.
    expect((await asChecker('/v1/business-rules/approve', {})).status).toBe(400);
    expect(
      (await asChecker('/v1/business-rules/approve', { ...v1Id, bindingId: randomUUID() })).status,
    ).toBe(400);
    expect(
      (await asChecker('/v1/business-rules/approve', { versionId: randomUUID() })).status,
    ).toBe(404);

    // ---- 2. The checker's approval publishes it, once; it is audited. ----
    const approved = await asChecker('/v1/business-rules/approve', v1Id);
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body).toMatchObject({
      kind: 'version',
      versionId: v1Id.versionId,
      version: 1,
      state: 'published',
      proposedBy: ada,
      decidedBy: approver,
    });
    expect(Date.parse(String(approved.body['decidedAt']))).toBeGreaterThanOrEqual(
      Date.parse(String(approved.body['proposedAt'])),
    );
    const twice = await asChecker('/v1/business-rules/approve', v1Id);
    expect(twice.status).toBe(409);
    expect(twice.body['code']).toBe('invalid_transition');
    expect(await decision(v1Id)).toMatchObject({
      state: 'published',
      maker: ada,
      checker: approver,
      decided: true,
    });
    // Published but unbound: still not in effect.
    expect(await effective()).toEqual([]);

    // ---- 3. A binding is a change too: pending and hidden until approved. ----
    const b1 = await bind('refund.limit', 1);
    expect(b1.status, JSON.stringify(b1.body)).toBe(200);
    expect(b1.body).toMatchObject({ approval: 'pending_approval', created: true });
    const b1Id = { bindingId: String(b1.body['bindingId']) };
    expect((await bind('refund.limit', 1)).body).toMatchObject({ ...b1Id, created: false });
    expect(await effective()).toEqual([]);
    const clientActive = await stack.get('/v1/business-rules/active', stack.ada(randomUUID()));
    expect(clientActive.body['rules']).toEqual([]);
    expect((await asAda('/v1/business-rules/approve', b1Id)).status).toBe(403);
    const b1Approved = await asChecker('/v1/business-rules/approve', b1Id);
    expect(b1Approved.status, JSON.stringify(b1Approved.body)).toBe(200);
    expect(b1Approved.body).toMatchObject({
      kind: 'binding',
      state: 'approved',
      proposedBy: ada,
      decidedBy: approver,
      supersededBindingIds: [],
    });
    expect(await effective()).toEqual(['tenant:refund.limit:v1']);

    // ---- 4. The effective version stays in force until a new change is approved. ----
    const v2 = await publish('refund.limit', 20_000);
    expect(v2.body).toMatchObject({ version: 2, status: 'pending_approval' });
    const v2Id = { versionId: String(v2.body['versionId']) };
    expect(await effective()).toEqual(['tenant:refund.limit:v1']);
    expect((await asChecker('/v1/business-rules/approve', v2Id)).status).toBe(200);
    const b2 = await bind('refund.limit', 2);
    expect(b2.body).toMatchObject({ approval: 'pending_approval', supersededBindingIds: [] });
    const b2Id = { bindingId: String(b2.body['bindingId']) };
    expect(await effective()).toEqual(['tenant:refund.limit:v1']);
    // Reject cancels the binding; the current one stays.
    const rejected = await asChecker('/v1/business-rules/reject', b2Id);
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
    expect(rejected.body).toMatchObject({
      kind: 'binding',
      state: 'rejected',
      decidedBy: approver,
    });
    expect((await asChecker('/v1/business-rules/approve', b2Id)).status).toBe(409);
    expect(await decision(b2Id)).toMatchObject({ state: 'rejected', active: false });
    expect(await effective()).toEqual(['tenant:refund.limit:v1']);

    // ---- 5. Concurrent approvals decide a change exactly once. ----
    const b3 = await bind('refund.limit', 2);
    expect(b3.body).toMatchObject({ approval: 'pending_approval', created: true });
    const b3Id = { bindingId: String(b3.body['bindingId']) };
    const racers = await Promise.all(
      Array.from({ length: 6 }, () => asChecker('/v1/business-rules/approve', b3Id)),
    );
    expect(racers.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409, 409]);
    const winner = racers.find((r) => r.status === 200)!;
    expect(winner.body).toMatchObject({
      state: 'approved',
      supersededBindingIds: [b1Id.bindingId],
    });
    expect(await effective()).toEqual(['tenant:refund.limit:v2']);
    // Two pending bindings of one scope approved at once leave exactly one active binding.
    const v3 = await publish('refund.limit', 10_000);
    const v4 = await publish('refund.limit', 5_000);
    for (const v of [v3, v4])
      expect(
        (await asChecker('/v1/business-rules/approve', { versionId: String(v.body['versionId']) }))
          .status,
      ).toBe(200);
    const p3 = await bind('refund.limit', 3);
    const p4 = await bind('refund.limit', 4);
    const both = await Promise.all(
      [p3, p4].map((p) =>
        asChecker('/v1/business-rules/approve', { bindingId: String(p.body['bindingId']) }),
      ),
    );
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    const activeRows = await stack.ownerQuery(
      `SELECT v.version FROM core.business_rule_bindings b
         JOIN core.business_rule_versions v ON v.version_id = b.version_id
         JOIN core.business_rule_sets s ON s.set_id = v.set_id
        WHERE s.tenant_id = $1 AND s.set_key = 'refund.limit' AND b.active`,
      [tenantA],
    );
    expect(activeRows.rows).toHaveLength(1);
    const live = Number(activeRows.rows[0]!['version']);
    expect([3, 4]).toContain(live);
    expect(await effective()).toEqual([`tenant:refund.limit:v${live}`]);

    // ---- 6. A rejected version never takes effect and cannot be bound. ----
    const v5 = await publish('refund.limit', 1);
    const v5Id = { versionId: String(v5.body['versionId']) };
    const v5Rejected = await asChecker('/v1/business-rules/reject', v5Id);
    expect(v5Rejected.body).toMatchObject({
      kind: 'version',
      state: 'rejected',
      decidedBy: approver,
    });
    expect((await bind('refund.limit', 5)).status).toBe(409);
    // Proposing the same content again opens a new proposal instead of replaying the rejection.
    const v6 = await publish('refund.limit', 1);
    expect(v6.body).toMatchObject({ version: 6, status: 'pending_approval', created: true });

    // ---- 7. The attempt sees only its installation's and its tenant's effective rules. ----
    const agentRule = await publish('refund.agent', 7_000);
    await asChecker('/v1/business-rules/approve', {
      versionId: String(agentRule.body['versionId']),
    });
    for (const agentId of [installationId!, randomUUID()]) {
      const b = await bind('refund.agent', 1, { scopeLevel: 'agent', scopeAgentId: agentId });
      expect(
        (await asChecker('/v1/business-rules/approve', { bindingId: String(b.body['bindingId']) }))
          .status,
      ).toBe(200);
    }
    // Tenant B's own effective rule (proposed over HTTP, decided by the owner role here).
    const bRule = await stack.post(
      '/v1/business-rules/publish',
      {
        setKey: 'refund.tenant-b',
        factsSchema: FACTS_SCHEMA,
        ruleAst: limitRule(3),
        effect: 'deny',
        rationale: 'b',
      },
      stack.bev(randomUUID()),
    );
    expect(bRule.status, JSON.stringify(bRule.body)).toBe(201);
    await stack.ownerQuery(
      `UPDATE core.business_rule_versions SET status = 'published' WHERE version_id = $1::uuid`,
      [bRule.body['versionId']],
    );
    const bBind = await stack.post(
      '/v1/business-rules/bind',
      { setKey: 'refund.tenant-b', scopeLevel: 'tenant' },
      stack.bev(randomUUID()),
    );
    await stack.ownerQuery(
      `UPDATE core.business_rule_bindings SET approval = 'approved', active = true WHERE binding_id = $1::uuid`,
      [bBind.body['bindingId']],
    );
    const bActive = await stack.get('/v1/business-rules/active', stack.bev(randomUUID()));
    expect(bActive.body['rules']).toMatchObject([{ setKey: 'refund.tenant-b' }]);
    const full = await readRules();
    expect(full.status).toBe(200);
    const fullRules = full.body['rules'] as Array<Body>;
    expect(
      fullRules
        .map((r) => `${String(r['scopeLevel'])}:${String(r['setKey'])}:v${String(r['version'])}`)
        .sort(),
    ).toEqual(['agent:refund.agent:v1', `tenant:refund.limit:v${live}`]);
    for (const rule of fullRules) {
      expect(rule).toMatchObject({ versionId: expect.any(String), etag: expect.any(String) });
      expect(rule['setKey']).not.toBe('refund.tenant-b');
    }
    // Pending (v6) and rejected (v5) versions are never served.
    expect(fullRules.map((r) => r['version'])).not.toContain(5);
    expect(fullRules.map((r) => r['version'])).not.toContain(6);
    // ETag / 304, and a set filter.
    const etag = String(full.body['etag']);
    const notModified = await fetch(`${stack.apiBaseUrl()}${rulesPath}`, {
      headers: {
        ...stack.workerAttempt(work.token, randomUUID(), 'worker-1'),
        'if-none-match': etag,
      },
    });
    expect(notModified.status).toBe(304);
    expect(notModified.headers.get('etag')).toBe(etag);
    const filtered = await stack.get(`${rulesPath}?setKey=refund.agent`, {
      ...stack.workerAttempt(work.token, randomUUID(), 'worker-1'),
    });
    expect((filtered.body['rules'] as Body[]).map((r) => r['setKey'])).toEqual(['refund.agent']);
    // The tenant is the attempt's: a tenant header changes nothing.
    const headerTenant = await readRules({ 'x-agentdb-tenant-id': tenantB! });
    expect(headerTenant.body['etag']).toBe(etag);

    // ---- 8. Fail closed: no token, a wrong token, another attempt's path, a stale attempt. ----
    // (The attempt auth class answers an unknown token or attempt as a stale attempt.)
    const refused = async (path: string, headers: Record<string, string>, status: number) => {
      const read = await stack.get(path, headers);
      expect(read.status, `${path} ${JSON.stringify(read.body)}`).toBe(status);
      expect(read.body['rules']).toBeUndefined();
    };
    await refused(rulesPath, stack.worker('worker-1', randomUUID()), 401);
    await refused(rulesPath, stack.workerAttempt('f'.repeat(64), randomUUID(), 'worker-1'), 409);
    await refused(
      `/v1/worker/attempts/${randomUUID()}/business-rules`,
      stack.workerAttempt(work.token, randomUUID(), 'worker-1'),
      409,
    );
    await refused(rulesPath, stack.workerAttempt(work.token, randomUUID(), 'worker-2'), 409);
    await refused(rulesPath, stack.ada(randomUUID()), 401);
    await stack.ownerQuery(
      'UPDATE core.queue SET generation = generation + 1 WHERE item_id = $1::uuid',
      [itemId],
    );
    const superseded = await readRules();
    expect(superseded.status, JSON.stringify(superseded.body)).toBe(409);
    expect(superseded.body['code']).toBe('stale_attempt');
    await stack.ownerQuery(
      'UPDATE core.queue SET generation = generation - 1 WHERE item_id = $1::uuid',
      [itemId],
    );
    expect((await readRules()).status).toBe(200);
    await stack.expireFixtureAttempt(work.attemptId);
    const expired = await readRules();
    expect(expired.status).toBe(409);
    expect(expired.body).toMatchObject({ code: 'stale_attempt' });

    // ---- 9. The database refuses a bypass of the checker by the maker's own SQL. ----
    const api = new pg.Client(stack.apiConnection);
    await api.connect();
    try {
      const asMaker = async (sql: string, values: unknown[]) => {
        await api.query('BEGIN');
        try {
          await api.query(
            `SELECT set_config('agentdb.scope', 'tenant', true), set_config('agentdb.tenant_id', $1, true),
                    set_config('agentdb.principal_id', $2, true)`,
            [tenantA, ada],
          );
          await api.query(sql, values);
        } finally {
          await api.query('ROLLBACK');
        }
      };
      await expect(
        asMaker(
          `UPDATE core.business_rule_versions SET status = 'published' WHERE version_id = $1`,
          [v6.body['versionId']],
        ),
      ).rejects.toThrow(/permission_denied/);
      await expect(
        asMaker(`UPDATE core.business_rule_bindings SET active = true WHERE binding_id = $1`, [
          b2Id.bindingId,
        ]),
      ).rejects.toThrow(/permission_denied/);
      await expect(
        asMaker(`UPDATE core.business_rule_versions SET published_by = $2 WHERE version_id = $1`, [
          v6.body['versionId'],
          approver,
        ]),
      ).rejects.toThrow(/permission_denied/);
      await expect(
        asMaker(
          `INSERT INTO core.business_rule_bindings (tenant_id, version_id, scope_level, bound_by, active, approval)
           VALUES (core.current_tenant_id(), $1, 'tenant', core.current_principal_id(), true, 'approved')`,
          [v1Id.versionId],
        ),
      ).rejects.toThrow(/permission_denied/);
    } finally {
      await api.end();
    }
    expect(await decision({ versionId: String(v6.body['versionId']) })).toMatchObject({
      state: 'pending_approval',
    });
  } finally {
    await stack.stop();
  }
}, 240_000);
