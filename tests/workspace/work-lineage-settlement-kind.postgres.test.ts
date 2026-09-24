import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptRunQuery,
  claimDispatch,
  completeAttemptWithResult,
  countTable,
  failAttempt,
  ownerCallCreateWork,
  readWorkLineage,
  startWorkLineageStack,
  type WorkLineageStack,
} from './work-lineage-settlement-kind.helpers.ts';
import { prepareQueryInput } from './artifact-finalize-required.helpers.ts';

describe('work lineage settlement kind (WS3-T04 postgres)', () => {
  let stack: WorkLineageStack;

  beforeAll(async () => {
    stack = await startWorkLineageStack({
      project: 'agentdb-ws3-work-lineage',
      port: 55488,
      adminPort: 18128,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('creates run-only work with genesis root and deterministic dispatch/outbox', async () => {
    const accepted = await acceptRunQuery(stack, 'ws3-run-only');
    expect(accepted.status).toBe(202);
    expect(accepted.body['parentShape']).toBe('run');
    expect(accepted.body['rootWorkItemId']).toBe(accepted.body['workItemId']);

    const work = await readWorkLineage(stack.ownerQuery, String(accepted.body['workItemId']));
    expect(work).toMatchObject({
      parent_shape: 'run',
      root_work_item_id: accepted.body['workItemId'],
      supersedes_work_item_id: null,
      settlement_kind: null,
      lifecycle: 'queued',
      generation: 1,
    });

    const dispatch = await stack.ownerQuery(
      `SELECT job_id, lifecycle FROM core.queue_dispatches WHERE dispatch_id = $1::uuid`,
      [accepted.body['dispatchId']],
    );
    expect(dispatch.rows[0]?.['job_id']).toBe(`agentdb-dispatch-${accepted.body['dispatchId']}`);

    const outbox = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.outbox_messages
        WHERE destination = 'queue.publication'
          AND payload ->> 'dispatchId' = $1`,
      [accepted.body['dispatchId']],
    );
    expect(outbox.rows[0]?.['n']).toBe(1);
  });

  it('creates run_plus_task work and replays accept idempotently', async () => {
    const opened = await stack.post('/v1/cases', { title: 'Lineage case' }, stack.ada('ws3-case'));
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Lineage task' },
      stack.ada('ws3-task'),
    );
    const taskId = String(task.body['taskId']);
    const key = 'ws3-rpt';
    const nonce = randomUUID();
    const input = await prepareQueryInput(
      stack,
      { text: `${key}:${nonce}` },
      `${key}-${nonce}-input`,
    );
    const body = { caseId, taskId, input: { sha256: input.sha256 } };
    const first = await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, ...body },
      stack.ada(`${key}-${nonce}`),
    );
    const replay = await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, ...body },
      stack.ada(`${key}-${nonce}`),
    );
    expect(first.status).toBe(202);
    expect(replay.status).toBe(202);
    expect(replay.body['parentShape']).toBe('run_plus_task');
    expect(replay.body['dispatchId']).toBe(first.body['dispatchId']);
    expect(replay.body['rootWorkItemId']).toBe(first.body['rootWorkItemId']);
  });

  it('rejects parentless and case-only shapes without DML side effects', async () => {
    const beforeWork = await countTable(stack.ownerQuery, 'work_items');
    const beforeDispatch = await countTable(stack.ownerQuery, 'queue_dispatches');
    const beforeOutbox = await countTable(stack.ownerQuery, 'outbox_messages');
    await expect(
      stack.ownerQuery(`SELECT core.validate_work_parent_shape('run', NULL, NULL, NULL)`),
    ).rejects.toMatchObject({ message: expect.stringMatching(/validation_failed|parentless/) });
    await expect(
      stack.ownerQuery(`SELECT core.validate_work_parent_shape('task', NULL, $1::uuid, NULL)`, [
        randomUUID(),
      ]),
    ).rejects.toMatchObject({ message: expect.stringMatching(/validation_failed|case-only/) });
    await expect(
      ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA, {
        workItemId: randomUUID(),
        dispatchId: randomUUID(),
        parentShape: 'run',
        runId: null,
        poolId: stack.ids.pool,
      }),
    ).rejects.toBeTruthy();
    expect(await countTable(stack.ownerQuery, 'work_items')).toBe(beforeWork);
    expect(await countTable(stack.ownerQuery, 'queue_dispatches')).toBe(beforeDispatch);
    expect(await countTable(stack.ownerQuery, 'outbox_messages')).toBe(beforeOutbox);
  });

  it('rejects genesis root that is not self without side effects', async () => {
    const beforeWork = await countTable(stack.ownerQuery, 'work_items');
    const beforeDispatch = await countTable(stack.ownerQuery, 'queue_dispatches');
    const beforeOutbox = await countTable(stack.ownerQuery, 'outbox_messages');
    const workItemId = randomUUID();
    await expect(
      ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA, {
        workItemId,
        dispatchId: randomUUID(),
        parentShape: 'run',
        runId: randomUUID(),
        poolId: stack.ids.pool,
        rootWorkItemId: randomUUID(),
      }),
    ).rejects.toMatchObject({ detail: expect.stringMatching(/genesis root mismatch/) });
    expect(await countTable(stack.ownerQuery, 'work_items')).toBe(beforeWork);
    expect(await countTable(stack.ownerQuery, 'queue_dispatches')).toBe(beforeDispatch);
    expect(await countTable(stack.ownerQuery, 'outbox_messages')).toBe(beforeOutbox);
  });

  it('keeps canonical outbox fields when extra attempts override', async () => {
    const seed = await acceptRunQuery(stack, 'ws3-outbox-seed');
    const runId = String(seed.body['runId']);
    const workItemId = randomUUID();
    const dispatchId = randomUUID();
    await ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA, {
      workItemId,
      dispatchId,
      parentShape: 'run',
      runId,
      poolId: stack.ids.pool,
      outboxExtra: {
        kind: 'spoofed',
        dispatchId: randomUUID(),
        jobId: 'spoofed-job',
        queueName: 'spoofed.queue',
        workItemId: randomUUID(),
        runId,
      },
    });
    const outbox = await stack.ownerQuery(
      `SELECT payload FROM core.outbox_messages
        WHERE destination = 'queue.publication'
          AND payload ->> 'dispatchId' = $1`,
      [dispatchId],
    );
    const payload = outbox.rows[0]?.['payload'] as Record<string, unknown>;
    expect(payload['kind']).toBe('queue.publication');
    expect(payload['dispatchId']).toBe(dispatchId);
    expect(payload['jobId']).toBe(`agentdb-dispatch-${dispatchId}`);
    expect(payload['queueName']).toBe('agentdb.work');
    expect(payload['workItemId']).toBe(workItemId);
    expect(payload['runId']).toBe(runId);
  });

  it('records successful settlement and projects final queue failure as dead work', async () => {
    const accepted = await acceptRunQuery(stack, 'ws3-settle');
    const claim = await claimDispatch(
      stack,
      String(accepted.body['dispatchId']),
      'ws3-settle-claim',
    );
    expect(claim.status).toBe(201);
    const token = String(claim.body['token']);
    const generation = Number(claim.body['generation']);
    const attemptId = String(claim.body['attemptId']);
    const exec = await stack.post(
      `/v1/worker/attempts/${attemptId}/executions`,
      { generation },
      stack.workerAttempt(token, 'ws3-settle-exec'),
    );
    expect(exec.status).toBe(201);
    await stack.post(
      `/v1/worker/executions/${String(exec.body['executionId'])}/finish`,
      { generation, lifecycle: 'succeeded' },
      stack.workerAttempt(token, 'ws3-settle-finish'),
    );
    const complete = await completeAttemptWithResult(
      stack,
      { attemptId, generation, token },
      'ws3-settle-complete',
    );
    expect(complete.status).toBe(200);
    expect(complete.body['settlementKind']).toBe('succeeded');
    expect(complete.body['rootWorkItemId']).toBe(accepted.body['rootWorkItemId']);
    const settled = await readWorkLineage(stack.ownerQuery, String(accepted.body['workItemId']));
    expect(settled['settlement_kind']).toBe('succeeded');
    expect(settled['lifecycle']).toBe('settled');

    const failAccepted = await acceptRunQuery(stack, 'ws3-fail');
    const failClaim = await claimDispatch(
      stack,
      String(failAccepted.body['dispatchId']),
      'ws3-fail-claim',
    );
    await stack.ownerQuery(
      `UPDATE pgboss.job j SET retry_limit=0
         FROM core.work_attempts a
        WHERE a.attempt_id=$1::uuid AND j.id=a.pgboss_job_id`,
      [failClaim.body['attemptId']],
    );
    const failed = await failAttempt(
      stack,
      {
        attemptId: String(failClaim.body['attemptId']),
        generation: Number(failClaim.body['generation']),
        token: String(failClaim.body['token']),
      },
      'ws3-fail',
    );
    expect(failed.status).toBe(200);
    expect(failed.body['outcome']).toBe('review_required');
    const failedWork = await readWorkLineage(
      stack.ownerQuery,
      String(failAccepted.body['workItemId']),
    );
    expect(failedWork['lifecycle']).toBe('dead');
    const deadEvent = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.events
        WHERE type_key='work.dead' AND payload->>'workItemId'=$1`,
      [failAccepted.body['workItemId']],
    );
    expect(deadEvent.rows[0]?.['n']).toBe(1);
    const tasks = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.tasks WHERE lifecycle = 'completed'`,
    );
    expect(tasks.rows[0]?.['n']).toBe(0);
  });

  it('treats duplicate queue publication as harmless', async () => {
    const accepted = await acceptRunQuery(stack, 'ws3-dup-pub');
    const dispatchId = String(accepted.body['dispatchId']);
    const beforeOutbox = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.outbox_messages WHERE payload ->> 'dispatchId' = $1`,
      [dispatchId],
    );
    await stack.publishPending();
    await stack.publishPending();
    const afterOutbox = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.outbox_messages WHERE payload ->> 'dispatchId' = $1`,
      [dispatchId],
    );
    expect(afterOutbox.rows[0]?.['n']).toBe(beforeOutbox.rows[0]?.['n']);
    const dispatch = await stack.ownerQuery(
      `SELECT lifecycle, job_id FROM core.queue_dispatches WHERE dispatch_id = $1::uuid`,
      [dispatchId],
    );
    expect(['pending', 'published']).toContain(dispatch.rows[0]?.['lifecycle']);
    expect(dispatch.rows[0]?.['job_id']).toBe(`agentdb-dispatch-${dispatchId}`);
  });
});
