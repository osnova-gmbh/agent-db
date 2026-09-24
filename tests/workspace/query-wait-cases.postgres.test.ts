import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedFinalizedArtifact, prepareQueryInput } from './artifact-finalize-required.helpers.ts';
import { RESULT_SHA } from './publication-stack.helpers.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';

describe('query and wait cases, completion, and tenancy', () => {
  let stack: QueryWaitStack;

  beforeAll(async () => {
    stack = await startQueryWaitStack({
      project: 'agentdb-query-wait-cases',
      port: 55446,
      adminPort: 18083,
    });
    await seedFinalizedArtifact(stack.ownerQuery, stack.ids.tenantA, {
      sha256: RESULT_SHA,
      byteLength: 32,
      mediaType: 'application/json',
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  async function openCase(title: string, key: string) {
    const created = await stack.post('/v1/cases', { title }, stack.ada(key));
    expect(created.status).toBe(201);
    return created.body;
  }

  it('does not close a case when a task or execution succeeds', async () => {
    const opened = await openCase('Keep open', 'm3-19-case');
    const caseId = String(opened['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Do work' },
      stack.ada('m3-19-task'),
    );
    const input = await prepareQueryInput(stack, { text: 'work' }, 'm3-19-q-in');
    const query = await stack.post(
      '/v1/queries',
      { caseId, taskId: task.body['taskId'], input },
      stack.ada('m3-19-q'),
    );
    expect(query.status).toBe(202);
    expect(query.body['parentShape']).toBe('run_plus_task');
    const dispatch = await stack.ownerQuery(
      `SELECT d.dispatch_id FROM core.queue_dispatches d
         JOIN core.work_items w ON w.work_item_id = d.work_item_id
        WHERE w.run_id = $1::uuid`,
      [query.body['runId']],
    );
    await stack.publishPending();
    const claim = await stack.withOnlyFixtureDispatch(
      String(dispatch.rows[0]?.['dispatch_id']),
      () => stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'm3-19-claim')),
    );
    const attemptToken = String(claim.body['token']);
    const exec = await stack.post(
      `/v1/worker/attempts/${String(claim.body['attemptId'])}/executions`,
      { generation: claim.body['generation'] },
      stack.workerAttempt(attemptToken, 'm3-19-exec'),
    );
    await stack.post(
      `/v1/worker/executions/${String(exec.body['executionId'])}/finish`,
      { generation: claim.body['generation'], lifecycle: 'succeeded' },
      stack.workerAttempt(attemptToken, 'm3-19-fin'),
    );
    await stack.post(
      `/v1/worker/attempts/${String(claim.body['attemptId'])}/complete`,
      { generation: claim.body['generation'], resultSha256: RESULT_SHA },
      stack.workerAttempt(attemptToken, 'm3-19-done'),
    );
    await stack.post(
      `/v1/tasks/${String(task.body['taskId'])}/transitions`,
      { expectedVersion: 1, lifecycle: 'in_progress' },
      stack.ada('m3-19-t1'),
    );
    await stack.post(
      `/v1/tasks/${String(task.body['taskId'])}/transitions`,
      { expectedVersion: 2, lifecycle: 'completed' },
      stack.ada('m3-19-t2'),
    );
    const current = await stack.get(`/v1/cases/${caseId}`, stack.ada('m3-19-get'));
    expect(current.status).toBe(200);
    expect(current.body['lifecycle']).toBe('open');
  }, 120_000);

  it('allows one winner and one version conflict for concurrent case transitions', async () => {
    const opened = await openCase('Race', 'm3-20-case');
    const caseId = String(opened['caseId']);
    const [a, b] = await Promise.all([
      stack.post(
        `/v1/cases/${caseId}/transitions`,
        { expectedVersion: 1, lifecycle: 'waiting' },
        stack.ada('m3-20-a'),
      ),
      stack.post(
        `/v1/cases/${caseId}/transitions`,
        { expectedVersion: 1, lifecycle: 'waiting' },
        stack.ada('m3-20-b'),
      ),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body['code']).toBe('version_conflict');
  }, 120_000);

  it('rejects task dependency cycles', async () => {
    const opened = await openCase('Deps', 'm3-21-case');
    const caseId = String(opened['caseId']);
    const t1 = await stack.post(`/v1/cases/${caseId}/tasks`, { title: 'A' }, stack.ada('m3-21-t1'));
    const t2 = await stack.post(`/v1/cases/${caseId}/tasks`, { title: 'B' }, stack.ada('m3-21-t2'));
    const ok = await stack.post(
      `/v1/tasks/${String(t2.body['taskId'])}/dependencies`,
      { predecessorTaskId: t1.body['taskId'] },
      stack.ada('m3-21-d1'),
    );
    expect(ok.status).toBe(201);
    const cycle = await stack.post(
      `/v1/tasks/${String(t1.body['taskId'])}/dependencies`,
      { predecessorTaskId: t2.body['taskId'] },
      stack.ada('m3-21-d2'),
    );
    expect(cycle.status).toBe(400);
  }, 120_000);

  it('waits for completion predicates and preserves the prior outcome after reopen', async () => {
    const opened = await openCase('Finish', 'm3-23-case');
    const caseId = String(opened['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Required' },
      stack.ada('m3-23-task'),
    );
    const early = await stack.post(
      `/v1/cases/${caseId}/complete`,
      { expectedVersion: 1 },
      stack.ada('m3-23-early'),
    );
    expect(early.status).toBe(409);
    expect(early.body['code']).toBe('completion_requirements_unmet');
    const attention = await stack.post(
      `/v1/cases/${caseId}/attention`,
      { reason: 'need review' },
      stack.ada('m3-23-att'),
    );
    const wait = await stack.post(
      `/v1/cases/${caseId}/waits`,
      { kind: 'human', mandatory: true },
      stack.ada('m3-23-wait'),
    );
    await stack.post(
      `/v1/tasks/${String(task.body['taskId'])}/transitions`,
      { expectedVersion: 1, lifecycle: 'in_progress' },
      stack.ada('m3-23-t1'),
    );
    await stack.post(
      `/v1/tasks/${String(task.body['taskId'])}/transitions`,
      { expectedVersion: 2, lifecycle: 'completed' },
      stack.ada('m3-23-t2'),
    );
    expect(
      (
        await stack.post(
          `/v1/cases/${caseId}/complete`,
          { expectedVersion: 2 },
          stack.ada('m3-23-still'),
        )
      ).body['code'],
    ).toBe('completion_requirements_unmet');
    await stack.post(
      `/v1/waits/${String(wait.body['waitId'])}/satisfy`,
      {},
      stack.ada('m3-23-sat'),
    );
    await stack.post(
      `/v1/attention/${String(attention.body['attentionId'])}/resolve`,
      {},
      stack.ada('m3-23-res'),
    );
    const done = await stack.post(
      `/v1/cases/${caseId}/complete`,
      { expectedVersion: 3 },
      stack.ada('m3-23-ok'),
    );
    expect(done.status).toBe(200);
    expect(done.body['lifecycle']).toBe('completed');
    const reopened = await stack.post(
      `/v1/cases/${caseId}/reopen`,
      { expectedVersion: 4 },
      stack.ada('m3-24-re'),
    );
    expect(reopened.status).toBe(200);
    expect(reopened.body['lifecycle']).toBe('open');
    expect(reopened.body['priorOutcome']).toMatchObject({ status: 'completed' });
    expect(reopened.body['outcome']).toBeNull();
  }, 120_000);

  it('hides case, task, wait, and attention reads and mutations from another tenant', async () => {
    const opened = await openCase('Secret', 'm3-iso-case');
    const caseId = String(opened['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Hidden' },
      stack.ada('m3-iso-task'),
    );
    const wait = await stack.post(
      `/v1/cases/${caseId}/waits`,
      { kind: 'human' },
      stack.ada('m3-iso-wait'),
    );
    const attention = await stack.post(
      `/v1/cases/${caseId}/attention`,
      { reason: 'hidden' },
      stack.ada('m3-iso-att'),
    );
    expect((await stack.get(`/v1/cases/${caseId}`, stack.bev('m3-iso-g'))).status).toBe(404);
    expect((await stack.get(`/v1/cases/${caseId}/timeline`, stack.bev('m3-iso-t'))).status).toBe(
      404,
    );
    expect(
      (
        await stack.post(
          `/v1/cases/${caseId}/transitions`,
          { expectedVersion: 1, lifecycle: 'waiting' },
          stack.bev('m3-iso-tr'),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await stack.post(
          `/v1/tasks/${String(task.body['taskId'])}/transitions`,
          { expectedVersion: 1, lifecycle: 'in_progress' },
          stack.bev('m3-iso-tt'),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await stack.post(
          `/v1/waits/${String(wait.body['waitId'])}/satisfy`,
          {},
          stack.bev('m3-iso-ws'),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await stack.post(
          `/v1/attention/${String(attention.body['attentionId'])}/resolve`,
          {},
          stack.bev('m3-iso-ar'),
        )
      ).status,
    ).toBe(404);
  }, 120_000);
});
