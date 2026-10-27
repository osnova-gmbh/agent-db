import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prepareQueryInput } from './artifact-finalize-required.helpers.ts';
import {
  claimDispatch,
  ownerCallCreateWork,
  readWorkLineage,
  startWorkLineageStack,
  type WorkLineageStack,
} from './work-lineage-settlement-kind.helpers.ts';

async function poolId(stack: WorkLineageStack): Promise<string> {
  const row = await stack.ownerQuery(
    `SELECT pool_id FROM core.agent_deployments WHERE tenant_id = $1::uuid LIMIT 1`,
    [stack.ids.tenantA],
  );
  return String(row.rows[0]?.['pool_id']);
}

async function acceptCaseQuery(
  stack: WorkLineageStack,
  caseId: string,
  taskId: string,
  text: string,
  key: string,
) {
  const input = await prepareQueryInput(stack, { text }, key);
  return stack.post('/v1/queries', { caseId, taskId, input }, stack.ada(key));
}

describe('work lineage create_work_with_dispatch rejections (WS3-T04 postgres)', () => {
  let stack: WorkLineageStack;

  beforeAll(async () => {
    stack = await startWorkLineageStack({
      project: 'agentdb-ws3-work-lineage-rejections',
      port: 55496,
      adminPort: 18136,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('rejects root mismatch against predecessor', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Reject root' },
      stack.ada('ws3-rr-case'),
    );
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Reject root task' },
      stack.ada('ws3-rr-task'),
    );
    const taskId = String(task.body['taskId']);
    const query = await acceptCaseQuery(stack, caseId, taskId, 'reject-root', 'ws3-rr-query');
    const genesisId = String(query.body['workItemId']);
    await expect(
      ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA, {
        workItemId: randomUUID(),
        dispatchId: randomUUID(),
        parentShape: 'task',
        caseId,
        taskId,
        poolId: await poolId(stack),
        generation: 2,
        rootWorkItemId: randomUUID(),
        supersedesWorkItemId: genesisId,
      }),
    ).rejects.toMatchObject({ detail: expect.stringMatching(/lineage root mismatch/) });
  });

  it('rejects successor when predecessor is not the current leaf', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Reject leaf' },
      stack.ada('ws3-rl-case'),
    );
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Reject leaf task' },
      stack.ada('ws3-rl-task'),
    );
    const taskId = String(task.body['taskId']);
    const query = await acceptCaseQuery(stack, caseId, taskId, 'reject-leaf', 'ws3-rl-query');
    const genesisId = String(query.body['workItemId']);
    const firstSuccessor = randomUUID();
    await ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA, {
      workItemId: firstSuccessor,
      dispatchId: randomUUID(),
      parentShape: 'task',
      caseId,
      taskId,
      poolId: await poolId(stack),
      generation: 2,
      rootWorkItemId: String(query.body['rootWorkItemId']),
      supersedesWorkItemId: genesisId,
    });
    await expect(
      ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA, {
        workItemId: randomUUID(),
        dispatchId: randomUUID(),
        parentShape: 'task',
        caseId,
        taskId,
        poolId: await poolId(stack),
        generation: 3,
        rootWorkItemId: String(query.body['rootWorkItemId']),
        supersedesWorkItemId: genesisId,
      }),
    ).rejects.toMatchObject({ detail: expect.stringMatching(/predecessor not current leaf/) });
  });

  it('rejects non-increasing generation', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Reject generation' },
      stack.ada('ws3-rg-case'),
    );
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Reject generation task' },
      stack.ada('ws3-rg-task'),
    );
    const taskId = String(task.body['taskId']);
    const query = await acceptCaseQuery(stack, caseId, taskId, 'reject-gen', 'ws3-rg-query');
    await expect(
      ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA, {
        workItemId: randomUUID(),
        dispatchId: randomUUID(),
        parentShape: 'task',
        caseId,
        taskId,
        poolId: await poolId(stack),
        generation: 1,
        rootWorkItemId: String(query.body['rootWorkItemId']),
        supersedesWorkItemId: String(query.body['workItemId']),
      }),
    ).rejects.toMatchObject({ detail: expect.stringMatching(/generation not increasing/) });
  });

  it('rejects raw duplicate successor via unique supersedes index', async () => {
    const opened = await stack.post('/v1/cases', { title: 'Reject dup' }, stack.ada('ws3-rd-case'));
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Reject dup task' },
      stack.ada('ws3-rd-task'),
    );
    const taskId = String(task.body['taskId']);
    const query = await acceptCaseQuery(stack, caseId, taskId, 'reject-dup', 'ws3-rd-query');
    const genesisId = String(query.body['workItemId']);
    const rootId = String(query.body['rootWorkItemId']);
    const firstId = randomUUID();
    const firstDispatch = randomUUID();
    await ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA, {
      workItemId: firstId,
      dispatchId: firstDispatch,
      parentShape: 'task',
      caseId,
      taskId,
      poolId: await poolId(stack),
      generation: 2,
      rootWorkItemId: rootId,
      supersedesWorkItemId: genesisId,
    });
    await expect(
      stack.ownerQuery(
        `INSERT INTO core.work_items (
           tenant_id, work_item_id, parent_shape, case_id, task_id, pool_id,
           lifecycle, generation, root_work_item_id, supersedes_work_item_id
         ) VALUES ($1::uuid, $2::uuid, 'task', $3::uuid, $4::uuid, $5::uuid,
           'queued', 2, $6::uuid, $7::uuid)`,
        [stack.ids.tenantA, randomUUID(), caseId, taskId, await poolId(stack), rootId, genesisId],
      ),
    ).rejects.toMatchObject({ message: expect.stringMatching(/unique|duplicate/i) });
  });
});

