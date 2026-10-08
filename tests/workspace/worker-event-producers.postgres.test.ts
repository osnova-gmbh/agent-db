import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prepareQueryInput, RESULT_SHA } from './artifact-finalize-required.helpers.ts';
import {
  INTERNAL_ATTRIBUTION_HELPERS,
  PRODUCER_FUNCTIONS,
  PUBLIC_COORDINATOR_COMMANDS,
  PUBLIC_TENANT_COMMANDS,
  PUBLIC_WORKER_COMMANDS,
  completeFlow,
  coordinatorQuery,
  eventCountForType,
  eventPayload,
  failAttempt,
  latestEventId,
  acceptRunQuery,
  objectLinks,
  producerUsesLegacyAppend,
  queryCounts,
  roleCanExecuteFunction,
  runOnlyFlow,
  runPlusTaskFlow,
  seedDueTimer,
  settlementStreamKeys,
  shapeStreamKeys,
  sqlRows,
  sqlScalar,
  startWorkerEventStack,
  streamPositions,
  taskOnlyFlow,
  withWorkerRequest,
  type WorkerEventStack,
} from './worker-event-producers.helpers.ts';

function shapeLinks(shape: 'run' | 'task' | 'run_plus_task', ids: Record<string, string>) {
  if (shape === 'run') return [{ objectId: ids.runId!, roleName: 'subject' }];
  if (shape === 'task') {
    return [
      { objectId: ids.caseId!, roleName: 'context' },
      { objectId: ids.taskId!, roleName: 'subject' },
    ];
  }
  return [
    { objectId: ids.caseId!, roleName: 'case' },
    { objectId: ids.runId!, roleName: 'subject' },
    { objectId: ids.taskId!, roleName: 'task' },
  ];
}

