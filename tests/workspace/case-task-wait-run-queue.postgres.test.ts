import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';
import { startWorkLineageStack } from './work-lineage-settlement-kind.helpers.ts';

const key = () => randomUUID();

it('drives cases, tasks, waits, attention, timelines, run access and queue administration through the API', async () => {
  const stack = await startWorkLineageStack({
    project: `cases-${randomUUID()}`,
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const { ada, bev, cam, mailboxAdmin, post, get } = stack;
    const installationId = stack.ids.installationA;
    const camId = stack.ids.cam;

    // Cases: owner reads and transitions; another tenant and a non-participant get 404.
    const opened = await post('/v1/cases', { title: 'Restore' }, ada(key()));
    expect(opened.status, JSON.stringify(opened.body)).toBe(201);
    const caseId = String(opened.body['caseId']);
    const casePath = `/v1/cases/${caseId}`;
    expect((await get(casePath, ada(key()))).body).toMatchObject({
      caseId,
      lifecycle: 'open',
      version: 1,
    });
    expect((await get(casePath, bev(key()))).status).toBe(404);
    expect((await get(casePath, cam(key()))).status).toBe(404);
    const transitionKey = key();
    const waiting = await post(
      `${casePath}/transitions`,
      { expectedVersion: 1, lifecycle: 'waiting' },
      ada(transitionKey),
    );
    expect(waiting.status, JSON.stringify(waiting.body)).toBe(200);
    expect(waiting.body).toMatchObject({ lifecycle: 'waiting', version: 2 });
    expect(
      (
        await post(
          `${casePath}/transitions`,
          { expectedVersion: 1, lifecycle: 'waiting' },
          ada(transitionKey),
        )
      ).body,
    ).toEqual(waiting.body);
    expect(
      (await post(`${casePath}/transitions`, { expectedVersion: 1, lifecycle: 'open' }, ada(key())))
        .status,
    ).toBe(409);
    expect(
      (await post(`${casePath}/transitions`, { expectedVersion: 2, lifecycle: 'open' }, bev(key())))
        .status,
    ).toBe(404);
    expect(
      (await post(`${casePath}/transitions`, { expectedVersion: 2, lifecycle: 'open' }, ada(key())))
        .body,
    ).toMatchObject({ lifecycle: 'open', version: 3 });

    // Participants: a member reads the case but cannot complete it.
    const added = await post(
      `${casePath}/participants`,
      { principalId: camId, role: 'member' },
      ada(key()),
    );
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    expect(added.body).toMatchObject({ caseId, principalId: camId, role: 'member' });
    expect(
      (await post(`${casePath}/participants`, { principalId: camId }, bev(key()))).status,
    ).toBe(404);
    expect((await get(casePath, cam(key()))).status).toBe(200);
    expect((await post(`${casePath}/complete`, { expectedVersion: 3 }, cam(key()))).status).toBe(
      403,
    );

    // Tasks: dependency blocks the successor until its predecessor completes.
    const task = async (title: string) => {
      const created = await post(`${casePath}/tasks`, { title }, ada(key()));
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      return String(created.body['taskId']);
    };
    const first = await task('first');
    const second = await task('second');
    const depend = await post(
      `/v1/tasks/${second}/dependencies`,
      { predecessorTaskId: first, condition: 'completed' },
      ada(key()),
    );
    expect(depend.status, JSON.stringify(depend.body)).toBe(201);
    expect(depend.body).toMatchObject({
      predecessorId: first,
      successorId: second,
      condition: 'completed',
    });
    expect(
      (await post(`/v1/tasks/${first}/dependencies`, { predecessorTaskId: second }, ada(key())))
        .status,
    ).toBe(400);
    expect(
      (await post(`/v1/tasks/${second}/dependencies`, { predecessorTaskId: first }, bev(key())))
        .status,
    ).toBe(404);
    const assigned = await post(
      `/v1/tasks/${first}/assignments`,
      { principalId: camId },
      ada(key()),
    );
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(201);
    expect(assigned.body).toMatchObject({ taskId: first, principalId: camId });
    expect(
      (await post(`/v1/tasks/${first}/assignments`, { principalId: camId }, bev(key()))).status,
    ).toBe(404);
    const move = (
      taskId: string,
      expectedVersion: number,
      lifecycle: string,
      headers = ada(key()),
    ) => post(`/v1/tasks/${taskId}/transitions`, { expectedVersion, lifecycle }, headers);
    expect((await move(second, 2, 'ready')).status).toBe(409);
    expect((await move(first, 1, 'in_progress', bev(key()))).status).toBe(404);
    expect((await move(first, 1, 'in_progress')).body).toMatchObject({
      lifecycle: 'in_progress',
      version: 2,
    });
    const done = await move(first, 2, 'completed', cam(key()));
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    const graph = await get(`${casePath}/graph`, ada(key()));
    expect(graph.status, JSON.stringify(graph.body)).toBe(200);
    expect(graph.body['nodes']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ nodeId: `task:${second}`, lifecycle: 'ready' }),
        expect.objectContaining({ nodeId: `participant:${camId}`, summary: 'member' }),
      ]),
    );
    expect((await get(`${casePath}/graph`, bev(key()))).status).toBe(404);

    // Waits and attention gate completion; satisfying and resolving them clears the gate.
    const wait = await post(`${casePath}/waits`, { kind: 'human' }, ada(key()));
    expect(wait.status, JSON.stringify(wait.body)).toBe(201);
    expect(wait.body).toMatchObject({
      caseId,
      kind: 'human',
      mandatory: true,
      lifecycle: 'pending',
    });
    expect((await post(`${casePath}/waits`, { kind: 'time' }, ada(key()))).status).toBe(400);
    expect((await post(`${casePath}/waits`, { kind: 'human' }, bev(key()))).status).toBe(404);
    const timer = await post(
      `${casePath}/waits`,
      { kind: 'time', dueAt: '2099-01-01T00:00:00.000Z', mandatory: false },
      ada(key()),
    );
    expect(timer.status, JSON.stringify(timer.body)).toBe(201);
    const attention = await post(`${casePath}/attention`, { reason: 'check' }, ada(key()));
    expect(attention.status, JSON.stringify(attention.body)).toBe(201);
    expect((await post(`${casePath}/attention`, { reason: 'x' }, bev(key()))).status).toBe(404);
    const current = async () => Number((await get(casePath, ada(key()))).body['version']);
    expect((await move(second, 3, 'in_progress')).status).toBe(200);
    expect((await move(second, 4, 'completed')).status).toBe(200);
    const blocked = await post(
      `${casePath}/complete`,
      { expectedVersion: await current() },
      ada(key()),
    );
    expect(blocked.status).toBe(409);
    expect(blocked.body).toMatchObject({ code: 'completion_requirements_unmet' });
    expect((await post(`/v1/waits/${wait.body['waitId']}/satisfy`, {}, bev(key()))).status).toBe(
      404,
    );
    expect(
      (await post(`/v1/waits/${wait.body['waitId']}/satisfy`, {}, ada(key()))).body,
    ).toMatchObject({ lifecycle: 'satisfied' });
    expect(
      (await post(`/v1/waits/${timer.body['waitId']}/cancel`, {}, ada(key()))).body,
    ).toMatchObject({ lifecycle: 'cancelled' });
    expect(
      (await post(`/v1/attention/${attention.body['attentionId']}/resolve`, {}, bev(key()))).status,
    ).toBe(404);
    expect(
      (await post(`/v1/attention/${attention.body['attentionId']}/resolve`, {}, ada(key()))).body,
    ).toMatchObject({ lifecycle: 'resolved' });
    const completed = await post(
      `${casePath}/complete`,
      { expectedVersion: await current() },
      ada(key()),
    );
    expect(completed.status, JSON.stringify(completed.body)).toBe(200);
    expect(completed.body).toMatchObject({ lifecycle: 'completed', outcome: 'completed' });
    const reopened = await post(
      `${casePath}/reopen`,
      { expectedVersion: completed.body['version'] },
      ada(key()),
    );
    expect(reopened.body).toMatchObject({ lifecycle: 'open', priorOutcome: 'completed' });
    expect(
      (await post(`${casePath}/reopen`, { expectedVersion: reopened.body['version'] }, bev(key())))
        .status,
    ).toBe(404);

    // Timelines: participants read the case, only a tenant admin reads the tenant.
    const timeline = await get(`${casePath}/timeline`, ada(key()));
    expect(timeline.status, JSON.stringify(timeline.body)).toBe(200);
    const types = (timeline.body['items'] as Array<{ typeKey: string }>).map(
      (item) => item.typeKey,
    );
    expect(types).toEqual(
      expect.arrayContaining([
        'case.created',
        'case.transitioned',
        'task.unblocked',
        'wait.satisfied',
        'case.completed',
        'case.reopened',
      ]),
    );
    expect((await get(`${casePath}/timeline`, bev(key()))).status).toBe(404);
    expect((await get(`/v1/tasks/${first}/timeline`, ada(key()))).status).toBe(200);
    const tenant = await get('/v1/tenant/timeline?limit=2', mailboxAdmin(key()));
    expect(tenant.status, JSON.stringify(tenant.body)).toBe(200);
    expect(tenant.body).toMatchObject({ scopeKind: 'tenant', scopeId: stack.ids.tenantA });
    expect(tenant.body['items']).toHaveLength(2);
    expect(tenant.body['after']).toEqual(expect.any(String));
    expect((await get('/v1/tenant/timeline', ada(key()))).status).toBe(404);

    // Case start templates: created once, replayed, conflicting content refused.
    const template = {
      templateKey: 'restore.start',
      templateVersion: 1,
      installationId,
      tasks: [{ title: 'Intake' }],
    };
    const templateKey = key();
    const saved = await post('/v1/case-start-templates', template, ada(templateKey));
    expect(saved.status, JSON.stringify(saved.body)).toBe(201);
    expect(saved.body).toMatchObject({
      templateKey: 'restore.start',
      tasks: [{ title: 'Intake', required: true }],
    });
    expect((await post('/v1/case-start-templates', template, ada(templateKey))).body).toEqual(
      saved.body,
    );
    expect(
      (
        await post(
          '/v1/case-start-templates',
          { ...template, tasks: [{ title: 'Other' }] },
          ada(key()),
        )
      ).status,
    ).toBe(409);
    expect(
      (await post('/v1/case-start-templates', template, stack.worker('worker-1', key()))).status,
    ).toBe(401);
    // Another tenant cannot bind its template to this tenant's installation.
    expect((await post('/v1/case-start-templates', template, bev(key()))).status).toBe(404);

    // Resume: parked work continues only after its mandatory wait is satisfied.
    const resumeTask = await task('resume');
    const query = await post(
      '/v1/queries',
      { installationId, caseId, taskId: resumeTask, input: { text: 'resume' } },
      ada(key()),
    );
    expect(query.status, JSON.stringify(query.body)).toBe(202);
    await stack.admitFixtureDispatch(String(query.body['dispatchId']));
    const claimed = await post(
      '/v1/worker/claims',
      { poolId: stack.ids.pool },
      stack.worker('worker-1', key()),
    );
    expect(claimed.status, JSON.stringify(claimed.body)).toBe(201);
    const work = parseClaimResource(claimed.body);
    const worker = (path: string, body: object) =>
      post(
        `/v1/worker/${path}`,
        { generation: work.generation, ...body },
        stack.workerAttempt(work.token, key()),
      );
    const execution = await worker(`attempts/${work.attemptId}/executions`, {});
    expect(execution.status, JSON.stringify(execution.body)).toBe(201);
    const gate = await post(`${casePath}/waits`, { kind: 'api', taskId: resumeTask }, ada(key()));
    expect(gate.status, JSON.stringify(gate.body)).toBe(201);
    const checkpoint = await worker(`executions/${execution.body['executionId']}/checkpoints`, {
      payload: {
        format: 'agentdb.checkpoint.v2',
        resumeFormat: 'agentdb.checkpoint.v2',
        cursor: { kind: 'proof', value: 'resume' },
        completedActions: [],
        pendingWaits: [String(gate.body['waitId'])],
        pendingActions: [],
      },
    });
    expect(checkpoint.status, JSON.stringify(checkpoint.body)).toBe(201);
    const parked = await worker(`attempts/${work.attemptId}/park`, {
      checkpointId: checkpoint.body['checkpointId'],
    });
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    expect(parked.body).toMatchObject({ waiting: true });
    const resume = (headers: Record<string, string>) =>
      post(`/v1/tasks/${resumeTask}/resume`, {}, headers);
    expect((await resume(ada(key()))).status).toBe(409);
    expect((await post(`/v1/waits/${gate.body['waitId']}/satisfy`, {}, ada(key()))).status).toBe(
      200,
    );
    expect((await resume(bev(key()))).status).toBe(404);
    // The queue-backed API hands the successor to pg-boss in the resume transaction
    // (core.queue_transaction_targets and core.queue_bind_transaction_job).
    const resumed = await resume(ada(key()));
    expect(resumed.status, JSON.stringify(resumed.body)).toBe(200);
    expect(resumed.body).toMatchObject({
      dispatchesCreated: 1,
      supersedesWorkItemId: work.workItemId,
    });
    const lineage = (workItemId: string) =>
      stack.ownerQuery(
        `SELECT lifecycle, job_id IS NOT NULL bound,
           (SELECT count(*)::int FROM core.work_items s WHERE s.parent_work_item_id=w.work_item_id) successors
           FROM core.work_items w WHERE work_item_id=$1`,
        [workItemId],
      );
    expect((await lineage(work.workItemId)).rows).toEqual([
      { lifecycle: 'settled', bound: true, successors: 1 },
    ]);
    const successor = await stack.ownerQuery(
      `SELECT w.lifecycle, j.state, j.data->>'dispatchId' AS dispatch
         FROM core.work_items w JOIN pgboss.job j ON j.id=w.job_id AND j.name=w.queue_name
        WHERE w.work_item_id=$1`,
      [String(resumed.body['workItemId'])],
    );
    expect(successor.rows).toEqual([
      { lifecycle: 'queued', state: 'created', dispatch: String(resumed.body['workItemId']) },
    ]);

    // Run access: the submitter grants, the grantee reads the queue but cannot cancel.
    const runQuery = await post(
      '/v1/queries',
      { installationId, input: { text: 'run' } },
      ada(key()),
    );
    expect(runQuery.status, JSON.stringify(runQuery.body)).toBe(202);
    const runId = String(runQuery.body['runId']);
    const runItem = String(runQuery.body['dispatchId']);
    const visible = async (headers: Record<string, string>) =>
      ((await get('/v1/queue/items', headers)).body['items'] as Array<{ workItemId: string }>).map(
        (item) => item.workItemId,
      );
    expect(await visible(ada(key()))).toContain(runItem);
    expect(await visible(cam(key()))).not.toContain(runItem);
    expect(await visible(bev(key()))).toEqual([]);
    expect(
      (
        await post(
          `/v1/runs/${runId}/grants`,
          { principalId: camId, permissions: ['run.read'] },
          bev(key()),
        )
      ).status,
    ).toBe(404);
    const granted = await post(
      `/v1/runs/${runId}/grants`,
      { principalId: camId, permissions: ['run.read'] },
      ada(key()),
    );
    expect(granted.status, JSON.stringify(granted.body)).toBe(201);
    expect(granted.body).toMatchObject({ principalId: camId, permissions: ['run.read'] });
    expect(await visible(cam(key()))).toContain(runItem);
    expect(
      (await post(`/v1/runs/${runId}/cancel`, { expectedVersion: 1 }, cam(key()))).status,
    ).toBe(404);
    const revoked = await post(
      `/v1/runs/${runId}/grants/${granted.body['grantId']}/revoke`,
      {},
      ada(key()),
    );
    expect(revoked.status, JSON.stringify(revoked.body)).toBe(200);
    expect(revoked.body).toEqual({ grantId: granted.body['grantId'], revoked: true });
    expect(await visible(cam(key()))).not.toContain(runItem);
    expect(
      (await post(`/v1/runs/${runId}/cancel`, { expectedVersion: 1 }, bev(key()))).status,
    ).toBe(404);
    const cancelled = await post(`/v1/runs/${runId}/cancel`, { expectedVersion: 1 }, ada(key()));
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(cancelled.body).toMatchObject({ runId, lifecycle: 'cancelled', version: 2 });
    const settled = await stack.ownerQuery(
      `SELECT i.lifecycle, j.state FROM core.work_items i JOIN pgboss.job j ON j.id=i.job_id AND j.name=i.queue_name
        WHERE i.work_item_id=$1`,
      [runItem],
    );
    expect(settled.rows).toEqual([{ lifecycle: 'cancelled', state: 'cancelled' }]);

    // Dead letter: the baseline has no producer of dead work yet, so mark an admitted item
    // dead the way exhaustion would and redrive it through the API.
    const deadQuery = await post(
      '/v1/queries',
      { installationId, input: { text: 'dead' } },
      ada(key()),
    );
    expect(deadQuery.status, JSON.stringify(deadQuery.body)).toBe(202);
    const deadItem = String(deadQuery.body['dispatchId']);
    await stack.ownerQuery(`UPDATE core.work_items SET lifecycle='dead' WHERE work_item_id=$1`, [
      deadItem,
    ]);
    const dead = async (headers: Record<string, string>) =>
      (
        (await get('/v1/queue/dead-letter', headers)).body['items'] as Array<{ workItemId: string }>
      ).map((item) => item.workItemId);
    expect(await dead(ada(key()))).toEqual([deadItem]);
    expect(await dead(bev(key()))).toEqual([]);
    expect((await post(`/v1/queue/dead-letter/${deadItem}/redrive`, {}, bev(key()))).status).toBe(
      404,
    );
    expect((await post(`/v1/queue/dead-letter/${deadItem}/redrive`, {}, cam(key()))).status).toBe(
      404,
    );
    // Redrive queues one successor and hands it to pg-boss in the same transaction.
    const redriven = await post(`/v1/queue/dead-letter/${deadItem}/redrive`, {}, ada(key()));
    expect(redriven.status, JSON.stringify(redriven.body)).toBe(200);
    expect(redriven.body).toMatchObject({ dispatchesCreated: 1, supersedesWorkItemId: deadItem });
    expect((await lineage(deadItem)).rows).toEqual([
      { lifecycle: 'dead', bound: true, successors: 1 },
    ]);
    expect((await lineage(String(redriven.body['workItemId']))).rows).toEqual([
      { lifecycle: 'queued', bound: true, successors: 0 },
    ]);
    expect(await dead(ada(key()))).toEqual([]);

    // Two redrives of the same dead item that start together create one successor.
    const raceQuery = await post(
      '/v1/queries',
      { installationId, input: { text: 'dead race' } },
      ada(key()),
    );
    expect(raceQuery.status, JSON.stringify(raceQuery.body)).toBe(202);
    const raceItem = String(raceQuery.body['dispatchId']);
    await stack.ownerQuery(`UPDATE core.work_items SET lifecycle='dead' WHERE work_item_id=$1`, [
      raceItem,
    ]);
    // Hold the dead row so both requests are in flight before either can lock it.
    const release = await stack.ownerHold(
      'SELECT 1 FROM core.work_items WHERE work_item_id=$1 FOR UPDATE',
      [raceItem],
    );
    const racing = [1, 2].map(() =>
      post(`/v1/queue/dead-letter/${raceItem}/redrive`, {}, ada(key())),
    );
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await release();
    const outcomes = (await Promise.all(racing)).map((r) => r.status).sort();
    expect(outcomes).toEqual([200, 404]);
    expect((await lineage(raceItem)).rows).toEqual([
      { lifecycle: 'dead', bound: true, successors: 1 },
    ]);

    // Case cancellation propagates to its open waits and tasks.
    const later = await post(`${casePath}/waits`, { kind: 'human' }, ada(key()));
    expect(later.status).toBe(201);
    expect(
      (await post(`${casePath}/cancel`, { expectedVersion: await current() }, bev(key()))).status,
    ).toBe(404);
    const cancelledCase = await post(
      `${casePath}/cancel`,
      { expectedVersion: await current() },
      ada(key()),
    );
    expect(cancelledCase.status, JSON.stringify(cancelledCase.body)).toBe(200);
    expect(cancelledCase.body).toMatchObject({ lifecycle: 'cancelled', outcome: 'cancelled' });
    const after = await stack.ownerQuery(
      `SELECT (SELECT status FROM core.waits WHERE wait_id=$1) wait,
              (SELECT lifecycle FROM core.tasks WHERE task_id=$2) task`,
      [later.body['waitId'], resumeTask],
    );
    expect(after.rows).toEqual([{ wait: 'cancelled', task: 'cancelled' }]);
  } finally {
    await stack.stop();
  }
});
