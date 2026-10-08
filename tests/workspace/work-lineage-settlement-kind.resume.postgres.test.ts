import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prepareQueryInput } from './artifact-finalize-required.helpers.ts';
import {
  claimDispatch,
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
    await stack.post(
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

    const resumed = await stack.post(`/v1/tasks/${taskId}/resume`, {}, stack.ada('ws3-r-resume'));
    expect(resumed.status).toBe(200);
    expect(resumed.body['parentShape']).toBe('task');
    expect(resumed.body['rootWorkItemId']).toBe(genesisRoot);
    expect(resumed.body['supersedesWorkItemId']).toBe(genesisId);
    expect(resumed.body['dispatchId']).not.toBe(genesisDispatch);

    const successor = await readWorkLineage(stack.ownerQuery, String(resumed.body['workItemId']));
    expect(successor).toMatchObject({
      parent_shape: 'task',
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
});
