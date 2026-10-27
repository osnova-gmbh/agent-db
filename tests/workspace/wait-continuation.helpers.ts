import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect } from 'vitest';
import { createCoordinatorTimerQueue } from '../../packages/database/src/index.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import { waitFixtureCommands } from './wait-command-fixture.helpers.ts';
import { seedFinalizedArtifact } from './artifact-finalize-required.helpers.ts';
import { startQueryWaitStack } from './query-wait-stack.helpers.ts';

export async function continuationFixture() {
  const stack = await startQueryWaitStack({
    project: 'agentdb-wait-continuations',
    port: 55591,
    adminPort: 18291,
  });
  const pool = new pg.Pool({ ...stack.apiConnection, user: 'agentdb_coordinator', max: 4 });
  const api = new pg.Pool({ ...stack.apiConnection, max: 2 });
  const inspect = new pg.Pool({ ...stack.apiConnection, user: 'agentdb_migrator', max: 2 });
  pool.on('error', () => undefined);
  inspect.on('error', () => undefined);
  api.on('error', () => undefined);
  const adapters = createPgBossAdapters({
    ...stack.apiConnection,
    user: 'agentdb_queue_coordinator',
  });
  const timer = createCoordinatorTimerQueue(pool, adapters.createTransactionalApiQueue());
  const command = await waitFixtureCommands(stack, api, adapters.createTransactionalApiQueue());
  await stack.ownerQuery(
    `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability)
    VALUES($1,$2,$3,'human.decide')`,
    [stack.ids.tenantA, randomUUID(), stack.ids.ada],
  );
  // A fixture-only trusted command exercises the internal run-wait interface
  // through the same API transaction/queue binding used by real commands.
  await stack.ownerQuery(`CREATE FUNCTION core.fixture_run_wait(p_wait uuid,p_run uuid,p_due timestamptz)
    RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$ BEGIN
      INSERT INTO core.waits(tenant_id,wait_id,run_id,kind,due_at,mandatory,lifecycle)
        VALUES(core.current_tenant_id(),p_wait,p_run,'time',p_due,true,'pending');
      INSERT INTO core.timers(tenant_id,timer_id,wait_id,due_at,lifecycle)
        VALUES(core.current_tenant_id(),gen_random_uuid(),p_wait,p_due,'scheduled');
    END $$; REVOKE ALL ON FUNCTION core.fixture_run_wait(uuid,uuid,timestamptz) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION core.fixture_run_wait(uuid,uuid,timestamptz) TO agentdb_api`);
  return {
    stack,
    timer,
    command,
    async stop() {
      await adapters.stop();
      await pool.end();
      await api.end();
      await inspect.end();
      await stack.stop();
    },
    async due(waitId: string) {
      const result = await stack.ownerQuery(
        `SELECT wait.due_at,timer.pgboss_job_id FROM core.waits wait
        JOIN core.timers timer USING(tenant_id,wait_id) WHERE wait.wait_id=$1`,
        [waitId],
      );
      await stack.ownerQuery('SELECT core.set_test_clock($1::timestamptz)', [
        result.rows[0]?.['due_at'],
      ]);
      await stack.queueFixtureQuery(
        `UPDATE pgboss.job SET start_after=clock_timestamp()-interval '1 second'
        WHERE id=$1::uuid`,
        [result.rows[0]?.['pgboss_job_id']],
      );
    },
    async withWorkLock<T>(workId: string, during: () => Promise<T>): Promise<T> {
      const client = await inspect.connect();
      try {
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE agentdb_owner');
        await client.query('SELECT 1 FROM core.work_items WHERE work_item_id=$1 FOR UPDATE', [
          workId,
        ]);
        return await during();
      } finally {
        await client.query('ROLLBACK').catch(() => undefined);
        client.release();
      }
    },
    async internalWait(runId: string, dueAt: string): Promise<string> {
      const waitId = randomUUID();
      await command('SELECT core.fixture_run_wait($1,$2,$3)', [waitId, runId, dueAt]);
      return waitId;
    },
  };
}

export type ContinuationFixture = Awaited<ReturnType<typeof continuationFixture>>;
export type ParentShape = 'run' | 'task' | 'run_plus_task';

