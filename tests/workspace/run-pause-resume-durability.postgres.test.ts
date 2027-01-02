import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { startQueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

/**
 * Pause, resume, interrupt and crash recovery of an agent run over the real HTTP routes, the
 * coordinator and PostgreSQL 17:
 *  - a run parks on its own timer wait; racing timer sweeps fire the wait exactly once, bump the
 *    wait's version, continue the run once at generation + 1 and the successor completes once;
 *  - a run parked on its own waits is cancelled (interrupted). A stale version is refused, the
 *    cancel replays under its key, and the run's waits are cancelled with it (version bumped,
 *    one wait.cancelled each). The case stops waiting, a later timer sweep fires nothing of the
 *    cancelled run, and the next run of the same task neither parks on the dead waits nor is
 *    refused resume because of them;
 *  - a park replayed under its operation key (Idempotency-Key) answers the same receipt, and
 *    the resume of a task replayed under its key answers the same successor, also after an API
 *    restart, without a second successor.
 */
type Body = Record<string, unknown>;

it('keeps pause, resume and interrupt of agent runs exactly-once and free of orphaned waits', async () => {
  const stack = await startQueryWaitStack({
    project: 'pauseresume-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const { installationA: installationId, pool } = stack.ids;
    const ada = (path: string, body: Body, key = randomUUID()) =>
      stack.post(path, body, stack.ada(key));
    const expectStatus = async (
      answer: Promise<{ status: number; body: Body }>,
      status: number,
    ) => {
      const { status: actual, body } = await answer;
      expect(actual, JSON.stringify(body)).toBe(status);
      return body;
    };
    const admit = async (extra: Body = {}): Promise<string> =>
      String(
        (
          await expectStatus(
            ada('/v1/queries', { installationId, input: { text: 'pause me' }, ...extra }),
            202,
          )
        )['itemId'],
      );
    const start = async (itemId: string, subject = 'worker-1') => {
      const claimed = await expectStatus(
        stack.withOnlyFixtureDispatch(itemId, () =>
          stack.post('/v1/worker/claims', { poolId: pool }, stack.worker(subject, randomUUID())),
        ),
        201,
      );
      const work = parseClaimResource(claimed);
      expect(work.workItemId).toBe(itemId);
      const started = await expectStatus(
        stack.post(
          `/v1/worker/attempts/${work.attemptId}/executions`,
          { generation: work.generation },
          stack.workerAttempt(work.token, randomUUID(), subject),
        ),
        201,
      );
      return { ...work, subject, executionId: String(started['executionId']) };
    };
    type Attempt = Awaited<ReturnType<typeof start>>;
    const as = (a: Attempt, path: string, body: Body, key = randomUUID()) =>
      stack.post(path, body, stack.workerAttempt(a.token, key, a.subject));
    const checkpoint = async (a: Attempt, pendingWaits: Body[]) =>
      String(
        (
          await expectStatus(
            as(a, `/v1/worker/executions/${a.executionId}/checkpoints`, {
              generation: a.generation,
              payload: {
                format: 'agentdb.checkpoint.v2',
                resumeFormat: 'agentdb.checkpoint.v2',
                cursor: { kind: 'pause', value: 'waiting' },
                completedActions: [],
                pendingWaits,
                pendingActions: [],
              },
            }),
            201,
          )
        )['checkpointId'],
      );
    const park = (a: Attempt, checkpointId: string, key = randomUUID()) =>
      as(
        a,
        `/v1/worker/attempts/${a.attemptId}/park`,
        { generation: a.generation, checkpointId },
        key,
      );
    const complete = (a: Attempt) =>
      expectStatus(
        as(a, `/v1/worker/attempts/${a.attemptId}/complete`, {
          generation: a.generation,
          resultSha256: 'a'.repeat(64),
        }),
        200,
      );
    const one = async (text: string, values: unknown[]) =>
      (await stack.ownerQuery(text, values)).rows[0] as Body;
    const runOf = (runId: string) =>
      one('SELECT lifecycle, version::int AS version FROM core.runs WHERE run_id = $1', [runId]);
    const waitOf = (waitId: string) =>
      one('SELECT status, version::int AS version FROM core.waits WHERE wait_id = $1', [waitId]);
    const events = async (type: string, key: string, value: string) =>
      Number(
        (
          await one(
            `SELECT count(*)::int AS n FROM core.events WHERE event_type = $1 AND payload->>$2 = $3`,
            [type, key, value],
          )
        )['n'],
      );
    const sweepTimers = async () =>
      Number(
        (await stack.coordinatorQuery('SELECT core.sweep_due_timer_waits(100) AS n')).rows[0]!['n'],
      );

    const caseId = String(
      (await expectStatus(ada('/v1/cases', { title: 'Pause' }), 201))['caseId'],
    );
    const task = async () =>
      String(
        (await expectStatus(ada(`/v1/cases/${caseId}/tasks`, { title: 'Step' }), 201))['taskId'],
      );

    // ---- 1. Pause on a timer: racing sweeps fire it once and the run continues once. ----
    const timerTask = await task();
    const timerItem = await admit({ caseId, taskId: timerTask });
    const sleeper = await start(timerItem);
    const dueAt = new Date(Date.now() + 3_600_000).toISOString();
    const timer = await expectStatus(
      as(sleeper, `/v1/cases/${caseId}/waits`, { kind: 'time', dueAt, taskId: timerTask }),
      201,
    );
    const timerId = String(timer['waitId']);
    const timerCheckpoint = await checkpoint(sleeper, [{ waitId: timerId, kind: 'time' }]);
    const parkKey = randomUUID();
    const parked = await expectStatus(park(sleeper, timerCheckpoint, parkKey), 200);
    expect(parked).toMatchObject({ checkpointId: timerCheckpoint, waiting: true });
    // A park replayed under its key answers the same receipt, also after an API restart.
    expect(await expectStatus(park(sleeper, timerCheckpoint, parkKey), 200)).toEqual(parked);
    await stack.restartApi();
    expect(await expectStatus(park(sleeper, timerCheckpoint, parkKey), 200)).toEqual(parked);
    const paused = await runOf(sleeper.runId);
    expect(paused['lifecycle']).toBe('waiting');
    expect(await waitOf(timerId)).toEqual({ status: 'waiting', version: 1 });
    // Not yet due: the sweep leaves the wait alone.
    expect(await sweepTimers()).toBe(0);
    await stack.ownerQuery(
      `UPDATE core.waits SET wake_at = clock_timestamp() - interval '1 second' WHERE wait_id = $1`,
      [timerId],
    );
    const fired = await Promise.all(Array.from({ length: 6 }, () => sweepTimers()));
    // The coordinator's own sweep may have fired it first; never more than once overall.
    expect(fired.reduce((sum, n) => sum + n, 0)).toBeLessThanOrEqual(1);
    expect(await events('timer.fired', 'waitId', timerId)).toBe(1);
    // The fired wait carries a new version, so a client holding version 1 sees the change.
    expect(await waitOf(timerId)).toEqual({ status: 'satisfied', version: 2 });
    const successors = await stack.ownerQuery(
      `SELECT item_id::text AS item, generation, state FROM core.queue WHERE parent_item_id = $1`,
      [timerItem],
    );
    expect(successors.rows).toEqual([
      { item: expect.any(String), generation: sleeper.generation + 1, state: 'ready' },
    ]);
    const resumedRun = await runOf(sleeper.runId);
    expect(resumedRun).toEqual({ lifecycle: 'queued', version: Number(paused['version']) + 1 });
    const woken = await start(String(successors.rows[0]!['item']), 'worker-2');
    expect(woken.runId).toBe(sleeper.runId);
    expect(woken.resume).toMatchObject({ checkpointId: timerCheckpoint });
    await complete(woken);
    expect(await runOf(sleeper.runId)).toMatchObject({ lifecycle: 'succeeded' });
    expect(await events('attempt.completed', 'attemptId', woken.attemptId)).toBe(1);

    // ---- 2. Interrupt a paused run: its waits go with it. ----
    const stopTask = await task();
    const stopItem = await admit({ caseId, taskId: stopTask });
    const stopped = await start(stopItem);
    const human = await expectStatus(
      as(stopped, `/v1/cases/${caseId}/waits`, { kind: 'human', taskId: stopTask }),
      201,
    );
    const humanId = String(human['waitId']);
    const stopTimer = await expectStatus(
      as(stopped, `/v1/cases/${caseId}/waits`, { kind: 'time', dueAt, taskId: stopTask }),
      201,
    );
    const stopTimerId = String(stopTimer['waitId']);
    const stopCheckpoint = await checkpoint(stopped, [
      { waitId: humanId, kind: 'human' },
      { waitId: stopTimerId, kind: 'time' },
    ]);
    expect(await expectStatus(park(stopped, stopCheckpoint), 200)).toMatchObject({
      waiting: true,
    });
    const before = await runOf(stopped.runId);
    expect(before['lifecycle']).toBe('waiting');
    expect(await one('SELECT lifecycle FROM core.cases WHERE case_id = $1', [caseId])).toEqual({
      lifecycle: 'waiting',
    });
    const cancelPath = `/v1/runs/${stopped.runId}/cancel`;
    const stale = await ada(cancelPath, { expectedVersion: Number(before['version']) - 1 });
    expect(stale.status, JSON.stringify(stale.body)).toBe(409);
    expect(stale.body).toMatchObject({ code: 'version_conflict' });
    const cancelKey = randomUUID();
    const cancelled = await expectStatus(
      ada(cancelPath, { expectedVersion: before['version'] }, cancelKey),
      200,
    );
    expect(cancelled).toMatchObject({ runId: stopped.runId, lifecycle: 'cancelled' });
    expect(
      await expectStatus(ada(cancelPath, { expectedVersion: before['version'] }, cancelKey), 200),
    ).toEqual(cancelled);
    expect(await waitOf(humanId)).toEqual({ status: 'cancelled', version: 2 });
    expect(await waitOf(stopTimerId)).toEqual({ status: 'cancelled', version: 2 });
    expect(await events('wait.cancelled', 'waitId', humanId)).toBe(1);
    expect(await events('wait.cancelled', 'waitId', stopTimerId)).toBe(1);
    expect(await one('SELECT lifecycle FROM core.cases WHERE case_id = $1', [caseId])).toEqual({
      lifecycle: 'open',
    });
    const leftovers = await stack.ownerQuery(
      `SELECT wait_id::text AS wait FROM core.waits WHERE run_id = $1 AND status = 'waiting'`,
      [stopped.runId],
    );
    expect(leftovers.rows).toEqual([]);
    const settled = await stack.ownerQuery(
      `SELECT (SELECT state FROM core.queue WHERE item_id = $1) AS item,
              (SELECT lifecycle FROM core.work_attempts WHERE attempt_id = $2) AS attempt`,
      [stopItem, stopped.attemptId],
    );
    expect(settled.rows).toEqual([{ item: 'done', attempt: 'parked' }]);
    // A due timer of the cancelled run fires nothing and continues nothing.
    await stack.ownerQuery(
      `UPDATE core.waits SET wake_at = clock_timestamp() - interval '1 second' WHERE wait_id = $1`,
      [stopTimerId],
    );
    expect(await sweepTimers()).toBe(0);
    expect(await events('timer.fired', 'waitId', stopTimerId)).toBe(0);
    const revived = await stack.ownerQuery(
      'SELECT count(*)::int AS n FROM core.queue WHERE parent_item_id = $1',
      [stopItem],
    );
    expect(revived.rows).toEqual([{ n: 0 }]);
    // The interrupted run's task cannot be resumed, and the stopped worker is fenced.
    const dead = await ada(`/v1/tasks/${stopTask}/resume`, {});
    expect(dead.status, JSON.stringify(dead.body)).not.toBe(200);
    expect(
      (
        await as(stopped, `/v1/worker/attempts/${stopped.attemptId}/heartbeat`, {
          generation: stopped.generation,
        })
      ).status,
    ).not.toBe(200);

    // ---- 3. The next run of the same task is not held by the dead waits. ----
    const nextItem = await admit({ caseId, taskId: stopTask });
    const next = await start(nextItem);
    const nextCheckpoint = await checkpoint(next, []);
    // Without waits of its own, the park continues at once instead of parking on the dead waits.
    const moved = await expectStatus(park(next, nextCheckpoint), 200);
    expect(moved).toMatchObject({ waiting: false, successorDispatchId: expect.any(String) });
    const continued = await start(String(moved['successorDispatchId']), 'worker-2');
    expect(continued.runId).toBe(next.runId);
    // A wait of its own, finished by the client, lets the task resume once, idempotently.
    const own = await expectStatus(
      as(continued, `/v1/cases/${caseId}/waits`, { kind: 'human', taskId: stopTask }),
      201,
    );
    const ownCheckpoint = await checkpoint(continued, [
      { waitId: String(own['waitId']), kind: 'human' },
    ]);
    expect(await expectStatus(park(continued, ownCheckpoint), 200)).toMatchObject({
      waiting: true,
    });
    await expectStatus(ada(`/v1/waits/${String(own['waitId'])}/cancel`, {}), 200);
    const resumeKey = randomUUID();
    const resumed = await expectStatus(ada(`/v1/tasks/${stopTask}/resume`, {}, resumeKey), 200);
    expect(resumed).toMatchObject({
      taskId: stopTask,
      runId: next.runId,
      checkpointId: ownCheckpoint,
    });
    expect(await expectStatus(ada(`/v1/tasks/${stopTask}/resume`, {}, resumeKey), 200)).toEqual(
      resumed,
    );
    await stack.restartApi();
    expect(await expectStatus(ada(`/v1/tasks/${stopTask}/resume`, {}, resumeKey), 200)).toEqual(
      resumed,
    );
    const resumedItems = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.queue WHERE parent_item_id = $1`,
      [continued.workItemId],
    );
    expect(resumedItems.rows).toEqual([{ n: 1 }]);
    const last = await start(String(resumed['workItemId']));
    expect(last.runId).toBe(next.runId);
    await complete(last);
    expect(await runOf(next.runId)).toMatchObject({ lifecycle: 'succeeded' });
    expect(await runOf(stopped.runId)).toMatchObject({ lifecycle: 'cancelled' });
  } finally {
    await stack.stop();
  }
}, 240_000);
