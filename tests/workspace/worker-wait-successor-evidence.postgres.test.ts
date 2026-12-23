import { createHash, randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { platformHeaders } from './publication-stack.helpers.ts';
import { startQueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

/**
 * Follow-up 9 over the real HTTP routes:
 *  - a worker opens a human wait on its own claimed case and task with its attempt credential,
 *    records the decision on it and parks; the client resolves, the task resumes, and the
 *    continuation reads the decision and the run's evidence its resume checkpoint references
 *    (a step result of an earlier, crashed execution and loop evidence), also after the
 *    continuation itself crashes and resumes from its own checkpoint;
 *  - another case, task or tenant, a stale generation, an expired lease, another run's artifact,
 *    another tenant's artifact and an unreferenced artifact all fail closed;
 *  - a decision without a hook receipt takes the obligations of the active, unexpired gating rule
 *    its ruleId names (the tenant's, else the system's), and fails closed without one; a decision
 *    on a hook receipt keeps the receipt's obligations;
 *  - a claim carries the agent's live core grants (scope {}), and nothing else.
 */
type Body = Record<string, unknown>;

const DECISIONS = '/v1/governance/decisions';

const sha = (value: string) => createHash('sha256').update(value).digest('hex');

it('lets a worker open its own human wait and a continuation read its run evidence', async () => {
  const stack = await startQueryWaitStack({
    project: 'waitfix-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const { tenantA, tenantB, installationA: installationId, agent, pool } = stack.ids;
    const ada = (path: string, body: Body, key = randomUUID()) =>
      stack.post(path, body, stack.ada(key));
    const created = async (answer: Promise<{ status: number; body: Body }>, status = 201) => {
      const { status: actual, body } = await answer;
      expect(actual, JSON.stringify(body)).toBe(status);
      return body;
    };
    const admit = async (extra: Body = {}): Promise<string> =>
      String(
        (
          await created(
            ada('/v1/queries', { installationId, input: { text: 'approve' }, ...extra }),
            202,
          )
        )['itemId'],
      );
    type Attempt = Awaited<ReturnType<typeof start>>;
    const claim = (itemId: string, subject: string, key = randomUUID()) =>
      stack.withOnlyFixtureDispatch(itemId, () =>
        stack.post('/v1/worker/claims', { poolId: pool }, stack.worker(subject, key)),
      );
    const start = async (itemId: string, subject = 'worker-1') => {
      const claimed = await created(claim(itemId, subject));
      const work = parseClaimResource(claimed);
      expect(work.workItemId).toBe(itemId);
      const started = await created(
        stack.post(
          `/v1/worker/attempts/${work.attemptId}/executions`,
          { generation: work.generation },
          stack.workerAttempt(work.token, randomUUID(), subject),
        ),
      );
      return { ...work, claimed, subject, executionId: String(started['executionId']) };
    };
    const as = (a: Attempt, path: string, body: Body, key = randomUUID()) =>
      stack.post(path, body, stack.workerAttempt(a.token, key, a.subject));
    const read = (a: Attempt, artifactId: string) =>
      stack.get(
        `/v1/worker/attempts/${a.attemptId}/artifacts/${artifactId}`,
        stack.workerAttempt(a.token, randomUUID(), a.subject),
      );
    // An execution artifact and the evidence ref the Runtime keeps for it in a checkpoint.
    const store = async (a: Attempt, content: string) => {
      const stored = await created(
        as(a, `/v1/worker/executions/${a.executionId}/artifacts`, {
          generation: a.generation,
          mediaType: 'application/json',
          content,
        }),
      );
      const id = String(stored['artifactId']);
      return {
        id,
        ref: {
          id,
          size: Buffer.byteLength(content),
          mime_type: 'application/json',
          metadata: { hash: sha(content) },
        },
      };
    };

    // ---- A case with two tasks, a second case, and a case of tenant B. ----
    const caseId = String((await created(ada('/v1/cases', { title: 'Approval' })))['caseId']);
    const task = async (c: string) =>
      String((await created(ada(`/v1/cases/${c}/tasks`, { title: 'Approve' })))['taskId']);
    const taskId = await task(caseId);
    const otherTask = await task(caseId);
    const otherCase = String((await created(ada('/v1/cases', { title: 'Other' })))['caseId']);
    const otherCaseTask = await task(otherCase);
    const tenantBCase = String(
      (await created(stack.post('/v1/cases', { title: 'B' }, stack.bev(randomUUID()))))['caseId'],
    );

    // ---- An artifact of another run and one of tenant B, both referenced below. ----
    const foreign = await start(await admit());
    const foreignArtifact = await store(foreign, JSON.stringify({ run: 'other' }));
    await created(
      as(foreign, `/v1/worker/attempts/${foreign.attemptId}/complete`, {
        generation: foreign.generation,
        resultSha256: sha('done'),
      }),
      200,
    );
    const bText = JSON.stringify({ tenant: 'b' });
    const bUpload = await created(
      stack.post(
        '/v1/artifact-uploads',
        {
          mediaType: 'application/json',
          classification: 'internal',
          sha256: sha(bText),
          byteLength: Buffer.byteLength(bText),
        },
        stack.bev(randomUUID()),
      ),
    );
    await created(
      stack.putContent(
        `/v1/artifact-uploads/${String(bUpload['uploadId'])}/content`,
        bText,
        stack.bev(randomUUID()),
      ),
      200,
    );
    const bArtifact = await created(
      stack.post(
        `/v1/artifact-uploads/${String(bUpload['uploadId'])}/finalize`,
        { sha256: sha(bText), byteLength: Buffer.byteLength(bText) },
        stack.bev(randomUUID()),
      ),
      200,
    );
    const bId = String(bArtifact['artifactId']);
    const bRef = {
      id: bId,
      size: Buffer.byteLength(bText),
      mime_type: 'application/json',
      metadata: { hash: sha(bText) },
    };

    // ---- The approval run: the first execution writes a step result, then crashes. ----
    const itemId = await admit({ caseId, taskId });
    const first = await start(itemId);
    const step = await store(first, JSON.stringify({ step: 'extract', ok: true }));
    const unreferenced = await store(first, JSON.stringify({ step: 'scratch' }));
    // A lapsed lease fails closed before the sweep; then the execution crashes for good.
    await stack.ownerQuery(
      `UPDATE core.work_attempts SET lease_expires_at = clock_timestamp() - interval '1 second'
        WHERE attempt_id = $1::uuid`,
      [first.attemptId],
    );
    const lapsed = await as(first, `/v1/cases/${caseId}/waits`, { kind: 'human', taskId });
    expect(lapsed.status, JSON.stringify(lapsed.body)).toBe(401);
    // The attempt routes answer a lapsed lease as a stale attempt.
    expect((await read(first, step.id)).body).toMatchObject({ code: 'stale_attempt' });
    await stack.expireFixtureAttempt(first.attemptId).catch(async () => {
      // The coordinator's own sweep may expire the lapsed attempt first.
      const swept = await stack.ownerQuery(
        'SELECT lifecycle FROM core.work_attempts WHERE attempt_id = $1::uuid',
        [first.attemptId],
      );
      expect(swept.rows).toEqual([{ lifecycle: 'expired' }]);
    });
    const second = await start(itemId, 'worker-2');
    expect(second.runId).toBe(first.runId);
    expect(second.generation).toBe(first.generation + 1);
    const loopInitial = await store(second, JSON.stringify({ loop: 'initial' }));

    // ---- createWait with the attempt credential fails closed outside the claimed item. ----
    const waitPath = (c: string) => `/v1/cases/${c}/waits`;
    const refused = async (c: string, body: Body, status: number, a: Attempt = second) => {
      const answer = await as(a, waitPath(c), body);
      expect(answer.status, `${c} ${JSON.stringify(body)} ${JSON.stringify(answer.body)}`).toBe(
        status,
      );
      return answer.body;
    };
    await refused(otherCase, { kind: 'human' }, 403);
    await refused(otherCase, { kind: 'human', taskId: otherCaseTask }, 403);
    await refused(caseId, { kind: 'human', taskId: otherTask }, 403);
    await refused(tenantBCase, { kind: 'human' }, 403);
    await refused(caseId, { kind: 'api', taskId }, 403);
    // A superseded generation.
    await stack.ownerQuery('UPDATE core.queue SET generation = generation + 1 WHERE item_id = $1', [
      itemId,
    ]);
    expect((await refused(caseId, { kind: 'human', taskId }, 409))['code']).toBe('stale_attempt');
    expect((await read(second, loopInitial.id)).status).toBe(404);
    await stack.ownerQuery('UPDATE core.queue SET generation = generation - 1 WHERE item_id = $1', [
      itemId,
    ]);
    // No attempt token, a wrong token, another worker's bearer.
    const bare = await stack.post(
      waitPath(caseId),
      { kind: 'human', taskId },
      stack.worker('worker-2', randomUUID()),
    );
    expect(bare.status).toBe(401);
    const wrong = await stack.post(
      waitPath(caseId),
      { kind: 'human', taskId },
      stack.workerAttempt('f'.repeat(64), randomUUID(), 'worker-2'),
    );
    expect(wrong.status).toBe(401);
    const foreignBearer = await stack.post(
      waitPath(caseId),
      { kind: 'human', taskId },
      stack.workerAttempt(second.token, randomUUID(), 'worker-1'),
    );
    expect(foreignBearer.status).toBe(401);
    const none = await stack.ownerQuery(
      'SELECT count(*)::int AS n FROM core.waits WHERE tenant_id IN ($1::uuid, $2::uuid)',
      [tenantA, tenantB],
    );
    expect(none.rows[0]!['n']).toBe(0);

    // ---- The worker opens its human wait; a replay answers the same wait. Named without a
    // task, the wait of a task item is a wait of that task, never of the whole case (#553 L2).
    const waitKey = randomUUID();
    const wait = await created(as(second, waitPath(caseId), { kind: 'human' }, waitKey));
    expect(wait).toMatchObject({ caseId, taskId, kind: 'human', lifecycle: 'pending' });
    const waitId = String(wait['waitId']);
    expect(await created(as(second, waitPath(caseId), { kind: 'human' }, waitKey))).toEqual(wait);
    const row = await stack.ownerQuery(
      `SELECT tenant_id::text AS tenant, run_id::text AS run, work_item_id::text AS item,
              attempt_id::text AS attempt, task_id::text AS task, wait_kind AS kind
         FROM core.waits WHERE wait_id = $1`,
      [waitId],
    );
    expect(row.rows).toEqual([
      {
        tenant: tenantA,
        run: second.runId,
        item: itemId,
        attempt: second.attemptId,
        task: taskId,
        kind: 'human_decision',
      },
    ]);
    // A client keeps opening waits with its own bearer, on its own cases only.
    const clientWait = await created(ada(waitPath(otherCase), { kind: 'human' }));
    expect(clientWait).toMatchObject({ caseId: otherCase, kind: 'human' });
    expect(
      (await stack.post(waitPath(caseId), { kind: 'human' }, stack.bev(randomUUID()))).status,
    ).toBe(404);
    await created(
      stack.post(`/v1/waits/${String(clientWait['waitId'])}/cancel`, {}, stack.ada(randomUUID())),
      200,
    );

    // ---- The decision on the wait takes the review obligation of its gating rule. ----
    const reviewer = String(
      (
        await created(
          stack.post(
            '/v1/admin/principals/resolve',
            {
              issuer: 'https://idp.example',
              subject: 'a2-approver',
              kind: 'user',
              displayName: 'Approver',
            },
            platformHeaders(randomUUID()),
          ),
          200,
        )
      )['principalId'],
    );
    await created(
      stack.post(
        '/v1/admin/memberships',
        { tenantId: tenantA, principalId: reviewer, role: 'member' },
        platformHeaders(randomUUID()),
      ),
    );
    // A rule of the tenant, or of the system when the tenant is null; no pre-agent hook runs here.
    const rule = (tenant: string | null, ruleId: string, effect: string, extra: Body = {}) =>
      stack.ownerQuery(
        `INSERT INTO core.governance_rules (tenant_id, rule_id, scope_level, hook_points, match,
           effect, rationale, obligations, status, expires_at)
         VALUES ($1::uuid, $2, CASE WHEN $1::uuid IS NULL THEN 'system' ELSE 'tenant' END,
           ARRAY[$3::text], $4::jsonb, $5, 'A named approver decides.', $6::jsonb, $7, $8)`,
        [
          tenant,
          ruleId,
          extra['hook'] ?? 'pre-agent',
          JSON.stringify(extra['match'] ?? {}),
          effect,
          JSON.stringify(extra['obligations'] ?? {}),
          extra['status'] ?? 'active',
          extra['expiresAt'] ?? null,
        ],
      );
    const obligations = { review: { eligible: { principals: [reviewer] } } };
    const adaReviews = { review: { eligible: { principals: [stack.ids.ada] } } };
    await rule(tenantA, 'worker.approval', 'require_decision', { obligations });
    await rule(null, 'worker.approval', 'require_review', { obligations: adaReviews });
    const decided = await created(
      as(second, DECISIONS, {
        requestId: 'approval-1',
        ruleId: 'worker.approval',
        predictedAnswer: 'approve',
        waitId,
      }),
      200,
    );
    const decisionId = String(decided['decisionId']);
    const stored = await stack.ownerQuery(
      'SELECT obligations, wait_id::text AS wait FROM core.governance_decisions WHERE decision_id = $1',
      [decisionId],
    );
    expect(stored.rows).toEqual([{ obligations, wait: waitId }]);
    const obligationsOf = async (decision: Body) =>
      (
        await stack.ownerQuery(
          'SELECT obligations FROM core.governance_decisions WHERE decision_id = $1',
          [decision['decisionId']],
        )
      ).rows[0]?.['obligations'];
    // Without a tenant rule of that id, the system's rule applies.
    await rule(null, 'system.approval', 'require_review', { obligations: adaReviews });
    const bySystem = await created(
      as(second, DECISIONS, { requestId: 'approval-system', ruleId: 'system.approval' }),
      200,
    );
    expect(await obligationsOf(bySystem)).toEqual(adaReviews);

    // ---- A ruleId naming no active, unexpired require_review or require_decision rule fails
    // closed: unknown, expired, retired, trial, not gating, or another tenant's. ----
    const expiredAt = new Date(Date.now() - 60_000).toISOString();
    await rule(tenantA, 'worker.lapsed', 'require_decision', { expiresAt: expiredAt });
    await rule(tenantA, 'worker.retired', 'require_review', { status: 'retired' });
    await rule(tenantA, 'worker.trial', 'require_decision', { status: 'trial' });
    await rule(tenantA, 'worker.allowed', 'allow');
    await rule(tenantB, 'worker.elsewhere', 'require_decision');
    for (const ruleId of [
      'worker.unknown',
      'worker.lapsed',
      'worker.retired',
      'worker.trial',
      'worker.allowed',
      'worker.elsewhere',
    ]) {
      for (const refused of [
        await as(second, DECISIONS, { requestId: 'approval-refused', ruleId, waitId }),
        await ada(DECISIONS, { requestId: 'approval-refused', ruleId }),
      ]) {
        expect(refused.status, `${ruleId} ${JSON.stringify(refused.body)}`).toBe(404);
        expect(refused.body).toMatchObject({ code: 'not_found' });
      }
    }
    const noneRefused = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.governance_decisions WHERE request_id = 'approval-refused'`,
    );
    expect(noneRefused.rows).toEqual([{ n: 0 }]);

    // ---- A decision on a hook receipt is that receipt, with the receipt's obligations. ----
    await rule(tenantA, 'worker.gate', 'require_review', {
      hook: 'post-agent',
      match: { kind: 'gated' },
      obligations,
    });
    const gated = await created(
      as(second, '/v1/governance/hooks/post-agent', {
        requestId: 'gate-1',
        facts: { kind: 'gated' },
      }),
      200,
    );
    const receipt = (gated['decisions'] as Body[]).find((d) => d['ruleId'] === 'worker.gate');
    expect(receipt, JSON.stringify(gated)).toBeDefined();
    const onReceipt = await created(
      as(second, DECISIONS, {
        requestId: 'gate-1',
        ruleId: 'worker.gate',
        predictedAnswer: 'approve',
      }),
      200,
    );
    expect(onReceipt['decisionId']).toBe(receipt!['decisionId']);
    expect(await obligationsOf(onReceipt)).toEqual(obligations);
    const receiptByAda = await ada(DECISIONS, {
      decisionId: onReceipt['decisionId'],
      humanResolution: { answer: 'approve' },
    });
    expect(receiptByAda.status, JSON.stringify(receiptByAda.body)).toBe(403);
    await created(
      stack.post(
        DECISIONS,
        { decisionId: onReceipt['decisionId'], humanResolution: { answer: 'approve' } },
        stack.approver(randomUUID()),
      ),
      200,
    );

    // ---- The worker checkpoints its evidence and parks waiting. A pending step without a
    // result and a loop without a snapshot sort before the referenced ones (#553 L1). ----
    const summarySnapshot = await store(second, JSON.stringify({ loop: 'summary snapshot' }));
    const checkpoint = await created(
      as(second, `/v1/worker/executions/${second.executionId}/checkpoints`, {
        generation: second.generation,
        payload: {
          format: 'agentdb.checkpoint.v2',
          resumeFormat: 'agentdb.checkpoint.v2',
          cursor: { kind: 'approval', value: 'waiting' },
          completedActions: [],
          pendingWaits: [{ waitId, kind: 'human' }],
          pendingActions: [],
          runtime: {
            pipelines: {
              main: {
                steps: {
                  draft: { phase: 'pending' },
                  extract: { phase: 'completed', result: step.ref },
                  foreign: { phase: 'completed', result: foreignArtifact.ref },
                  tenant: { phase: 'completed', result: bRef },
                },
              },
            },
            loops: {
              review: { initial: loopInitial.ref },
              summary: { snapshot: summarySnapshot.ref },
            },
          },
        },
      }),
    );
    const checkpointId = String(checkpoint['checkpointId']);
    const parked = await created(
      as(second, `/v1/worker/attempts/${second.attemptId}/park`, {
        generation: second.generation,
        checkpointId,
      }),
      200,
    );
    expect(parked).toMatchObject({ checkpointId, waiting: true });

    // ---- Only the rule's approver resolves; then the task resumes. ----
    const resolution = { answer: 'approve', note: 'checked' };
    const byAda = await ada(DECISIONS, {
      decisionId,
      humanResolution: resolution,
    });
    expect(byAda.status, JSON.stringify(byAda.body)).toBe(403);
    const resolved = await created(
      stack.post(
        DECISIONS,
        { decisionId, humanResolution: resolution },
        stack.approver(randomUUID()),
      ),
      200,
    );
    expect(resolved).toMatchObject({ status: 'resolved', waitSatisfied: true });
    const resumed = await created(ada(`/v1/tasks/${taskId}/resume`, {}), 200);
    expect(resumed).toMatchObject({ taskId, caseId, runId: second.runId, checkpointId });

    // ---- The continuation reads the decision and its run's referenced evidence. ----
    const next = await start(String(resumed['workItemId']));
    expect(next.runId).toBe(second.runId);
    expect(next.resume).toMatchObject({ checkpointId, priorExecutionId: second.executionId });
    const readDecision = await created(as(next, DECISIONS, { decisionId }), 200);
    expect(readDecision).toMatchObject({ decisionId, humanResolution: resolution });
    for (const evidence of [step, loopInitial, summarySnapshot]) {
      const answer = await read(next, evidence.id);
      expect(answer.status, JSON.stringify(answer.body)).toBe(200);
      expect(answer.body).toMatchObject({ artifactId: evidence.id });
    }
    // Another run's artifact, another tenant's artifact and an unreferenced one stay closed.
    for (const id of [foreignArtifact.id, bId, unreferenced.id, randomUUID()]) {
      const answer = await read(next, id);
      expect(answer.status, `${id} ${JSON.stringify(answer.body)}`).toBe(404);
    }
    // The crashed execution's attempt and the parked one read nothing any more.
    expect((await read(first, step.id)).body).toMatchObject({ code: 'stale_attempt' });
    expect((await read(second, loopInitial.id)).body).toMatchObject({ code: 'stale_attempt' });

    // ---- The continuation crashes after its own checkpoint. Re-delivered, it resumes from that
    // checkpoint and reads the parent's evidence it references, and nothing else. ----
    const snapshot = await store(next, JSON.stringify({ loop: 'snapshot' }));
    const stray = await store(next, JSON.stringify({ step: 'stray' }));
    const crash = await created(
      as(next, `/v1/worker/executions/${next.executionId}/checkpoints`, {
        generation: next.generation,
        payload: {
          format: 'agentdb.checkpoint.v2',
          resumeFormat: 'agentdb.checkpoint.v2',
          cursor: { kind: 'approval', value: 'approved' },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          runtime: {
            original_work_id: itemId,
            execution_id: next.executionId,
            identity: { tenant_id: tenantA, run_id: next.runId },
            pipelines: {
              main: {
                steps: {
                  draft: { phase: 'pending' },
                  extract: { phase: 'completed', result: step.ref },
                },
              },
            },
            loops: {
              plan: { initial: loopInitial.ref },
              review: { initial: loopInitial.ref, snapshot: snapshot.ref },
            },
          },
        },
      }),
    );
    await stack.expireFixtureAttempt(next.attemptId);
    const again = await start(next.workItemId, 'worker-2');
    expect(again.runId).toBe(next.runId);
    expect(again.resume).toMatchObject({
      checkpointId: crash['checkpointId'],
      priorExecutionId: next.executionId,
    });
    for (const evidence of [step, loopInitial, snapshot]) {
      const answer = await read(again, evidence.id);
      expect(answer.status, JSON.stringify(answer.body)).toBe(200);
      expect(answer.body).toMatchObject({ artifactId: evidence.id });
    }
    for (const id of [unreferenced.id, stray.id, foreignArtifact.id, bId, randomUUID()]) {
      const answer = await read(again, id);
      expect(answer.status, `${id} ${JSON.stringify(answer.body)}`).toBe(404);
    }
    expect((await read(next, step.id)).body).toMatchObject({ code: 'stale_attempt' });

    // A time wait on the continuation's own task carries its due time and the attempt.
    const dueAt = new Date(Date.now() + 3_600_000).toISOString();
    const timer = await created(as(again, waitPath(caseId), { kind: 'time', dueAt, taskId }));
    expect(timer).toMatchObject({ kind: 'time', taskId, lifecycle: 'pending' });
    const timerRow = await stack.ownerQuery(
      `SELECT work_item_id::text AS item, attempt_id::text AS attempt, wake_at IS NOT NULL AS due
         FROM core.waits WHERE wait_id = $1`,
      [timer['waitId']],
    );
    expect(timerRow.rows).toEqual([
      { item: again.workItemId, attempt: again.attemptId, due: true },
    ]);
    await refused(caseId, { kind: 'time', taskId }, 400, again);

    // ---- Claims carry the agent's live core grants of scope {}, and nothing else. ----
    const grant = await created(
      stack.post(
        `/v1/admin/tenants/${tenantA}/capability-grants`,
        { capability: 'records.write', scope: {}, principalId: agent },
        platformHeaders(randomUUID()),
      ),
    );
    for (const [tenant, principal, capability, scope] of [
      [tenantA, agent, 'records.object', { objectId: randomUUID() }],
      [tenantA, agent, 'records.installation', { installationId }],
      [tenantA, agent, 'records.*', {}],
      [tenantA, stack.ids.ada, 'records.read', {}],
      [tenantB, agent, 'records.foreign', {}],
    ] as const)
      await stack.ownerQuery(
        `INSERT INTO core.capability_grants (tenant_id, principal_id, capability, scope)
         VALUES ($1::uuid, $2::uuid, $3, $4::jsonb)`,
        [tenant, principal, capability, JSON.stringify(scope)],
      );
    const core = (body: Body) =>
      (body['effectiveCapabilities'] as Array<{ name: string; scope: Body }>).filter(
        (entry) => !('moduleKey' in entry.scope),
      );
    const granted = await admit();
    const claimKey = randomUUID();
    const withGrant = await created(claim(granted, 'worker-1', claimKey));
    expect(core(withGrant)).toEqual([{ name: 'records.write', scope: {} }]);
    const replayed = await created(claim(granted, 'worker-1', claimKey));
    expect(replayed['attemptId']).toBe(withGrant['attemptId']);
    expect(replayed['effectiveCapabilities']).toEqual(withGrant['effectiveCapabilities']);
    await created(
      stack.post(
        `/v1/admin/tenants/${tenantA}/capability-grants/${String(grant['grantId'])}/revoke`,
        { expectedVersion: grant['version'] },
        platformHeaders(randomUUID()),
      ),
      200,
    );
    // The replay recomputes the live set: a revoked grant fails it, as a module grant does.
    expect((await claim(granted, 'worker-1', claimKey)).status).toBe(403);
    expect(core(await created(claim(await admit(), 'worker-1')))).toEqual([]);
    // More than 128 entries fail the claim; nothing is truncated or claimed.
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants (tenant_id, principal_id, capability)
       SELECT $1::uuid, $2::uuid, 'bulk.cap' || n FROM generate_series(1, 129) n`,
      [tenantA, agent],
    );
    const crowded = await admit();
    const overlarge = await claim(crowded, 'worker-1');
    expect(overlarge.status, JSON.stringify(overlarge.body)).toBe(403);
    const ready = await stack.ownerQuery('SELECT state FROM core.queue WHERE item_id = $1', [
      crowded,
    ]);
    expect(ready.rows).toEqual([{ state: 'ready' }]);
    await stack.ownerQuery(
      `UPDATE core.capability_grants SET revoked_at = clock_timestamp()
        WHERE principal_id = $1::uuid AND capability LIKE 'bulk.cap%' AND capability <> 'bulk.cap1'`,
      [agent],
    );
    const bounded = await created(claim(crowded, 'worker-1'));
    expect(core(bounded)).toEqual([{ name: 'bulk.cap1', scope: {} }]);
  } finally {
    await stack.stop();
  }
}, 300_000);
