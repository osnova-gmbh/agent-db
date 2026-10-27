import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prepareQueryInput } from './artifact-finalize-required.helpers.ts';
import {
  acceptRunQuery,
  claimDispatch,
  ownerCallCreateWork,
  readWorkLineage,
  startWorkLineageStack,
  type WorkLineageStack,
} from './work-lineage-settlement-kind.helpers.ts';

describe('work lineage resume successor (WS3-T04 postgres)', () => {
  let stack: WorkLineageStack;

  beforeAll(async () => {
    stack = await startWorkLineageStack({
      project: 'agentdb-ws3-work-lineage-resume',
      port: 55489,
      adminPort: 18129,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('creates a successor that inherits root, supersedes leaf, and obsoletes dispatch', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Resume lineage' },
      stack.ada('ws3-r-case'),
    );
    expect(opened.status).toBe(201);
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Resume task' },
      stack.ada('ws3-r-task'),
    );
    expect(task.status).toBe(201);
    const taskId = String(task.body['taskId']);
    const input = await prepareQueryInput(stack, { text: 'resume-lineage' }, 'ws3-r-query-in');
    const query = await stack.post(
      '/v1/queries',
      { caseId, taskId, input },
      stack.ada('ws3-r-query'),
    );
    expect(query.status).toBe(202);
    expect(query.body['parentShape']).toBe('run_plus_task');
    const genesisId = String(query.body['workItemId']);
    const genesisDispatch = String(query.body['dispatchId']);
    const genesisRoot = String(query.body['rootWorkItemId']);

    const claim = await claimDispatch(stack, genesisDispatch, 'ws3-r-claim');
    expect(claim.status).toBe(201);
    const token = String(claim.body['token']);
    const exec = await stack.post(
      `/v1/worker/attempts/${String(claim.body['attemptId'])}/executions`,
      { generation: claim.body['generation'] },
      stack.workerAttempt(token, 'ws3-r-exec'),
    );
    expect(exec.status).toBe(201);
    const checkpoint = await stack.post(
      `/v1/worker/executions/${String(exec.body['executionId'])}/checkpoints`,
      {
        generation: claim.body['generation'],
        payload: {
          format: 'agentdb.checkpoint.v2',
          cursor: { kind: 'deterministic', value: 'ws3-r-before-wait' },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          resumeFormat: 'agentdb.checkpoint.v2',
        },
      },
      stack.workerAttempt(token, 'ws3-r-checkpoint'),
    );
    expect(checkpoint.status).toBe(201);
    const wait = await stack.post(
      `/v1/cases/${caseId}/waits`,
      {
        kind: 'time',
        dueAt: new Date(Date.now() + 86400000).toISOString(),
        mandatory: true,
        taskId,
      },
      stack.ada('ws3-r-wait'),
    );
    const parked = await stack.post(
      `/v1/worker/attempts/${String(claim.body['attemptId'])}/park`,
      { generation: claim.body['generation'], checkpointId: checkpoint.body['checkpointId'] },
      stack.workerAttempt(token, 'ws3-r-park'),
    );
    expect(parked.status).toBe(200);
    expect(parked.body['waiting']).toBe(true);

    const early = await stack.post(`/v1/tasks/${taskId}/resume`, {}, stack.ada('ws3-r-early'));
    expect(early.status).toBe(409);
    expect(early.body['code']).toBe('completion_requirements_unmet');
    const satisfied = await stack.post(
      `/v1/waits/${String(wait.body['waitId'])}/satisfy`,
      {},
      stack.ada('ws3-r-satisfy'),
    );
    expect(satisfied.status).toBe(200);
    const resumed = await stack.post(`/v1/tasks/${taskId}/resume`, {}, stack.ada('ws3-r-resume'));
    expect(resumed.status).toBe(200);
    expect(resumed.body['parentShape']).toBe('run_plus_task');
    expect(resumed.body['runId']).toBe(query.body['runId']);
    expect(resumed.body['caseId']).toBe(caseId);
    expect(resumed.body['priorExecutionId']).toBe(exec.body['executionId']);
    expect(resumed.body['checkpointId']).toBe(checkpoint.body['checkpointId']);
    expect(resumed.body['rootWorkItemId']).toBe(genesisRoot);
    expect(resumed.body['supersedesWorkItemId']).toBe(genesisId);
    expect(resumed.body['dispatchId']).not.toBe(genesisDispatch);

    const successor = await readWorkLineage(stack.ownerQuery, String(resumed.body['workItemId']));
    expect(successor).toMatchObject({
      parent_shape: 'run_plus_task',
      root_work_item_id: genesisRoot,
      supersedes_work_item_id: genesisId,
      lifecycle: 'queued',
    });
    expect(Number(successor['generation'])).toBeGreaterThan(1);

    const oldDispatch = await stack.ownerQuery(
      `SELECT lifecycle FROM core.queue_dispatches WHERE dispatch_id = $1::uuid`,
      [genesisDispatch],
    );
    expect(oldDispatch.rows[0]?.['lifecycle']).toBe('obsolete');
    const newDispatch = await stack.ownerQuery(
      `SELECT supersedes_dispatch_id, lifecycle FROM core.queue_dispatches WHERE dispatch_id = $1::uuid`,
      [resumed.body['dispatchId']],
    );
    expect(newDispatch.rows[0]?.['supersedes_dispatch_id']).toBe(genesisDispatch);
    expect(newDispatch.rows[0]?.['lifecycle']).toBe('published');
  });

  it('claims a resumed task-shaped successor with its run-root input and exact checkpoint', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Task-shaped resume claim' },
      stack.ada('ws3-r-task-claim-case'),
    );
    expect(opened.status).toBe(201);
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Task-shaped resume' },
      stack.ada('ws3-r-task-claim-task'),
    );
    expect(task.status).toBe(201);
    const taskId = String(task.body['taskId']);
    const input = await prepareQueryInput(
      stack,
      { text: 'task-shaped-resume-input' },
      'ws3-r-task-claim-input',
    );
    const query = await stack.post(
      '/v1/queries',
      { caseId, taskId, input },
      stack.ada('ws3-r-task-claim-query'),
    );
    expect(query.status).toBe(202);
    const pool = await stack.ownerQuery('SELECT pool_id FROM core.runs WHERE run_id=$1::uuid', [
      query.body['runId'],
    ]);
    const taskWorkId = randomUUID();
    const taskDispatchId = randomUUID();
    await ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA, {
      workItemId: taskWorkId,
      dispatchId: taskDispatchId,
      parentShape: 'task',
      caseId,
      taskId,
      poolId: String(pool.rows[0]?.['pool_id']),
      generation: 2,
      rootWorkItemId: String(query.body['rootWorkItemId']),
      supersedesWorkItemId: String(query.body['workItemId']),
    });
    const claim = await claimDispatch(stack, taskDispatchId, 'ws3-r-task-claim-first');
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    expect(claim.body['parentShape']).toBe('task');
    expect(claim.body['input']).toMatchObject({ sha256: input.sha256 });
    const token = String(claim.body['token']);
    const execution = await stack.post(
      `/v1/worker/attempts/${String(claim.body['attemptId'])}/executions`,
      { generation: claim.body['generation'] },
      stack.workerAttempt(token, 'ws3-r-task-claim-execution'),
    );
    expect(execution.status).toBe(201);
    const checkpoint = await stack.post(
      `/v1/worker/executions/${String(execution.body['executionId'])}/checkpoints`,
      {
        generation: claim.body['generation'],
        payload: {
          format: 'agentdb.checkpoint.v2',
          cursor: { kind: 'deterministic', value: 'ws3-r-task-claim-before-wait' },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          resumeFormat: 'agentdb.checkpoint.v2',
        },
      },
      stack.workerAttempt(token, 'ws3-r-task-claim-checkpoint'),
    );
    expect(checkpoint.status).toBe(201);
    const wait = await stack.post(
      `/v1/cases/${caseId}/waits`,
      {
        kind: 'time',
        dueAt: new Date(Date.now() + 86400000).toISOString(),
        mandatory: true,
        taskId,
      },
      stack.ada('ws3-r-task-claim-wait'),
    );
    expect(wait.status).toBe(201);
    const parked = await stack.post(
      `/v1/worker/attempts/${String(claim.body['attemptId'])}/park`,
      { generation: claim.body['generation'], checkpointId: checkpoint.body['checkpointId'] },
      stack.workerAttempt(token, 'ws3-r-task-claim-park'),
    );
    expect(parked.status).toBe(200);
    expect(parked.body['waiting']).toBe(true);
    const satisfied = await stack.post(
      `/v1/waits/${String(wait.body['waitId'])}/satisfy`,
      {},
      stack.ada('ws3-r-task-claim-satisfy'),
    );
    expect(satisfied.status).toBe(200);
    const resumed = await stack.post(
      `/v1/tasks/${taskId}/resume`,
      {},
      stack.ada('ws3-r-task-claim-resume'),
    );
    expect(resumed.status, JSON.stringify(resumed.body)).toBe(200);
    expect(resumed.body).toMatchObject({
      taskId,
      caseId,
      workItemId: expect.any(String),
      dispatchId: expect.any(String),
      checkpointId: checkpoint.body['checkpointId'],
      priorExecutionId: execution.body['executionId'],
      rootWorkItemId: query.body['rootWorkItemId'],
      supersedesWorkItemId: taskWorkId,
    });
    expect(resumed.body['parentShape']).toBe('task');
    expect(resumed.body['runId']).toBeUndefined();
    const replacement = await claimDispatch(
      stack,
      String(resumed.body['dispatchId']),
      'ws3-r-task-claim-replacement',
    );
    expect(replacement.status, JSON.stringify(replacement.body)).toBe(201);
    expect(replacement.body['parentShape']).toBe('task');
    expect(replacement.body['runId']).toBeUndefined();
    expect(replacement.body['parents']).toEqual({ parentShape: 'task', caseId, taskId });
    expect(replacement.body['input']).toMatchObject({ sha256: input.sha256 });
    expect(replacement.body['resume']).toMatchObject({
      checkpointId: checkpoint.body['checkpointId'],
      checkpointFormat: 'agentdb.checkpoint.v2',
      priorExecutionId: execution.body['executionId'],
      artifactId: checkpoint.body['checkpointId'],
    });
  });

  it('settles a committed run successor before its queue job is bound on cancellation', async () => {
    const admitted = await acceptRunQuery(stack, 'ws3-r-unbound-cancel');
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    const runId = String(admitted.body['runId']);
    const run = await stack.ownerQuery(
      'SELECT tenant_id,pool_id,version FROM core.runs WHERE run_id=$1::uuid',
      [runId],
    );
    const workItemId = randomUUID();
    const dispatchId = randomUUID();
    await ownerCallCreateWork(stack.ownerQuery, String(run.rows[0]?.['tenant_id']), {
      workItemId,
      dispatchId,
      parentShape: 'run',
      runId,
      poolId: String(run.rows[0]?.['pool_id']),
    });
    const before = await stack.ownerQuery(
      'SELECT lifecycle,pgboss_job_id FROM core.queue_dispatches WHERE dispatch_id=$1::uuid',
      [dispatchId],
    );
    expect(before.rows[0]).toMatchObject({ lifecycle: 'pending', pgboss_job_id: null });
    const cancelled = await stack.post(
      `/v1/runs/${runId}/cancel`,
      { expectedVersion: Number(run.rows[0]?.['version']) },
      stack.ada('ws3-r-unbound-cancel-request'),
    );
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    const after = await stack.ownerQuery(
      `SELECT d.lifecycle AS dispatch_lifecycle,w.lifecycle AS work_lifecycle,
              w.settlement_kind
         FROM core.queue_dispatches d JOIN core.work_items w USING(tenant_id,work_item_id)
        WHERE d.dispatch_id=$1::uuid`,
      [dispatchId],
    );
    expect(after.rows[0]).toEqual({
      dispatch_lifecycle: 'settled',
      work_lifecycle: 'settled',
      settlement_kind: 'cancelled',
    });
    await stack.publishPending();
    const afterPublisher = await stack.ownerQuery(
      'SELECT lifecycle,pgboss_job_id FROM core.queue_dispatches WHERE dispatch_id=$1::uuid',
      [dispatchId],
    );
    expect(afterPublisher.rows[0]).toMatchObject({
      lifecycle: 'settled',
      pgboss_job_id: null,
    });
  });
});
