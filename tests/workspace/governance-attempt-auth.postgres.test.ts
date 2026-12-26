import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { startQueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

type Body = Record<string, unknown>;

const HOOKS = ['pre-agent', 'post-agent', 'pre-llm', 'post-llm', 'pre-tool', 'post-tool'] as const;
const DECISIONS = '/v1/governance/decisions';
const PATHS = [...HOOKS.map((hook) => `/v1/governance/hooks/${hook}`), DECISIONS];

function signalTypes(body: Body): string[] {
  return ((body['signals'] as Array<{ typeKey: string }> | undefined) ?? []).map((s) => s.typeKey);
}

it('lets a worker call governance hooks and decisions with its attempt credential, for its own run only', async () => {
  const stack = await startQueryWaitStack({
    project: 'govauth-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const { tenantA, tenantB, installationA: installationId, agent, worker1, worker2 } = stack.ids;
    const admit = async (text: string): Promise<string> => {
      const admitted = await stack.post(
        '/v1/queries',
        { installationId, input: { text } },
        stack.ada(randomUUID()),
      );
      expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
      return String(admitted.body['itemId']);
    };
    type Attempt = Awaited<ReturnType<typeof start>>;
    const start = async (itemId: string, subject = 'worker-1') => {
      const claimed = await stack.withOnlyFixtureDispatch(itemId, () =>
        stack.post(
          '/v1/worker/claims',
          { poolId: stack.ids.pool },
          stack.worker(subject, randomUUID()),
        ),
      );
      expect(claimed.status, JSON.stringify(claimed.body)).toBe(201);
      const work = parseClaimResource(claimed.body);
      expect(work.workItemId).toBe(itemId);
      const started = await stack.post(
        `/v1/worker/attempts/${work.attemptId}/executions`,
        { generation: work.generation },
        stack.workerAttempt(work.token, randomUUID(), subject),
      );
      expect(started.status, JSON.stringify(started.body)).toBe(201);
      const run = await stack.ownerQuery(
        'SELECT run_id::text AS run_id FROM core.work_attempts WHERE attempt_id = $1::uuid',
        [work.attemptId],
      );
      return {
        itemId,
        subject,
        attemptId: work.attemptId,
        token: work.token,
        generation: work.generation,
        executionId: String(started.body['executionId']),
        runId: String(run.rows[0]!['run_id']),
      };
    };
    const asAttempt = (a: Attempt, path: string, body: Body, extra: Record<string, string> = {}) =>
      stack.post(path, body, {
        ...stack.workerAttempt(a.token, randomUUID(), a.subject),
        ...extra,
      });
    const asAda = (path: string, body: Body) => stack.post(path, body, stack.ada(randomUUID()));
    const hookPath = (hook: (typeof HOOKS)[number]) => `/v1/governance/hooks/${hook}`;
    const decision = (requestId: string, extra: Body = {}) => ({
      requestId,
      ruleId: 'worker.decision',
      predictedAnswer: 'approve',
      predictedConfidence: 0.9,
      ...extra,
    });

    // A decision without a hook receipt names an active gating rule of the tenant; no hook
    // call here carries the fact that would match it.
    await stack.ownerQuery(
      `INSERT INTO core.governance_rules (tenant_id, rule_id, scope_level, hook_points, match,
         effect, rationale)
       VALUES ($1::uuid, 'worker.decision', 'tenant', ARRAY['post-agent'], '{"kind":"decision"}',
         'require_decision', 'A reviewer decides.')`,
      [tenantA],
    );

    // ---- All seven routes accept the attempt credential; the tenant is the attempt's. ----
    const a1 = await start(await admit('governed run'));
    for (const hook of HOOKS) {
      const called = await asAttempt(
        a1,
        hookPath(hook),
        { requestId: `seven-${hook}`, enforcementPoint: 'tool.audit', subjectId: a1.executionId },
        // A tenant header is not an input for an attempt caller.
        { 'x-agentdb-tenant-id': tenantB! },
      );
      expect(called.status, `${hook} ${JSON.stringify(called.body)}`).toBe(200);
      expect(called.body).toMatchObject({ hook, subjectId: a1.executionId, replayed: false });
    }
    const stored = await stack.ownerQuery(
      `SELECT tenant_id::text AS tenant, actor_id::text AS actor, count(*)::int AS n
         FROM core.governance_outcomes WHERE request_id LIKE 'seven-%' GROUP BY 1, 2`,
    );
    expect(stored.rows).toEqual([{ tenant: tenantA, actor: worker1, n: 6 }]);
    const recorded = await asAttempt(a1, DECISIONS, decision('seven-decision'));
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(200);
    const recordedRow = await stack.ownerQuery(
      `SELECT tenant_id::text AS tenant, subject_id::text AS subject, actor_id::text AS actor
         FROM core.governance_decisions WHERE decision_id = $1::uuid`,
      [recorded.body['decisionId']],
    );
    expect(recordedRow.rows).toEqual([{ tenant: tenantA, subject: a1.runId, actor: worker1 }]);
    // A body cannot name a tenant either.
    const bodyTenant = await asAttempt(a1, hookPath('pre-tool'), {
      requestId: 'body-tenant',
      tenantId: tenantB,
    });
    expect(bodyTenant.status).toBe(400);

    // ---- The client OIDC bearer keeps working on all seven routes. ----
    for (const hook of HOOKS) {
      const called = await asAda(hookPath(hook), { requestId: `client-${hook}` });
      expect(called.status, `${hook} ${JSON.stringify(called.body)}`).toBe(200);
    }
    const clientDecision = await asAda(DECISIONS, decision('client-decision'));
    expect(clientDecision.status, JSON.stringify(clientDecision.body)).toBe(200);
    const clientRow = await stack.ownerQuery(
      `SELECT subject_id, actor_id::text AS actor FROM core.governance_decisions
        WHERE decision_id = $1::uuid`,
      [clientDecision.body['decisionId']],
    );
    expect(clientRow.rows).toEqual([{ subject_id: null, actor: stack.ids.ada }]);

    // ---- Fail closed: no attempt token, a wrong token, another worker's bearer. ----
    for (const path of PATHS) {
      const body = path === DECISIONS ? decision('closed') : { requestId: 'closed' };
      const bare = await stack.post(path, body, stack.worker('worker-1', randomUUID()));
      expect(bare.status, `${path} without attempt token`).toBe(401);
      const wrong = await stack.post(
        path,
        body,
        stack.workerAttempt('f'.repeat(64), randomUUID(), 'worker-1'),
      );
      expect(wrong.status, `${path} wrong token`).toBe(401);
      const foreignBearer = await stack.post(
        path,
        body,
        stack.workerAttempt(a1.token, randomUUID(), 'worker-2'),
      );
      expect(foreignBearer.status, `${path} other worker bearer`).toBe(401);
    }

    // ---- Only the current generation: a superseded attempt fails closed. ----
    const old = await start(await admit('superseded'));
    await stack.ownerQuery(
      'UPDATE core.queue SET generation = generation + 1 WHERE item_id = $1::uuid',
      [old.itemId],
    );
    for (const path of PATHS) {
      const body = path === DECISIONS ? decision('superseded') : { requestId: 'superseded' };
      const superseded = await asAttempt(old, path, body);
      expect(superseded.status, `${path} ${JSON.stringify(superseded.body)}`).toBe(409);
      expect(superseded.body['code']).toBe('stale_attempt');
    }
    await stack.ownerQuery(
      'UPDATE core.queue SET generation = generation - 1 WHERE item_id = $1::uuid',
      [old.itemId],
    );
    expect((await asAttempt(old, hookPath('pre-agent'), { requestId: 'current' })).status).toBe(
      200,
    );
    // ---- An expired lease fails closed, before and after the sweep. ----
    await stack.ownerQuery(
      `UPDATE core.work_attempts SET lease_expires_at = clock_timestamp() - interval '1 second'
        WHERE attempt_id = $1::uuid`,
      [old.attemptId],
    );
    expect((await asAttempt(old, hookPath('pre-agent'), { requestId: 'lapsed' })).status).toBe(401);
    await stack.ownerQuery(
      `UPDATE core.work_attempts SET lease_expires_at = clock_timestamp() + interval '5 minutes'
        WHERE attempt_id = $1::uuid`,
      [old.attemptId],
    );
    await stack.expireFixtureAttempt(old.attemptId);
    for (const path of PATHS) {
      const body = path === DECISIONS ? decision('expired') : { requestId: 'expired' };
      expect((await asAttempt(old, path, body)).status, `${path} expired`).toBe(401);
    }

    // ---- Decisions and hooks of another run are refused. ----
    const other = await start(await admit('other run'), 'worker-2');
    const otherDecision = await asAttempt(other, DECISIONS, decision('other-run'));
    expect(otherDecision.status, JSON.stringify(otherDecision.body)).toBe(200);
    const otherId = String(otherDecision.body['decisionId']);
    const readOther = await asAttempt(a1, DECISIONS, { decisionId: otherId });
    expect(readOther.status).toBe(404);
    expect(readOther.body['code']).toBe('not_found');
    for (const subjectId of [other.runId, other.executionId, randomUUID()]) {
      const foreign = await asAttempt(a1, DECISIONS, decision('foreign-subject', { subjectId }));
      expect(foreign.status, JSON.stringify(foreign.body)).toBe(403);
      const hook = await asAttempt(a1, hookPath('pre-llm'), {
        requestId: 'foreign-subject',
        enforcementPoint: 'llm.call',
        subjectId,
      });
      expect(hook.status, JSON.stringify(hook.body)).toBe(403);
    }
    // The same requestId and ruleId name the caller's own run's decision, never another run's.
    const sameKey = await asAttempt(a1, DECISIONS, decision('other-run'));
    expect(sameKey.status).toBe(200);
    expect(sameKey.body['decisionId']).not.toBe(otherId);
    const otherWait = await stack.ownerQuery(
      `INSERT INTO core.waits (tenant_id, run_id, wait_kind, status)
       VALUES ($1::uuid, $2::uuid, 'human_decision', 'cancelled') RETURNING wait_id::text AS id`,
      [tenantA, other.runId],
    );
    const foreignWait = await asAttempt(
      a1,
      DECISIONS,
      decision('foreign-wait', { waitId: otherWait.rows[0]!['id'] }),
    );
    expect(foreignWait.status, JSON.stringify(foreignWait.body)).toBe(403);
    // A worker never resolves a decision.
    const selfResolve = await asAttempt(a1, DECISIONS, {
      decisionId: recorded.body['decisionId'],
      humanResolution: { answer: 'approve' },
    });
    expect(selfResolve.status).toBe(403);

    // ---- Recorder equals reader: every attempt of the run reads the stored resolution. ----
    const crossKey = decision('cross-worker');
    const crossed = await asAttempt(a1, DECISIONS, crossKey);
    expect(crossed.status).toBe(200);
    const crossId = String(crossed.body['decisionId']);
    const resolved = await asAda(DECISIONS, {
      decisionId: crossId,
      humanResolution: { answer: 'approve', note: 'checked' },
    });
    expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
    const resolution = { answer: 'approve', note: 'checked' };
    const readBy = async (a: Attempt) => {
      for (const body of [{ decisionId: crossId }, crossKey]) {
        const read = await asAttempt(a, DECISIONS, body);
        expect(read.status, JSON.stringify(read.body)).toBe(200);
        expect(read.body).toMatchObject({ decisionId: crossId, humanResolution: resolution });
        expect(read.body['resolvedAt']).toEqual(expect.any(String));
      }
    };
    await readBy(a1);
    // Per-worker principals: the continuation runs on worker-2, a different principal.
    await stack.expireFixtureAttempt(a1.attemptId);
    const a2 = await start(a1.itemId, 'worker-2');
    expect(a2.runId).toBe(a1.runId);
    expect(a2.attemptId).not.toBe(a1.attemptId);
    await readBy(a2);
    // A hook reserves only for the caller's own execution, not for an earlier attempt's.
    const earlier = await asAttempt(a2, hookPath('pre-llm'), {
      requestId: 'earlier-execution',
      enforcementPoint: 'llm.call',
      subjectId: a1.executionId,
    });
    expect(earlier.status).toBe(403);
    // Shared principal: the next continuation runs on worker-1, the recorder's principal.
    await stack.expireFixtureAttempt(a2.attemptId);
    const a3 = await start(a1.itemId, 'worker-1');
    expect(a3.runId).toBe(a1.runId);
    await readBy(a3);
    // The other run's worker-2 attempt has the reader's principal and still sees nothing.
    expect((await asAttempt(other, DECISIONS, { decisionId: crossId })).status).toBe(404);
    const otherKey = await asAttempt(other, DECISIONS, crossKey);
    expect(otherKey.status).toBe(200);
    expect(otherKey.body).toMatchObject({ humanResolution: null, resolvedAt: null });
    expect(otherKey.body['decisionId']).not.toBe(crossId);
    expect(worker2).not.toBe(worker1);

    // ---- Budget subjects come from the attempt: installation and its groups. ----
    const group = await stack.ownerQuery(
      `INSERT INTO core.agent_groups (tenant_id, slug, display_name)
       VALUES ($1::uuid, 'model-spenders', 'Model spenders') RETURNING group_id::text AS id`,
      [tenantA],
    );
    const groupId = String(group.rows[0]!['id']);
    await stack.ownerQuery(
      `INSERT INTO core.agent_group_members (tenant_id, group_id, principal_id)
       VALUES ($1::uuid, $2::uuid, $3::uuid)`,
      [tenantA, groupId, agent],
    );
    for (const [scopeType, scopeId, limit] of [
      ['agent', installationId, 1_000],
      ['agent_group', groupId, 5_000],
    ] as const) {
      await stack.ownerQuery(
        `INSERT INTO core.usage_budget_counters
           (scope_type, tenant_id, scope_id, window_kind, window_start, window_end, currency,
            token_limit)
         VALUES ($1, $2::uuid, $3::uuid, 'window', clock_timestamp() - interval '1 hour',
                 clock_timestamp() + interval '1 day', 'EUR', $4)`,
        [scopeType, tenantA, scopeId, limit],
      );
    }
    const counters = async () => {
      const rows = await stack.ownerQuery(
        `SELECT scope_type, tokens_reserved::int AS reserved, tokens_used::int AS used
           FROM core.usage_budget_counters WHERE tenant_id = $1::uuid ORDER BY scope_type`,
        [tenantA],
      );
      return Object.fromEntries(
        rows.rows.map((r) => [r['scope_type'], { reserved: r['reserved'], used: r['used'] }]),
      );
    };
    const c = await start(await admit('model spend'));
    const reserve = (requestId: string, extra: Body = {}) =>
      asAttempt(c, hookPath('pre-llm'), {
        requestId,
        enforcementPoint: 'llm.call',
        subjectId: c.executionId,
        usage: { tokens: 110 },
        ...extra,
      });
    // The Runtime's settle names its reservation: requestId model-spend:<callId>:settle,
    // reservationRequestId model-spend:<callId>, the same point and subject.
    const settle = (requestId: string, reservationRequestId = 'model-spend:call-1') =>
      asAttempt(c, hookPath('post-llm'), {
        requestId,
        reservationRequestId,
        enforcementPoint: 'llm.call',
        subjectId: c.executionId,
        usage: { tokens: 110, actualTokens: 90 },
      });
    const reserved = await reserve('model-spend:call-1');
    expect(reserved.status, JSON.stringify(reserved.body)).toBe(200);
    expect(reserved.body).toMatchObject({ outcome: 'allow', replayed: false, covered: false });
    expect(await counters()).toEqual({
      agent: { reserved: 110, used: 0 },
      agent_group: { reserved: 110, used: 0 },
    });
    // ---- A reserve replays. ----
    const replayedReserve = await reserve('model-spend:call-1');
    expect(replayedReserve.status).toBe(200);
    expect(replayedReserve.body).toMatchObject({ hook: 'pre-llm', replayed: true });
    expect(await counters()).toEqual({
      agent: { reserved: 110, used: 0 },
      agent_group: { reserved: 110, used: 0 },
    });
    // ---- A settle replays. ----
    const settled = await settle('model-spend:call-1:settle');
    expect(settled.status, JSON.stringify(settled.body)).toBe(200);
    expect(settled.body).toMatchObject({ hook: 'post-llm', replayed: false });
    const afterSettle = {
      agent: { reserved: 0, used: 90 },
      agent_group: { reserved: 0, used: 90 },
    };
    expect(await counters()).toEqual(afterSettle);
    const replayedSettle = await settle('model-spend:call-1:settle');
    expect(replayedSettle.body).toMatchObject({ hook: 'post-llm', replayed: true });
    expect(await counters()).toEqual(afterSettle);
    // ---- A reserve and a settle never collide. ----
    const settleOnReserve = await settle('model-spend:call-1');
    expect(settleOnReserve.status).toBe(409);
    expect(settleOnReserve.body['code']).toBe('idempotency_conflict');
    const reserveOnSettle = await reserve('model-spend:call-1:settle');
    expect(reserveOnSettle.status).toBe(409);
    expect(await counters()).toEqual(afterSettle);
    // Concurrent duplicates reserve once: both requests are held at the budget counters until
    // they queue (one on the counters, the other on the counters or on the outcome identity).
    const holder = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
    await holder.connect();
    let racing: Array<{ status: number; body: Body }>;
    try {
      await holder.query('BEGIN');
      await holder.query('SET LOCAL ROLE agentdb_owner');
      await holder.query(`SELECT set_config('agentdb.scope', 'platform', true)`);
      const held = await holder.query(
        'SELECT counter_id FROM core.usage_budget_counters WHERE tenant_id = $1::uuid FOR UPDATE',
        [tenantA],
      );
      expect(held.rowCount).toBe(2);
      const pending = Promise.all([reserve('model-spend:call-2'), reserve('model-spend:call-2')]);
      for (let tries = 0; ; tries += 1) {
        const waiting = await stack.ownerQuery(
          'SELECT count(*)::int AS n FROM pg_catalog.pg_locks WHERE NOT granted',
        );
        if (Number(waiting.rows[0]!['n']) >= 2) break;
        if (tries > 400) throw new Error('the duplicate reserves did not queue');
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      await holder.query('COMMIT');
      racing = await pending;
    } finally {
      await holder.end();
    }
    expect(racing.map((r) => r.status)).toEqual([200, 200]);
    expect(racing.map((r) => r.body['replayed']).sort()).toEqual([false, true]);
    expect(await counters()).toEqual({
      agent: { reserved: 110, used: 90 },
      agent_group: { reserved: 110, used: 90 },
    });
    // A body agentId or groupIds other than the attempt's are refused; matching ones pass.
    expect((await reserve('agent-mismatch', { agentId: randomUUID() })).status).toBe(403);
    expect((await reserve('group-mismatch', { groupIds: [randomUUID()] })).status).toBe(403);
    expect((await reserve('group-missing', { groupIds: [] })).status).toBe(403);
    expect(
      (await reserve('agent-match', { agentId: installationId, groupIds: [groupId] })).status,
    ).toBe(200);
    expect(await counters()).toEqual({
      agent: { reserved: 220, used: 90 },
      agent_group: { reserved: 220, used: 90 },
    });

    // ---- A budget-only model call is no coverage gap; other uncovered calls still are. ----
    const gaps = async (point: string) =>
      (
        await stack.ownerQuery(
          `SELECT count(*)::int AS n FROM core.signals
            WHERE tenant_id = $1::uuid AND signal_type_key = 'policy.coverage_gap'
              AND source_identity LIKE $2`,
          [tenantA, `coverage:${point}:%`],
        )
      ).rows[0]!['n'];
    for (const body of [reserved.body, settled.body, racing[0]!.body, racing[1]!.body])
      expect(signalTypes(body)).not.toContain('policy.coverage_gap');
    expect(await gaps('llm.call')).toBe(0);
    const unmetered = await asAttempt(c, hookPath('pre-llm'), {
      requestId: 'no-usage',
      enforcementPoint: 'llm.call',
      subjectId: c.executionId,
    });
    expect(signalTypes(unmetered.body)).toEqual(['policy.coverage_gap']);
    expect(await gaps('llm.call')).toBe(1);
    const tool = await asAttempt(c, hookPath('pre-tool'), {
      requestId: 'uncovered-tool',
      enforcementPoint: 'tool.search',
      subjectId: c.executionId,
    });
    expect(signalTypes(tool.body)).toEqual(['policy.coverage_gap']);
    // A tenant that declares llm.call as requiring coverage keeps its deny.
    await stack.ownerQuery(
      `INSERT INTO core.governance_enforcement_points (tenant_id, enforcement_point)
       VALUES ($1::uuid, 'llm.call')`,
      [tenantA],
    );
    const declared = await reserve('model-spend:declared');
    expect(declared.body).toMatchObject({ outcome: 'deny', reason: 'coverage_gap' });
    expect(signalTypes(declared.body)).toContain('policy.coverage_gap');
    expect(await counters()).toEqual({
      agent: { reserved: 220, used: 90 },
      agent_group: { reserved: 220, used: 90 },
    });

    // The client path keeps its own agent and groups.
    const client = await asAda(hookPath('pre-llm'), {
      requestId: 'client-spend',
      agentId: installationId,
      usage: { tokens: 5 },
    });
    expect(client.status, JSON.stringify(client.body)).toBe(200);
    expect(await counters()).toEqual({
      agent: { reserved: 225, used: 90 },
      agent_group: { reserved: 220, used: 90 },
    });

    // ---- A settle is bound to its own reservation (#549 finding 2). ----
    await stack.ownerQuery(
      `UPDATE core.governance_enforcement_points SET requires_coverage = false
        WHERE tenant_id = $1::uuid AND enforcement_point = 'llm.call'`,
      [tenantA],
    );
    const rival = await start(await admit('rival spend'));
    const rivalReserve = await asAttempt(rival, hookPath('pre-llm'), {
      requestId: 'model-spend:other-call',
      enforcementPoint: 'llm.call',
      subjectId: rival.executionId,
      usage: { tokens: 50 },
    });
    expect(rivalReserve.status, JSON.stringify(rivalReserve.body)).toBe(200);
    expect(rivalReserve.body).toMatchObject({ outcome: 'allow', replayed: false });
    const heldCounters = await counters();
    expect(heldCounters).toEqual({
      agent: { reserved: 275, used: 90 },
      agent_group: { reserved: 270, used: 90 },
    });
    // The reviewer's probe: an attempt that reserved nothing settles 1,000,000 tokens.
    const drain = (body: Body) =>
      asAttempt(c, hookPath('post-llm'), {
        requestId: 'drain-' + randomUUID(),
        enforcementPoint: 'llm.call',
        subjectId: c.executionId,
        usage: { tokens: 1_000_000, actualTokens: 0 },
        ...body,
      });
    const unnamed = await drain({});
    expect(unnamed.status, JSON.stringify(unnamed.body)).toBe(400);
    expect(unnamed.body['code']).toBe('validation_failed');
    // Another attempt's reservation is not this attempt's: not under its subject, and not
    // under the rival attempt's execution either.
    expect((await drain({ reservationRequestId: 'model-spend:other-call' })).status).toBe(404);
    expect(
      (
        await drain({
          reservationRequestId: 'model-spend:other-call',
          subjectId: rival.executionId,
        })
      ).status,
    ).toBe(403);
    // A settled reservation settles once.
    const again = await settle('model-spend:call-1:settle-again');
    expect(again.status).toBe(409);
    expect(again.body['code']).toBe('invalid_transition');
    // An unbound settle is refused also without an enforcement point.
    const pointless = await asAttempt(c, hookPath('post-llm'), {
      requestId: 'drain-pointless',
      usage: { tokens: 1_000_000 },
    });
    expect(pointless.status).toBe(400);
    expect(await counters()).toEqual(heldCounters);
    // The owner settles its reservation and releases at most what it reserved.
    const own = await asAttempt(rival, hookPath('post-llm'), {
      requestId: 'model-spend:other-call:settle',
      reservationRequestId: 'model-spend:other-call',
      enforcementPoint: 'llm.call',
      subjectId: rival.executionId,
      usage: { tokens: 1_000_000, actualTokens: 40 },
    });
    expect(own.status, JSON.stringify(own.body)).toBe(200);
    expect(await counters()).toEqual({
      agent: { reserved: 225, used: 130 },
      agent_group: { reserved: 220, used: 130 },
    });

    // ---- An unpriced model cannot bypass a cost-only budget (Runtime proof r10). ----
    // A reserve without usage.costMicros is denied under a cost budget of its currency, for
    // attempt and client callers alike, and no counter moves. Before the cost budget exists the
    // same reserves pass (the token-only reserves above), and priced reserves pass under it.
    const ledger = async () =>
      (
        await stack.ownerQuery(
          `SELECT scope_type, tokens_reserved::int AS tokens, cost_reserved_micros::int AS cost
             FROM core.usage_budget_counters WHERE tenant_id = $1::uuid ORDER BY scope_type`,
          [tenantA],
        )
      ).rows;
    const unpricedReserve = (requestId: string, usage: Body = { tokens: 10 }) =>
      asAttempt(c, hookPath('pre-llm'), {
        requestId,
        enforcementPoint: 'llm.call',
        subjectId: c.executionId,
        usage,
      });
    const unpricedClient = (requestId: string, usage: Body = { tokens: 10 }) =>
      asAda(hookPath('pre-llm'), { requestId, agentId: installationId, usage });
    const allowedBefore = await unpricedReserve('model-spend:unpriced-before');
    expect(allowedBefore.body, JSON.stringify(allowedBefore.body)).toMatchObject({
      outcome: 'allow',
    });
    await stack.ownerQuery(
      `INSERT INTO core.usage_budget_counters
         (scope_type, tenant_id, window_kind, window_start, window_end, currency, cost_limit_micros)
       VALUES ('tenant', $1::uuid, 'window', clock_timestamp() - interval '1 hour',
               clock_timestamp() + interval '1 day', 'EUR', 1000000)`,
      [tenantA],
    );
    const costBudgetOnly = await ledger();
    const denied = {
      outcome: 'deny',
      reason: 'cost_unbounded',
      winningRuleId: 'cost_unbounded',
      winningScope: 'tenant',
    };
    for (const answer of [
      await unpricedReserve('model-spend:unpriced'),
      await unpricedReserve('model-spend:unmetered', {}),
      await unpricedClient('client-unpriced'),
      await asAda(hookPath('pre-llm'), { requestId: 'client-no-usage', agentId: installationId }),
    ]) {
      expect(answer.status, JSON.stringify(answer.body)).toBe(200);
      expect(answer.body).toMatchObject(denied);
    }
    expect(await ledger()).toEqual(costBudgetOnly);
    // A denied reserve holds nothing, so there is nothing for a settle to release.
    const orphan = await asAttempt(c, hookPath('post-llm'), {
      requestId: 'model-spend:unpriced:settle',
      reservationRequestId: 'model-spend:unpriced',
      enforcementPoint: 'llm.call',
      subjectId: c.executionId,
      usage: { tokens: 10, actualTokens: 10 },
    });
    expect(orphan.status).toBe(404);
    expect(await ledger()).toEqual(costBudgetOnly);
    // Another currency's cost budget does not apply.
    const usd = await unpricedReserve('model-spend:unpriced-usd', { currency: 'USD', tokens: 10 });
    expect(usd.body).toMatchObject({ outcome: 'allow' });
    // Priced reserves pass and reserve their cost; costMicros 0 is a bound of 0.
    for (const answer of [
      await unpricedReserve('model-spend:priced', { tokens: 10, costMicros: 200_000 }),
      await unpricedReserve('model-spend:free', { tokens: 10, costMicros: 0 }),
      await unpricedClient('client-priced', { tokens: 5, costMicros: 100_000 }),
    ]) {
      expect(answer.status, JSON.stringify(answer.body)).toBe(200);
      expect(answer.body).toMatchObject({ outcome: 'allow' });
    }
    expect(await ledger()).toEqual([
      { scope_type: 'agent', tokens: 225 + 10 + 25, cost: 300_000 },
      { scope_type: 'agent_group', tokens: 220 + 10 + 20, cost: 200_000 },
      { scope_type: 'tenant', tokens: 25, cost: 300_000 },
    ]);
    // A priced reserve over the cost budget is still denied as exceeded.
    const over = await unpricedReserve('model-spend:over', { tokens: 1, costMicros: 800_000 });
    expect(over.body).toMatchObject({
      outcome: 'deny',
      reason: 'budget_exceeded',
      winningScope: 'tenant',
    });
    // Without the cost budget the unpriced reserve passes again.
    await stack.ownerQuery(
      `UPDATE core.usage_budget_counters SET cost_limit_micros = NULL
        WHERE tenant_id = $1::uuid AND scope_type = 'tenant'`,
      [tenantA],
    );
    expect((await unpricedReserve('model-spend:unpriced-after')).body).toMatchObject({
      outcome: 'allow',
    });
    expect((await unpricedClient('client-unpriced-after')).body).toMatchObject({
      outcome: 'allow',
    });

    // ---- An attempt's reservations are released when it ends, from the counters they hold
    // (#552 re-check residual): on failure, completion and the lease sweep. ----
    const reserveAs = (a: Attempt, requestId: string, usage: Body) =>
      asAttempt(a, hookPath('pre-llm'), {
        requestId,
        enforcementPoint: 'llm.call',
        subjectId: a.executionId,
        usage,
      });
    const settleAs = (a: Attempt, requestId: string, reservationRequestId: string, usage: Body) =>
      asAttempt(a, hookPath('post-llm'), {
        requestId,
        reservationRequestId,
        enforcementPoint: 'llm.call',
        subjectId: a.executionId,
        usage,
      });
    const held = async (requestId: string) =>
      (
        await stack.ownerQuery(
          `SELECT reserved_counters AS counters, reservation_attempt_id::text AS attempt,
                  reservation_released_at IS NOT NULL AS released
             FROM core.governance_outcomes WHERE tenant_id = $1::uuid AND request_id = $2`,
          [tenantA, requestId],
        )
      ).rows[0];
    const shifted = (rows: Body[], tokens: number): Body[] =>
      rows.map((r) => ({ ...r, tokens: Number(r['tokens']) + tokens }));
    // A call the attempt itself makes, as the attempt path would make it, straight to SQL: the
    // edge refuses an ended attempt before this, so this shows the database's own refusal.
    const sqlHook = (hook: string, input: Body) =>
      stack.ownerQuery(
        `SELECT core.evaluate_governance_hook($3, $4::jsonb) AS r
           FROM (SELECT set_config('agentdb.scope', 'tenant', true),
                        set_config('agentdb.tenant_id', $1, true),
                        set_config('agentdb.principal_id', $2, true)) context`,
        [tenantA, worker1, hook, JSON.stringify(input)],
      );
    // Each attempt below ends holding more than ten entries, three counters per reserve, so
    // the release meets every counter again and again (#561 review F1).
    const reserveEach = async (a: Attempt, prefix: string, amounts: number[]) => {
      for (const [n, tokens] of amounts.entries())
        expect((await reserveAs(a, `${prefix}-${n + 1}`, { tokens })).body).toMatchObject({
          outcome: 'allow',
        });
    };
    const entries = async (a: Attempt) =>
      (
        await stack.ownerQuery(
          `SELECT count(*)::int AS n FROM core.governance_outcomes o,
                  jsonb_array_elements(o.reserved_counters) e
            WHERE o.tenant_id = $1::uuid AND o.reservation_attempt_id = $2::uuid`,
          [tenantA, a.attemptId],
        )
      ).rows[0]!['n'];
    const asSql = (a: Attempt) => ({
      enforcementPoint: 'llm.call',
      subjectId: a.executionId,
      agentId: installationId,
      groupIds: [groupId],
      attemptId: a.attemptId,
      actorId: worker1,
    });
    const spent = async () =>
      (
        await stack.ownerQuery(
          `SELECT scope_type, tokens_used::int AS tokens, cost_used_micros::int AS cost
           FROM core.usage_budget_counters WHERE tenant_id = $1::uuid ORDER BY scope_type`,
          [tenantA],
        )
      ).rows;
    const beforeEnd = await ledger();
    const ending = await start(await admit('ending spend'));
    await reserveEach(ending, 'model-spend:end', [30, 20, 10, 10, 10, 10]);
    expect(await held('model-spend:end-1')).toMatchObject({
      attempt: ending.attemptId,
      released: false,
    });
    expect(
      ((await held('model-spend:end-1'))!['counters'] as Body[]).map((c) => c['tokens']),
    ).toEqual([30, 30, 30]);
    // A partial settle keeps the rest held until the attempt ends.
    const partial = await settleAs(ending, 'model-spend:end-2:settle', 'model-spend:end-2', {
      tokens: 5,
      actualTokens: 5,
    });
    expect(partial.status, JSON.stringify(partial.body)).toBe(200);
    expect(await ledger()).toEqual(shifted(beforeEnd, 30 + 20 - 5 + 40));
    expect(await entries(ending)).toBe(18);
    const afterPartial = await spent();
    // Only the five unsettled calls are charged. The sixth already reported actual usage.
    const expectedFailure = shifted(afterPartial, 30 + 40);
    const failed = await asAttempt(ending, `/v1/worker/attempts/${ending.attemptId}/fail`, {
      generation: ending.generation,
      retryable: false,
    });
    expect(failed.status, JSON.stringify(failed.body)).toBe(200);
    expect(await ledger()).toEqual(beforeEnd);
    for (let n = 1; n <= 6; n++)
      expect(await held(`model-spend:end-${n}`)).toMatchObject({ counters: [], released: true });
    expect(await spent()).toEqual(expectedFailure);
    // The ended attempt neither settles nor reserves any more: not at the edge, and not in SQL,
    // where a late settle of a released reservation is an invalid transition.
    const lateEdge = await settleAs(ending, 'model-spend:end-1:settle', 'model-spend:end-1', {
      tokens: 30,
      actualTokens: 0,
    });
    expect([401, 409]).toContain(lateEdge.status);
    const asEnding = asSql(ending);
    await expect(
      sqlHook('post-llm', {
        ...asEnding,
        requestId: 'model-spend:end-1:late',
        reservationRequestId: 'model-spend:end-1',
        usage: { tokens: 30, actualTokens: 0 },
      }),
    ).rejects.toThrow(/invalid_transition/);
    await expect(
      sqlHook('pre-llm', {
        ...asEnding,
        requestId: 'model-spend:after-end',
        usage: { tokens: 10 },
      }),
    ).rejects.toThrow(/stale_attempt/);
    expect(await ledger()).toEqual(beforeEnd);
    await expect(
      sqlHook('post-llm', {
        ...asEnding,
        requestId: 'model-spend:end-1:positive',
        reservationRequestId: 'model-spend:end-1',
        usage: { tokens: 30, actualTokens: 15, actualCostMicros: 125 },
      }),
    ).rejects.toThrow(/invalid_transition/);
    expect(await spent()).toEqual(expectedFailure);
    // Completion releases as well.
    const finishing = await start(await admit('finishing spend'));
    await reserveEach(finishing, 'model-spend:finish', [25, 10, 10, 10]);
    expect(await ledger()).toEqual(shifted(beforeEnd, 55));
    expect(await entries(finishing)).toBe(12);
    // A negative amount on a settle is refused before any counter moves (#561 review F2): the
    // edge refuses it, and so does the database for a caller that reaches it directly.
    for (const usage of [
      { tokens: -500_000, actualTokens: 0 },
      { tokens: 0, costMicros: -500_000, actualTokens: 0 },
      { tokens: 25, actualTokens: -5 },
      { tokens: 25, actualTokens: 0, actualCostMicros: -5 },
    ])
      await expect(
        sqlHook('post-llm', {
          ...asSql(finishing),
          requestId: 'model-spend:finish-1:negative',
          reservationRequestId: 'model-spend:finish-1',
          usage,
        }),
      ).rejects.toThrow(/validation_failed/);
    expect(await ledger()).toEqual(shifted(beforeEnd, 55));
    expect(
      ((await held('model-spend:finish-1'))!['counters'] as Body[]).map((c) => c['tokens']),
    ).toEqual([25, 25, 25]);
    const completed = await asAttempt(
      finishing,
      `/v1/worker/attempts/${finishing.attemptId}/complete`,
      {
        generation: finishing.generation,
        resultSha256: createHash('sha256').update('done').digest('hex'),
      },
    );
    expect(completed.status, JSON.stringify(completed.body)).toBe(200);
    expect(await ledger()).toEqual(beforeEnd);
    expect(await spent()).toEqual(expectedFailure);
    // So does the lease sweep for an attempt whose lease lapsed.
    const lapsing = await start(await admit('lapsing spend'));
    await reserveEach(lapsing, 'model-spend:lapse', [40, 10, 10, 10]);
    expect(await ledger()).toEqual(shifted(beforeEnd, 70));
    expect(await entries(lapsing)).toBe(12);
    expect(
      (await reserveAs(lapsing, 'model-spend:priced-lapse', { tokens: 1, costMicros: 125 })).body,
    ).toMatchObject({ outcome: 'allow' });
    await stack.expireFixtureAttempt(lapsing.attemptId);
    expect(await spent()).toEqual(
      shifted(expectedFailure, 71).map((r) => ({ ...r, cost: Number(r['cost']) + 125 })),
    );
    expect(await ledger()).toEqual(beforeEnd);
    for (let n = 1; n <= 4; n++)
      expect(await held(`model-spend:lapse-${n}`)).toMatchObject({ counters: [], released: true });
  } finally {
    await stack.stop();
  }
}, 240_000);