async function parkTaskLineage(
  stack: WorkLineageStack,
  prefix: string,
  caseId: string,
  taskId: string,
  registration: 'registered' | 'legacy' = 'registered',
) {
  const query = await acceptCaseQuery(stack, caseId, taskId, `${prefix}-query`, `${prefix}-query`);
  expect(query.status).toBe(202);
  const dispatchId = String(query.body['dispatchId']);
  const claim = await claimDispatch(stack, dispatchId, `${prefix}-claim`);
  expect(claim.status).toBe(201);
  const token = String(claim.body['token']);
  const generation = Number(claim.body['generation']);
  const attemptId = String(claim.body['attemptId']);
  const exec = await stack.post(
    `/v1/worker/attempts/${attemptId}/executions`,
    { generation },
    stack.workerAttempt(token, `${prefix}-exec`),
  );
  expect(exec.status).toBe(201);
  const checkpoint = await stack.post(
    `/v1/worker/executions/${String(exec.body['executionId'])}/checkpoints`,
    {
      generation,
      payload: {
        format: 'agentdb.checkpoint.v2',
        cursor: { kind: 'deterministic', value: prefix },
        completedActions: [],
        pendingWaits: [],
        pendingActions: [],
        resumeFormat: 'agentdb.checkpoint.v2',
      },
    },
    stack.workerAttempt(token, `${prefix}-checkpoint`),
  );
  expect(checkpoint.status).toBe(201);
  // Pre-registration waits remain valid historical state after upgrading.
  // Suppress only the new capture trigger in this owned fixture database.
  let wait: Awaited<ReturnType<WorkLineageStack['post']>>;
  try {
    if (registration === 'legacy')
      await stack.ownerQuery('ALTER TABLE core.waits DISABLE TRIGGER capture_wait_requirement');
    wait = await stack.post(
      `/v1/cases/${caseId}/waits`,
      {
        kind: 'time',
        dueAt: new Date(Date.now() + 86400000).toISOString(),
        mandatory: true,
        taskId,
      },
      stack.ada(`${prefix}-wait`),
    );
  } finally {
    if (registration === 'legacy')
      await stack.ownerQuery('ALTER TABLE core.waits ENABLE TRIGGER capture_wait_requirement');
  }
  expect(wait.status, JSON.stringify(wait.body)).toBe(201);
  const binding = await stack.ownerQuery(
    `SELECT count(*)::int AS n FROM core.wait_requirements WHERE wait_id=$1::uuid`,
    [wait.body['waitId']],
  );
  expect(binding.rows[0]?.['n']).toBe(registration === 'legacy' ? 0 : 1);
  const trigger = await stack.ownerQuery(
    `SELECT tgenabled FROM pg_trigger
      WHERE tgrelid='core.waits'::regclass AND tgname='capture_wait_requirement'`,
  );
  expect(trigger.rows[0]?.['tgenabled']).toBe('O');
  const parked = await stack.post(
    `/v1/worker/attempts/${attemptId}/park`,
    { generation, checkpointId: checkpoint.body['checkpointId'] },
    stack.workerAttempt(token, `${prefix}-park`),
  );
  expect(parked.status).toBe(200);
  const leafCheckpoint = await stack.ownerQuery(
    `SELECT c.checkpoint_id::text
       FROM core.checkpoints c
       JOIN core.work_attempts a ON a.tenant_id = c.tenant_id AND a.attempt_id = c.attempt_id
      WHERE a.work_item_id = $1::uuid AND a.lifecycle = 'parked'
      ORDER BY c.created_at DESC LIMIT 1`,
    [query.body['workItemId']],
  );
  return {
    genesisId: String(query.body['workItemId']),
    runId: String(query.body['runId']),
    rootId: String(query.body['rootWorkItemId']),
    dispatchId,
    waitId: String(wait.body['waitId']),
    checkpointId: String(leafCheckpoint.rows[0]?.['checkpoint_id']),
  };
}