export async function queuedWork(fixture: ContinuationFixture, shape: ParentShape, prefix: string) {
  const { stack } = fixture;
  let caseId: string | null = null;
  let taskId: string | null = null;
  if (shape !== 'run') {
    const opened = await stack.post('/v1/cases', { title: prefix }, stack.ada(`${prefix}-case`));
    expect(opened.status).toBe(201);
    caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: prefix },
      stack.ada(`${prefix}-task`),
    );
    expect(task.status).toBe(201);
    taskId = String(task.body['taskId']);
  }
  const sha256 = createHash('sha256').update(prefix).digest('hex');
  await seedFinalizedArtifact(stack.ownerQuery, stack.ids.tenantA!, { sha256 });
  const input = { sha256 };
  const query = await stack.post(
    '/v1/queries',
    shape === 'run' ? { input } : { caseId, taskId, input },
    stack.ada(`${prefix}-query`),
  );
  expect(query.status).toBe(202);
  let runId: string | null = String(query.body['runId']);
  const selected = await stack.ownerQuery(
    `SELECT work_item_id,dispatch_id FROM core.queue_dispatches WHERE work_item_id IN
    (SELECT work_item_id FROM core.work_items WHERE run_id=$1)`,
    [runId],
  );
  let dispatchId = String(selected.rows[0]?.['dispatch_id']);
  let workItemId = String(selected.rows[0]?.['work_item_id']);
  const rootWorkItemId = workItemId;
  if (shape === 'task') {
    runId = null;
    workItemId = randomUUID();
    dispatchId = randomUUID();
    await stack.ownerQuery(
      `SELECT core.create_work_with_dispatch($1,$2,$3,'task',NULL,$4,$5,$6,2,
      $7,$7,$8,NULL,NULL,'{}'::jsonb,NULL)`,
      [
        stack.ids.tenantA,
        workItemId,
        dispatchId,
        caseId,
        taskId,
        stack.ids.pool,
        rootWorkItemId,
        selected.rows[0]?.['dispatch_id'],
      ],
    );
    await stack.ownerQuery(
      `UPDATE core.work_items SET lifecycle='settled',settlement_kind='superseded'
      WHERE work_item_id=$1`,
      [rootWorkItemId],
    );
    await stack.admitFixtureDispatch(dispatchId);
  }
  return {
    shape,
    caseId,
    taskId,
    runId,
    workItemId,
    rootWorkItemId,
    dispatchId,
    input,
    async wait(suffix = 'time', kind: 'time' | 'human' = 'time') {
      const dueAt = new Date(Date.now() + 2000).toISOString();
      if (caseId) {
        const created = await stack.post(
          `/v1/cases/${caseId}/waits`,
          { kind, dueAt, mandatory: true, taskId },
          stack.ada(`${prefix}-${suffix}`),
        );
        expect(created.status, JSON.stringify(created.body)).toBe(201);
        return String(created.body['waitId']);
      }
      if (kind !== 'time' || runId === null) throw new Error('run fixture requires time wait');
      return fixture.internalWait(runId, dueAt);
    },
  };
}

export type QueuedWork = Awaited<ReturnType<typeof queuedWork>>;

export async function claimQueuedWork(
  fixture: ContinuationFixture,
  queued: QueuedWork,
  prefix: string,
) {
  const { stack } = fixture;
  const { dispatchId } = queued;
  await stack.publishPending();
  const claim = await stack.withOnlyFixtureDispatch(dispatchId, () =>
    stack.post('/v1/worker/claims', {}, stack.worker('worker-1', `${prefix}-claim`)),
  );
  expect(claim.status, JSON.stringify(claim.body)).toBe(201);
  const attemptId = String(claim.body['attemptId']);
  const generation = Number(claim.body['generation']);
  const token = String(claim.body['token']);
  const execution = await stack.post(
    `/v1/worker/attempts/${attemptId}/executions`,
    { generation },
    stack.workerAttempt(token, `${prefix}-exec`),
  );
  expect(execution.status).toBe(201);
  const executionId = String(execution.body['executionId']);
  const checkpoint = await stack.post(
    `/v1/worker/executions/${executionId}/checkpoints`,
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
  const checkpointId = String(checkpoint.body['checkpointId']);
  return {
    ...queued,
    attemptId,
    generation,
    token,
    executionId,
    checkpointId,
    async park() {
      const parked = await stack.post(
        `/v1/worker/attempts/${attemptId}/park`,
        { generation, checkpointId },
        stack.workerAttempt(token, `${prefix}-park`),
      );
      expect(parked.status, JSON.stringify(parked.body)).toBe(200);
      return parked;
    },
  };
}

export async function claimedWork(
  fixture: ContinuationFixture,
  shape: ParentShape,
  prefix: string,
) {
  return claimQueuedWork(fixture, await queuedWork(fixture, shape, prefix), prefix);
}

export type ClaimedWork = Awaited<ReturnType<typeof claimedWork>>;

export async function successor(
  fixture: ContinuationFixture,
  work: Pick<QueuedWork, 'workItemId'>,
) {
  const found = await fixture.stack.ownerQuery(
    `SELECT child.work_item_id,child.parent_shape,child.root_work_item_id,
    child.supersedes_work_item_id,child.generation,child.run_id,child.case_id,child.task_id,
    child.resume_checkpoint_id,child.prior_execution_id,dispatch.dispatch_id,dispatch.pgboss_job_id,
    predecessor.lifecycle AS predecessor_lifecycle,predecessor.settlement_kind
    FROM core.work_items child JOIN core.work_items predecessor ON predecessor.work_item_id=child.supersedes_work_item_id
    JOIN core.queue_dispatches dispatch ON dispatch.work_item_id=child.work_item_id
    WHERE child.tenant_id=$1 AND child.supersedes_work_item_id=$2`,
    [fixture.stack.ids.tenantA, work.workItemId],
  );
  return found.rows;
}
