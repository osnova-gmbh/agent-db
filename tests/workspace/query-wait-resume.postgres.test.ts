import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prepareQueryInput } from './artifact-finalize-required.helpers.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';

describe('waits, resume, and replacement', () => {
  let stack: QueryWaitStack;

  beforeAll(async () => {
    stack = await startQueryWaitStack({
      project: 'agentdb-query-wait-resume',
      port: 55447,
      adminPort: 18084,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('holds no lease for a six-month wait and resumes after one due timer', async () => {
    const opened = await stack.post('/v1/cases', { title: 'Long wait' }, stack.ada('m3-22-case'));
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Watch' },
      stack.ada('m3-22-task'),
    );
    const taskId = String(task.body['taskId']);
    const input = await prepareQueryInput(stack, { text: 'start' }, 'm3-22-q-in');
    const query = await stack.post('/v1/queries', { caseId, taskId, input }, stack.ada('m3-22-q'));
    expect(query.status).toBe(202);
    expect(query.body['parentShape']).toBe('run_plus_task');
    const work = await stack.ownerQuery(
      `SELECT w.work_item_id, w.parent_shape, d.dispatch_id
         FROM core.work_items w
         JOIN core.queue_dispatches d ON d.work_item_id = w.work_item_id
        WHERE w.run_id = $1::uuid`,
      [query.body['runId']],
    );
    expect(work.rows[0]?.['parent_shape']).toBe('run_plus_task');
    await stack.publishPending();
    const claim = await stack.withOnlyFixtureDispatch(String(work.rows[0]?.['dispatch_id']), () =>
      stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'm3-22-claim')),
    );
    const attemptToken = String(claim.body['token']);
    const exec = await stack.post(
      `/v1/worker/attempts/${String(claim.body['attemptId'])}/executions`,
      { generation: claim.body['generation'] },
      stack.workerAttempt(attemptToken, 'm3-22-exec'),
    );
    expect(exec.status, JSON.stringify(exec.body)).toBe(201);
    const checkpoint = await stack.post(
      `/v1/worker/executions/${String(exec.body['executionId'])}/checkpoints`,
      {
        generation: claim.body['generation'],
        payload: {
          format: 'agentdb.checkpoint.v2',
          cursor: { kind: 'deterministic', value: 'm3-22-before-wait' },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          resumeFormat: 'agentdb.checkpoint.v2',
        },
      },
      stack.workerAttempt(attemptToken, 'm3-22-cp'),
    );
    expect(checkpoint.status).toBe(201);
    const dueAt = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString();
    await stack.post(
      `/v1/cases/${caseId}/waits`,
      { kind: 'time', dueAt, mandatory: true, taskId },
      stack.ada('m3-22-wait'),
    );
    const parked = await stack.post(
      `/v1/worker/attempts/${String(claim.body['attemptId'])}/park`,
      { generation: claim.body['generation'], checkpointId: checkpoint.body['checkpointId'] },
      stack.workerAttempt(attemptToken, 'm3-22-park'),
    );
    expect(parked.status).toBe(200);
    expect(parked.body['waiting']).toBe(true);
    const leases = await stack.ownerQuery(
      `SELECT
         (SELECT count(*)::int FROM core.work_attempts WHERE lifecycle = 'active') AS active_attempts,
         (SELECT count(*)::int FROM core.work_items WHERE lifecycle = 'parked') AS parked_work,
         (SELECT count(*)::int FROM core.queue_dispatches WHERE lifecycle IN ('pending', 'published')) AS live_dispatch,
         (SELECT current_attempt_id IS NULL FROM core.work_items WHERE work_item_id = $1::uuid) AS lease_cleared`,
      [work.rows[0]?.['work_item_id']],
    );
    expect(leases.rows[0]).toMatchObject({
      active_attempts: 0,
      parked_work: 1,
      live_dispatch: 0,
      lease_cleared: true,
    });
    await stack.ownerQuery(`SELECT core.set_test_clock($1::timestamptz)`, [dueAt]);
    const resumed = await stack.post(`/v1/tasks/${taskId}/resume`, {}, stack.ada('m3-22-resume'));
    expect(resumed.status).toBe(200);
    expect(resumed.body['parentShape']).toBe('run_plus_task');
    expect(resumed.body['runId']).toBe(query.body['runId']);
    expect(resumed.body['caseId']).toBe(caseId);
    expect(resumed.body['priorExecutionId']).toBe(exec.body['executionId']);
    expect(resumed.body['checkpointId']).toBe(checkpoint.body['checkpointId']);
    expect(resumed.body['dispatchId']).toBeTruthy();
    expect(resumed.body['dispatchId']).not.toBe(work.rows[0]?.['dispatch_id']);
    const replacement = await stack.ownerQuery(
      `SELECT supersedes_dispatch_id, lifecycle FROM core.queue_dispatches WHERE dispatch_id = $1::uuid`,
      [resumed.body['dispatchId']],
    );
    expect(replacement.rows[0]?.['supersedes_dispatch_id']).toBe(work.rows[0]?.['dispatch_id']);
    await stack.publishPending();
    const stale = await stack.post(
      `/v1/worker/attempts/${String(claim.body['attemptId'])}/heartbeat`,
      { generation: claim.body['generation'] },
      stack.workerAttempt(attemptToken, 'm3-22-stale'),
    );
    expect(stale.status).toBe(409);
    const next = await stack.withOnlyFixtureDispatch(String(resumed.body['dispatchId']), () =>
      stack.post('/v1/worker/claims', {}, stack.worker('worker-2', 'm3-22-replace')),
    );
    expect(next.status, JSON.stringify(next.body)).toBe(201);
    expect(next.body['parentShape']).toBe('run_plus_task');
    expect(next.body['runId']).toBe(query.body['runId']);
    expect(next.body['parents']).toMatchObject({
      parentShape: 'run_plus_task',
      runId: query.body['runId'],
      caseId,
      taskId,
    });
    expect(next.body['resume']).toMatchObject({
      checkpointId: checkpoint.body['checkpointId'],
      priorExecutionId: exec.body['executionId'],
    });
    const nextToken = String(next.body['token']);
    const nextExec = await stack.post(
      `/v1/worker/attempts/${String(next.body['attemptId'])}/executions`,
      { generation: next.body['generation'] },
      stack.workerAttempt(nextToken, 'm3-22-rexec', 'worker-2'),
    );
    expect(nextExec.status).toBe(201);
    expect(nextExec.body['checkpointId']).toBeTruthy();
    expect(nextExec.body['priorExecutionId']).toBe(exec.body['executionId']);
    const timeline = await stack.get(`/v1/cases/${caseId}`, stack.ada('m3-22-get'));
    expect(timeline.status).toBe(200);
    expect(['open', 'waiting']).toContain(timeline.body['lifecycle']);
    const events = await stack.get(`/v1/cases/${caseId}/timeline`, stack.ada('m3-22-tl'));
    expect(Array.isArray(events.body['items'])).toBe(true);
    expect((events.body['items'] as unknown[]).length).toBeGreaterThan(1);
  }, 120_000);
});