describe('worker attributed event producers (WS1-T04 postgres)', () => {
  let stack: WorkerEventStack;

  beforeAll(async () => {
    stack = await startWorkerEventStack();
  }, 240_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('replaces legacy append_event in all fifteen producer bodies', async () => {
    for (const name of PRODUCER_FUNCTIONS) {
      expect(await producerUsesLegacyAppend(name, undefined, stack)).toBe(false);
    }
  }, 60_000);

  it('emits one query.accepted event on tenant and run streams for run-only', async () => {
    const key = 'wep-query-run';
    const accepted = await acceptRunQuery(stack, key);
    expect(accepted.status).toBe(202);
    const runId = String(accepted.body['runId']);
    const eventId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'query.accepted',
      `payload ->> 'runId' = '${runId}'`,
    );
    const payload = await eventPayload(stack, stack.ids.tenantA, eventId);
    expect(payload).toMatchObject({
      runId,
      workItemId: accepted.body['workItemId'],
      dispatchId: accepted.body['dispatchId'],
      parentShape: 'run',
    });
    const streams = await streamPositions(stack, stack.ids.tenantA, eventId);
    expect(streams).toHaveLength(2);
    expect(streams.map((s) => s.streamKey).sort()).toEqual(
      shapeStreamKeys('run', { runId }).sort(),
    );
    const dup = await sqlRows<{ n: number }>(
      stack,
      `SELECT count(*)::int AS n FROM core.events WHERE event_id = $1::uuid`,
      [eventId],
    );
    expect(dup[0]?.n).toBe(1);
    expect(await objectLinks(stack, stack.ids.tenantA, eventId)).toEqual(
      shapeLinks('run', { runId }),
    );
  }, 60_000);

  it('attributes run-plus-task query.accepted on four streams', async () => {
    const key = 'wep-query-rpt';
    const opened = await stack.post('/v1/cases', { title: key }, stack.ada(`${key}-case`));
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: key },
      stack.ada(`${key}-task`),
    );
    const taskId = String(task.body['taskId']);
    const accepted = await acceptRunQuery(stack, key, { caseId, taskId });
    expect(accepted.status).toBe(202);
    const runId = String(accepted.body['runId']);
    const eventId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'query.accepted',
      `payload ->> 'runId' = '${runId}'`,
    );
    expect(await streamPositions(stack, stack.ids.tenantA, eventId)).toHaveLength(4);
    expect(await objectLinks(stack, stack.ids.tenantA, eventId)).toEqual(
      shapeLinks('run_plus_task', { runId, caseId, taskId }),
    );
  }, 60_000);

  it.each([
    ['run', runOnlyFlow],
    ['run_plus_task', runPlusTaskFlow],
    ['task', taskOnlyFlow],
  ] as const)(
    'attributes %s claim/start/finish/evidence/settlement shapes',
    async (shape, flowFn) => {
      const key = `wep-shape-${shape}`;
      const ctx = await flowFn(stack, key);
      const ids = ctx as Record<string, string>;
      const tenantId = stack.ids.tenantA;

      const claimedId = await latestEventId(
        stack,
        tenantId,
        'work.claimed',
        `payload ->> 'attemptId' = '${ctx.attemptId}'`,
      );
      expect(await eventPayload(stack, tenantId, claimedId)).toMatchObject({
        workItemId: ctx.workItemId,
        dispatchId: ctx.dispatchId,
        attemptId: ctx.attemptId,
        generation: ctx.generation,
      });
      expect(
        await streamPositions(stack, tenantId, claimedId).then((s) =>
          s.map((x) => x.streamKey).sort(),
        ),
      ).toEqual(shapeStreamKeys(shape, ids).sort());
      expect(await objectLinks(stack, tenantId, claimedId)).toEqual(shapeLinks(shape, ids));

      const startedId = await latestEventId(
        stack,
        tenantId,
        'execution.started',
        `payload ->> 'executionId' = '${ctx.executionId}'`,
      );
      expect(await eventPayload(stack, tenantId, startedId)).toMatchObject({
        executionId: ctx.executionId,
        attemptId: ctx.attemptId,
        workItemId: ctx.workItemId,
      });
      const startedStreams = await streamPositions(stack, tenantId, startedId);
      expect(startedStreams.map((s) => s.streamKey).sort()).toEqual(
        [...shapeStreamKeys(shape, ids), `execution:${ctx.executionId}`].sort(),
      );

      const evidence = await stack.post(
        `/v1/worker/executions/${ctx.executionId}/evidence`,
        { generation: ctx.generation, sha256: RESULT_SHA },
        stack.workerAttempt(ctx.token, `${key}-evidence`),
      );
      expect(evidence.status).toBeGreaterThanOrEqual(200);
      expect(evidence.status).toBeLessThan(300);
      const evidenceId = await sqlScalar<string>(
        stack,
        `SELECT e.event_id::text
         FROM core.events e
         JOIN core.event_stream_entries se ON se.event_id = e.event_id
        WHERE e.tenant_id = $1::uuid AND e.type_key = 'execution.evidence'
          AND se.stream_id = $2::uuid
        ORDER BY e.accepted_at DESC LIMIT 1`,
        [tenantId, ctx.executionId],
      );
      if (!evidenceId) throw new Error('missing event execution.evidence');
      expect(await eventPayload(stack, tenantId, evidenceId)).toMatchObject({
        executionId: ctx.executionId,
        attemptId: ctx.attemptId,
        workItemId: ctx.workItemId,
        artifactId: expect.any(String),
      });
      expect(
        (await streamPositions(stack, tenantId, evidenceId)).some(
          (s) => s.streamKey === `execution:${ctx.executionId}`,
        ),
      ).toBe(true);

      await stack.post(
        `/v1/worker/executions/${ctx.executionId}/finish`,
        { generation: ctx.generation, lifecycle: 'succeeded' },
        stack.workerAttempt(ctx.token, `${key}-finish`),
      );
      const finishedId = await latestEventId(
        stack,
        tenantId,
        'execution.finished',
        `payload ->> 'executionId' = '${ctx.executionId}'`,
      );
      expect(await eventPayload(stack, tenantId, finishedId)).toMatchObject({
        executionId: ctx.executionId,
        attemptId: ctx.attemptId,
        workItemId: ctx.workItemId,
        lifecycle: 'succeeded',
      });
      expect(
        (await streamPositions(stack, tenantId, finishedId)).map((s) => s.streamKey).sort(),
      ).toEqual([...shapeStreamKeys(shape, ids), `execution:${ctx.executionId}`].sort());

      await completeFlow(stack, ctx, `${key}-complete`);
      const settledId = await latestEventId(
        stack,
        tenantId,
        'work.settled',
        `payload ->> 'attemptId' = '${ctx.attemptId}' AND payload ->> 'settlementKind' = 'succeeded'`,
      );
      expect(await eventPayload(stack, tenantId, settledId)).toMatchObject({
        workItemId: ctx.workItemId,
        dispatchId: ctx.dispatchId,
        attemptId: ctx.attemptId,
        settlementKind: 'succeeded',
        executionId: ctx.executionId,
        resultArtifactId: expect.any(String),
      });
      expect(await objectLinks(stack, tenantId, settledId)).toEqual(shapeLinks(shape, ids));
      expect(
        (await streamPositions(stack, tenantId, settledId)).map((s) => s.streamKey).sort(),
      ).toEqual(settlementStreamKeys(shape, ids, ctx.executionId));

      if (shape !== 'task') {
        const runSucceededId = await latestEventId(
          stack,
          tenantId,
          'run.succeeded',
          `payload ->> 'attemptId' = '${ctx.attemptId}'`,
        );
        expect(await eventPayload(stack, tenantId, runSucceededId)).toMatchObject({
          runId: ids.runId,
          workItemId: ctx.workItemId,
          attemptId: ctx.attemptId,
          executionId: ctx.executionId,
        });
        expect(await objectLinks(stack, tenantId, runSucceededId)).toEqual(shapeLinks(shape, ids));
        expect(
          (await streamPositions(stack, tenantId, runSucceededId)).map((s) => s.streamKey).sort(),
        ).toEqual(settlementStreamKeys(shape, ids, ctx.executionId));
        const causation = await sqlScalar<string>(
          stack,
          `SELECT causation_id::text FROM core.events WHERE event_id = $1::uuid`,
          [runSucceededId],
        );
        expect(causation).toBe(settledId);
      }
    },
    120_000,
  );

  it('emits task-only work.dead on final queue failure without null subject', async () => {
    const key = 'wep-task-fail';
    const ctx = await taskOnlyFlow(stack, key);
    await stack.ownerQuery(
      `UPDATE pgboss.job j SET retry_limit=0
         FROM core.work_attempts a
        WHERE a.attempt_id=$1::uuid AND j.id=a.pgboss_job_id`,
      [ctx.attemptId],
    );
    const fail = await failAttempt(stack, ctx, `${key}-fail`);
    expect(fail.status).toBe(200);
    const deadId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'work.dead',
      `payload ->> 'attemptId' = '${ctx.attemptId}'`,
    );
    expect(await eventPayload(stack, stack.ids.tenantA, deadId)).toMatchObject({
      workItemId: ctx.workItemId,
      dispatchId: ctx.dispatchId,
      attemptId: ctx.attemptId,
      recoverability: 'requires_operator',
    });
    const links = await objectLinks(stack, stack.ids.tenantA, deadId);
    expect(links).toEqual(shapeLinks('task', { caseId: ctx.caseId, taskId: ctx.taskId }));
    expect(links.every((l) => l.objectId)).toBe(true);
    expect(
      (await streamPositions(stack, stack.ids.tenantA, deadId)).map((s) => s.streamKey).sort(),
    ).toEqual(shapeStreamKeys('task', ctx));
    expect(await eventCountForType(stack, stack.ids.tenantA, 'run.failed')).toBe(0);
  }, 60_000);

  it('attributes task-only work.parked with full payload and execution stream', async () => {
    const key = 'wep-task-park';
    const ctx = await taskOnlyFlow(stack, key);
    const checkpoint = await stack.post(
      `/v1/worker/executions/${ctx.executionId}/checkpoints`,
      {
        generation: ctx.generation,
        payload: {
          format: 'agentdb.checkpoint.v2',
          cursor: { kind: 'deterministic', value: key },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          resumeFormat: 'agentdb.checkpoint.v2',
        },
      },
      stack.workerAttempt(ctx.token, `${key}-checkpoint`),
    );
    expect(checkpoint.status).toBe(201);
    const parked = await stack.post(
      `/v1/worker/attempts/${ctx.attemptId}/park`,
      { generation: ctx.generation, checkpointId: checkpoint.body['checkpointId'] },
      stack.workerAttempt(ctx.token, `${key}-park`),
    );
    expect(parked.status).toBe(200);
    const checkpointId = String(parked.body['checkpointId']);
    const eventId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'work.parked',
      `payload ->> 'attemptId' = '${ctx.attemptId}'`,
    );
    expect(await eventPayload(stack, stack.ids.tenantA, eventId)).toMatchObject({
      workItemId: ctx.workItemId,
      dispatchId: ctx.dispatchId,
      attemptId: ctx.attemptId,
      checkpointId,
      executionId: ctx.executionId,
      waiting: expect.any(Boolean),
    });
    expect(await objectLinks(stack, stack.ids.tenantA, eventId)).toEqual(
      shapeLinks('task', { caseId: ctx.caseId, taskId: ctx.taskId }),
    );
    expect(
      (await streamPositions(stack, stack.ids.tenantA, eventId)).map((s) => s.streamKey).sort(),
    ).toEqual(
      [
        'tenant-audit',
        `case:${ctx.caseId}`,
        `task:${ctx.taskId}`,
        `execution:${ctx.executionId}`,
      ].sort(),
    );
  }, 60_000);

  it('causes run.failed from work.dead on final run-only failure', async () => {
    const key = 'wep-run-fail';
    const ctx = await runOnlyFlow(stack, key);
    await stack.ownerQuery(
      `UPDATE pgboss.job j SET retry_limit=0
         FROM core.work_attempts a
        WHERE a.attempt_id=$1::uuid AND j.id=a.pgboss_job_id`,
      [ctx.attemptId],
    );
    await failAttempt(stack, ctx, `${key}-fail`);
    const deadId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'work.dead',
      `payload ->> 'attemptId' = '${ctx.attemptId}'`,
    );
    const failedId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'run.failed',
      `payload ->> 'attemptId' = '${ctx.attemptId}'`,
    );
    expect(await eventPayload(stack, stack.ids.tenantA, failedId)).toMatchObject({
      runId: ctx.runId,
      workItemId: ctx.workItemId,
      attemptId: ctx.attemptId,
      executionId: ctx.executionId,
    });
    expect(await objectLinks(stack, stack.ids.tenantA, failedId)).toEqual(
      shapeLinks('run', { runId: ctx.runId }),
    );
    expect(
      (await streamPositions(stack, stack.ids.tenantA, failedId)).map((s) => s.streamKey).sort(),
    ).toEqual(settlementStreamKeys('run', ctx, ctx.executionId));
    const causation = await sqlScalar<string>(
      stack,
      `SELECT causation_id::text FROM core.events WHERE event_id = $1::uuid`,
      [failedId],
    );
    expect(causation).toBe(deadId);
  }, 60_000);

  it('replays accept idempotently without advancing stream positions', async () => {
    const key = 'wep-idem-accept';
    const nonce = randomUUID();
    const input = await prepareQueryInput(stack, { text: `${key}:${nonce}` }, `${key}-in`);
    const body = { installationId: stack.ids.installationA, input: { sha256: input.sha256 } };
    const headers = stack.ada(`${key}-${nonce}`);
    const first = await stack.post('/v1/queries', body, headers);
    expect(first.status).toBe(202);
    const runId = String(first.body['runId']);
    const posBefore = Number(
      await sqlScalar<number>(
        stack,
        `SELECT current_position::int FROM core.event_streams WHERE stream_id = $1::uuid`,
        [runId],
      ),
    );
    const replay = await stack.post('/v1/queries', body, headers);
    expect(replay.status).toBe(202);
    const posAfter = Number(
      await sqlScalar<number>(
        stack,
        `SELECT current_position::int FROM core.event_streams WHERE stream_id = $1::uuid`,
        [runId],
      ),
    );
    expect(posAfter).toBe(posBefore);
  }, 60_000);

  it('rejects same-idempotency different-request accept conflict without mutations', async () => {
    const key = 'wep-idem-conflict';
    const idemKey = `${key}-same`;
    const inputA = await prepareQueryInput(stack, { text: `${key}-a` }, `${key}-in-a`);
    const inputB = await prepareQueryInput(stack, { text: `${key}-b` }, `${key}-in-b`);
    const headers = stack.ada(idemKey);
    const first = await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, input: { sha256: inputA.sha256 } },
      headers,
    );
    expect(first.status).toBe(202);
    const afterFirst = await queryCounts(stack, stack.ids.tenantA);
    const second = await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, input: { sha256: inputB.sha256 } },
      headers,
    );
    expect(second.status).toBeGreaterThanOrEqual(400);
    expect(await queryCounts(stack, stack.ids.tenantA)).toEqual(afterFirst);
  }, 60_000);

  it('ignores stale worker generation without new events or stream movement', async () => {
    const key = 'wep-stale-gen';
    const ctx = await runOnlyFlow(stack, key);
    const tenantId = stack.ids.tenantA;
    const before = await queryCounts(stack, tenantId);
    const posBefore = await sqlRows<{ stream_key: string; current_position: number }>(
      stack,
      `SELECT stream_key, current_position::int FROM core.event_streams
        WHERE tenant_id = $1::uuid ORDER BY stream_key`,
      [tenantId],
    );
    const stale = await stack.post(
      `/v1/worker/attempts/${ctx.attemptId}/complete`,
      { generation: ctx.generation + 1, resultSha256: RESULT_SHA },
      stack.workerAttempt(ctx.token, `${key}-stale`),
    );
    expect(stale.status).toBeGreaterThanOrEqual(400);
    expect(await queryCounts(stack, tenantId)).toEqual(before);
    const posAfter = await sqlRows<{ stream_key: string; current_position: number }>(
      stack,
      `SELECT stream_key, current_position::int FROM core.event_streams
        WHERE tenant_id = $1::uuid ORDER BY stream_key`,
      [tenantId],
    );
    expect(posAfter).toEqual(posBefore);
  }, 60_000);

  it('attributes terminal queue expiry with stable source identity and tenant isolation', async () => {
    const key = 'wep-expire';
    const ctx = await runOnlyFlow(stack, key);
    await stack.ownerQuery(
      `UPDATE pgboss.job j SET retry_limit=0
         FROM core.work_attempts a
        WHERE a.attempt_id=$1::uuid AND j.id=a.pgboss_job_id`,
      [ctx.attemptId],
    );
    const beforeTenantB = await queryCounts(stack, stack.ids.tenantB);
    await stack.expireFixtureAttempt(ctx.attemptId);
    await stack.projectFailedFixtureJobs();
    const eventId = await latestEventId(
      stack,
      stack.ids.tenantA,
      'attempt.expired',
      `payload ->> 'attemptId' = '${ctx.attemptId}'`,
    );
    expect(await eventPayload(stack, stack.ids.tenantA, eventId)).toMatchObject({
      workItemId: ctx.workItemId,
      attemptId: ctx.attemptId,
      dispatchId: ctx.dispatchId,
      generation: ctx.generation,
      exhausted: true,
    });
    const source = await sqlScalar<string>(
      stack,
      `SELECT source_identity FROM core.events WHERE event_id = $1::uuid`,
      [eventId],
    );
    expect(source).toBe(`worker:attempt.expired:${ctx.attemptId}:${ctx.generation}`);
    expect(await objectLinks(stack, stack.ids.tenantA, eventId)).toEqual(
      shapeLinks('run', { runId: ctx.runId }),
    );
    expect(
      (await streamPositions(stack, stack.ids.tenantA, eventId)).map((s) => s.streamKey).sort(),
    ).toEqual(shapeStreamKeys('run', ctx).sort());
    expect(await queryCounts(stack, stack.ids.tenantB)).toEqual(beforeTenantB);
  }, 60_000);

  it('rolls back business rows and events on worker command failpoint', async () => {
    const key = 'wep-failpoint';
    const accepted = await acceptRunQuery(stack, key);
    expect(accepted.status).toBe(202);
    await stack.publishPending();
    const claim = await stack.withOnlyFixtureDispatch(String(accepted.body['dispatchId']), () =>
      stack.post('/v1/worker/claims', {}, stack.worker('worker-1', `${key}-claim`)),
    );
    expect(claim.status).toBe(201);
    const before = await queryCounts(stack, stack.ids.tenantA);
    const executionId = randomUUID();
    await expect(
      withWorkerRequest(
        stack,
        async (client) => {
          await client.query(`SELECT core.cmd_start_execution($1::uuid, $2::uuid, $3::integer)`, [
            executionId,
            claim.body['attemptId'],
            claim.body['generation'],
          ]);
        },
        { failpoint: 'after_attributed_event_insert' },
      ),
    ).rejects.toThrow();
    expect(await queryCounts(stack, stack.ids.tenantA)).toEqual(before);
    const execution = await sqlScalar<number>(
      stack,
      `SELECT count(*)::int FROM core.executions WHERE execution_id = $1::uuid`,
      [executionId],
    );
    expect(execution).toBe(0);
  }, 60_000);

  it('timer claim emits two distinct events on exact applicable streams', async () => {
    const key = 'wep-timer-claim';
    const opened = await stack.post('/v1/cases', { title: key }, stack.ada(`${key}-case`));
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: key },
      stack.ada(`${key}-task`),
    );
    const taskId = String(task.body['taskId']);
    const waitId = randomUUID();
    const timerId = randomUUID();
    await seedDueTimer(stack, caseId, waitId, timerId, taskId);
    const claimed = await coordinatorQuery(
      stack,
      `SELECT core.cmd_claim_due_timers($1) AS claimed`,
      [5],
    );
    const rows = claimed.rows[0]?.['claimed'] as Array<{ waitId: string; timerId: string }>;
    expect(rows).toEqual([{ waitId, timerId, caseId }]);
    const timerEvent = await latestEventId(
      stack,
      stack.ids.tenantA,
      'timer.fired',
      `payload ->> 'waitId' = '${waitId}'`,
    );
    const expiredEvent = await latestEventId(
      stack,
      stack.ids.tenantA,
      'wait.expired',
      `payload ->> 'waitId' = '${waitId}'`,
    );
    expect(timerEvent).not.toBe(expiredEvent);
    expect(await eventPayload(stack, stack.ids.tenantA, timerEvent)).toEqual({ waitId });
    expect(await eventPayload(stack, stack.ids.tenantA, expiredEvent)).toEqual({ waitId });
    const timerSource = await sqlScalar<string>(
      stack,
      `SELECT source_identity FROM core.events WHERE event_id = $1::uuid`,
      [timerEvent],
    );
    const expiredSource = await sqlScalar<string>(
      stack,
      `SELECT source_identity FROM core.events WHERE event_id = $1::uuid`,
      [expiredEvent],
    );
    expect(timerSource).toBe(`case-task:timer.fired:${waitId}`);
    expect(expiredSource).toBe(`case-task:wait.expired:${waitId}`);
    const expectedStreams = [`case:${caseId}`, `task:${taskId}`, 'tenant-audit'].sort();
    expect(
      (await streamPositions(stack, stack.ids.tenantA, timerEvent)).map((s) => s.streamKey).sort(),
    ).toEqual(expectedStreams);
    expect(
      (await streamPositions(stack, stack.ids.tenantA, expiredEvent))
        .map((s) => s.streamKey)
        .sort(),
    ).toEqual(expectedStreams);
    expect(await objectLinks(stack, stack.ids.tenantA, timerEvent)).toEqual([
      { objectId: caseId, roleName: 'context' },
      { objectId: taskId, roleName: 'subject' },
    ]);
  }, 60_000);

  it('denies runtime execute on internal attribution helpers', async () => {
    for (const helper of INTERNAL_ATTRIBUTION_HELPERS) {
      expect(await roleCanExecuteFunction('PUBLIC', helper, undefined, stack.apiConnection)).toBe(
        false,
      );
      expect(
        await roleCanExecuteFunction('agentdb_api', helper, undefined, stack.apiConnection),
      ).toBe(false);
      expect(
        await roleCanExecuteFunction('agentdb_coordinator', helper, undefined, stack.apiConnection),
      ).toBe(false);
    }
  }, 60_000);

  it('retains runtime execute grants on representative public commands', async () => {
    expect(
      await roleCanExecuteFunction('agentdb_api', 'cmd_claim_work', undefined, stack.apiConnection),
    ).toBe(false);
    expect(
      await roleCanExecuteFunction(
        'agentdb_coordinator',
        'cmd_claim_work',
        undefined,
        stack.apiConnection,
      ),
    ).toBe(false);
    for (const command of PUBLIC_WORKER_COMMANDS) {
      expect(
        await roleCanExecuteFunction('agentdb_api', command, undefined, stack.apiConnection),
      ).toBe(true);
      expect(
        await roleCanExecuteFunction(
          'agentdb_coordinator',
          command,
          undefined,
          stack.apiConnection,
        ),
      ).toBe(true);
    }
    for (const command of PUBLIC_TENANT_COMMANDS) {
      expect(
        await roleCanExecuteFunction('agentdb_api', command, undefined, stack.apiConnection),
      ).toBe(true);
    }
    for (const command of PUBLIC_COORDINATOR_COMMANDS) {
      expect(
        await roleCanExecuteFunction(
          'agentdb_coordinator',
          command,
          undefined,
          stack.apiConnection,
        ),
      ).toBe(true);
      expect(
        await roleCanExecuteFunction('agentdb_api', command, undefined, stack.apiConnection),
      ).toBe(false);
    }
  }, 60_000);

  it('avoids deadlock for concurrent reversed run cancel and claim', async () => {
    const key = 'wep-deadlock';
    const accepted = await acceptRunQuery(stack, key);
    expect(accepted.status).toBe(202);
    const runId = String(accepted.body['runId']);
    const dispatchId = String(accepted.body['dispatchId']);
    const [cancel, claim] = await Promise.all([
      stack.post(`/v1/runs/${runId}/cancel`, { expectedVersion: 1 }, stack.ada(`${key}-cancel`)),
      stack.withOnlyFixtureDispatch(dispatchId, () =>
        stack.post('/v1/worker/claims', {}, stack.worker('worker-1', `${key}-claim2`)),
      ),
    ]);
    expect([200, 409]).toContain(cancel.status);
    expect([201, 204, 404, 409], JSON.stringify(claim.body)).toContain(claim.status);
  }, 60_000);
});