describe('work lineage resume ambiguous multi-lineage (WS3-T04 postgres)', () => {
  let stack: WorkLineageStack;

  beforeAll(async () => {
    stack = await startWorkLineageStack({
      project: 'agentdb-ws3-work-lineage-ambiguous',
      port: 55693,
      adminPort: 18233,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('fails closed when multiple parked lineages exist on one task', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Ambiguous lineage' },
      stack.ada('ws3-amb-case'),
    );
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Ambiguous task' },
      stack.ada('ws3-amb-task'),
    );
    const taskId = String(task.body['taskId']);
    const lineA = await parkTaskLineage(stack, 'ws3-amb-a', caseId, taskId, 'legacy');
    const lineB = await parkTaskLineage(stack, 'ws3-amb-b', caseId, taskId, 'legacy');
    expect(lineA.rootId).not.toBe(lineB.rootId);

    for (const line of [lineA, lineB]) {
      const satisfied = await stack.post(
        `/v1/waits/${line.waitId}/satisfy`,
        {},
        stack.ada(`ws3-amb-satisfy-${line.waitId}`),
      );
      expect(satisfied.status, JSON.stringify(satisfied.body)).toBe(200);
      const unchanged = await readWorkLineage(stack.ownerQuery, line.genesisId);
      expect(unchanged['lifecycle']).toBe('parked');
      const successors = await stack.ownerQuery(
        'SELECT count(*)::int AS n FROM core.work_items WHERE supersedes_work_item_id=$1::uuid',
        [line.genesisId],
      );
      expect(successors.rows[0]?.['n']).toBe(0);
    }

    const resumed = await stack.post(`/v1/tasks/${taskId}/resume`, {}, stack.ada('ws3-amb-resume'));
    expect(resumed.status).toBe(409);
    expect(JSON.stringify(resumed.body)).toMatch(/resumable leaf|ambiguous_route/i);
    const modern = await stack.post(
      `/v1/cases/${caseId}/waits`,
      {
        kind: 'time',
        dueAt: new Date(Date.now() + 86400000).toISOString(),
        mandatory: true,
        taskId,
      },
      stack.ada('ws3-amb-modern-wait'),
    );
    expect(modern.status, JSON.stringify(modern.body)).toBe(409);
    expect(modern.body['code']).toBe('ambiguous_route');
    const captured = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.wait_requirements WHERE predecessor_work_item_id IN ($1::uuid,$2::uuid)`,
      [lineA.genesisId, lineB.genesisId],
    );
    expect(captured.rows[0]?.['n']).toBe(0);
  });
});

describe('work lineage resume single lineage checkpoint binding (WS3-T04 postgres)', () => {
  let stack: WorkLineageStack;

  beforeAll(async () => {
    stack = await startWorkLineageStack({
      project: 'agentdb-ws3-work-lineage-cp-bind',
      port: 55494,
      adminPort: 18234,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('accepts a single legacy unpinned v2 checkpoint and rejects a v1 row', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Checkpoint bind' },
      stack.ada('ws3-cb-case'),
    );
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Checkpoint bind task' },
      stack.ada('ws3-cb-task'),
    );
    const taskId = String(task.body['taskId']);
    const line = await parkTaskLineage(stack, 'ws3-cb', caseId, taskId, 'legacy');

    await stack.ownerQuery(
      `UPDATE core.work_items SET resume_checkpoint_id=NULL,prior_execution_id=NULL
        WHERE work_item_id=$1::uuid`,
      [line.genesisId],
    );

    const satisfied = await stack.post(
      `/v1/waits/${line.waitId}/satisfy`,
      {},
      stack.ada('ws3-cb-satisfy'),
    );
    expect(satisfied.status, JSON.stringify(satisfied.body)).toBe(200);
    expect((await readWorkLineage(stack.ownerQuery, line.genesisId))['lifecycle']).toBe('parked');
    const automatic = await stack.ownerQuery(
      'SELECT count(*)::int AS n FROM core.work_items WHERE supersedes_work_item_id=$1::uuid',
      [line.genesisId],
    );
    expect(automatic.rows[0]?.['n']).toBe(0);

    // Simulate immutable pre-187 checkpoint history with a later v1 row.
    await stack.ownerQuery(
      `INSERT INTO core.checkpoints
         (tenant_id,checkpoint_id,attempt_id,execution_id,payload,format_version,created_at)
       SELECT tenant_id,gen_random_uuid(),attempt_id,execution_id,
              '{"format":"agentdb.checkpoint.v1"}'::jsonb,1,
              created_at+interval '1 second'
         FROM core.checkpoints WHERE checkpoint_id=$1::uuid`,
      [line.checkpointId],
    );
    const oldFormat = await stack.post(
      `/v1/tasks/${taskId}/resume`,
      {},
      stack.ada('ws3-cb-v1-rejected'),
    );
    expect(oldFormat.status).toBe(400);
    expect(oldFormat.body['code']).toBe('validation_failed');
    const legacyV2 = await stack.ownerQuery(
      `INSERT INTO core.checkpoints
         (tenant_id,checkpoint_id,attempt_id,execution_id,payload,format_version,created_at)
       SELECT tenant_id,gen_random_uuid(),attempt_id,execution_id,payload,2,
              created_at+interval '2 seconds'
         FROM core.checkpoints WHERE checkpoint_id=$1::uuid
       RETURNING checkpoint_id`,
      [line.checkpointId],
    );

    const resumed = await stack.post(`/v1/tasks/${taskId}/resume`, {}, stack.ada('ws3-cb-resume'));
    expect(resumed.status).toBe(200);
    expect(resumed.body['rootWorkItemId']).toBe(line.rootId);
    expect(resumed.body['supersedesWorkItemId']).toBe(line.genesisId);
    expect(resumed.body['checkpointId']).toBe(legacyV2.rows[0]?.['checkpoint_id']);

    const successor = await readWorkLineage(stack.ownerQuery, String(resumed.body['workItemId']));
    expect(successor).toMatchObject({
      root_work_item_id: line.rootId,
      supersedes_work_item_id: line.genesisId,
      lifecycle: 'queued',
    });
    const resumeCp = await stack.ownerQuery(
      `SELECT resume_checkpoint_id::text FROM core.work_items WHERE work_item_id = $1::uuid`,
      [resumed.body['workItemId']],
    );
    expect(resumeCp.rows[0]?.['resume_checkpoint_id']).toBe(legacyV2.rows[0]?.['checkpoint_id']);
  });

  it('rejects invalid pins on a registered wait without settling or continuing it', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Registered checkpoint binding' },
      stack.ada('ws3-modern-case'),
    );
    expect(opened.status).toBe(201);
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Registered checkpoint binding task' },
      stack.ada('ws3-modern-task'),
    );
    expect(task.status).toBe(201);
    const line = await parkTaskLineage(stack, 'ws3-modern', caseId, String(task.body['taskId']));
    const requirement = await stack.ownerQuery(
      'SELECT predecessor_work_item_id FROM core.wait_requirements WHERE wait_id=$1::uuid',
      [line.waitId],
    );
    expect(requirement.rows).toEqual([{ predecessor_work_item_id: line.genesisId }]);
    await stack.ownerQuery(
      `UPDATE core.work_items SET resume_checkpoint_id=NULL,prior_execution_id=NULL
        WHERE work_item_id=$1::uuid`,
      [line.genesisId],
    );
    const satisfied = await stack.post(
      `/v1/waits/${line.waitId}/satisfy`,
      {},
      stack.ada('ws3-modern-satisfy'),
    );
    expect(satisfied.status, JSON.stringify(satisfied.body)).toBe(409);
    expect(satisfied.body['code']).toBe('completion_requirements_unmet');
    const state = await stack.ownerQuery(
      `SELECT wait.lifecycle,requirement.settlement,requirement.continuation,
         (SELECT count(*)::int FROM core.work_items
           WHERE supersedes_work_item_id=requirement.predecessor_work_item_id) AS successors
        FROM core.waits wait JOIN core.wait_requirements requirement USING(tenant_id,wait_id)
        WHERE wait.wait_id=$1::uuid`,
      [line.waitId],
    );
    expect(state.rows).toEqual([
      { lifecycle: 'pending', settlement: 'pending', continuation: 'pending', successors: 0 },
    ]);
  });

  it('serializes run cancellation against resume without leaving a claimable successor', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Resume cancel race' },
      stack.ada('ws3-race-case'),
    );
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Resume cancel task' },
      stack.ada('ws3-race-task'),
    );
    const taskId = String(task.body['taskId']);
    const line = await parkTaskLineage(stack, 'ws3-race', caseId, taskId);
    const satisfied = await stack.post(
      `/v1/waits/${line.waitId}/satisfy`,
      {},
      stack.ada('ws3-race-satisfy'),
    );
    expect(satisfied.status).toBe(200);
    const before = await stack.ownerQuery('SELECT version FROM core.runs WHERE run_id=$1::uuid', [
      line.runId,
    ]);
    const [resumed, cancelled] = await Promise.all([
      stack.post(`/v1/tasks/${taskId}/resume`, {}, stack.ada('ws3-race-resume')),
      stack.post(
        `/v1/runs/${line.runId}/cancel`,
        { expectedVersion: Number(before.rows[0]?.['version']) },
        stack.ada('ws3-race-cancel'),
      ),
    ]);
    const dispatches = await stack.ownerQuery(
      `SELECT d.dispatch_id,d.lifecycle,d.pgboss_job_id,j.state
         FROM core.queue_dispatches d
         JOIN core.work_items w USING(tenant_id,work_item_id)
         LEFT JOIN pgboss.job j ON j.id=d.pgboss_job_id
        WHERE w.run_id=$1::uuid ORDER BY d.created_at`,
      [line.runId],
    );
    expect(
      cancelled.status,
      JSON.stringify({
        cancelled: cancelled.body,
        resumed: resumed.body,
        dispatches: dispatches.rows,
      }),
    ).toBe(200);
    expect([200, 409]).toContain(resumed.status);
    const state = await stack.ownerQuery(
      `SELECT
         (SELECT lifecycle FROM core.runs WHERE run_id=$1::uuid) AS run_lifecycle,
         (SELECT count(*)::int FROM core.work_items WHERE run_id=$1::uuid
           AND lifecycle IN ('ready','queued','claimed','parked')) AS live_work,
         (SELECT count(*)::int FROM core.queue_dispatches d
           JOIN core.work_items w USING(tenant_id,work_item_id)
           WHERE w.run_id=$1::uuid AND d.lifecycle IN ('pending','published')) AS live_dispatch`,
      [line.runId],
    );
    expect(state.rows[0]).toEqual({
      run_lifecycle: 'cancelled',
      live_work: 0,
      live_dispatch: 0,
    });
  });
});
