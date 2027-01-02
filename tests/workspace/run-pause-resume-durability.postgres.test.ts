import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { materializeWaitContinuation } from '../../packages/database/src/commands/wait-continuation.ts';
import { withTenantGucTransaction } from '../../packages/database/src/signals.ts';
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
 *    restart, without a second successor;
 *  - cancellation races the timer sweep and a signal continuation on the same parked wait.
 *    A gate transaction holds one row so the real functions reach their opposing locks in a
 *    fixed order; no deadlock may occur, the loser answers a clean version conflict or skips,
 *    and a replay of the same cancel operation key converges to one consistent state.
 */
type Body = Record<string, unknown>;

type Stack = Awaited<ReturnType<typeof startQueryWaitStack>>;

/** The HTTP and SQL steps both proofs share: a case, tasks, admitted runs, claims, waits and parks. */
async function flows(stack: Stack) {
  const { installationA: installationId, pool } = stack.ids;
  const ada = (path: string, body: Body, key = randomUUID()) =>
    stack.post(path, body, stack.ada(key));
  const expectStatus = async (answer: Promise<{ status: number; body: Body }>, status: number) => {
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

  const caseId = String((await expectStatus(ada('/v1/cases', { title: 'Pause' }), 201))['caseId']);
  const task = async () =>
    String(
      (await expectStatus(ada(`/v1/cases/${caseId}/tasks`, { title: 'Step' }), 201))['taskId'],
    );
  type Attempt = Awaited<ReturnType<typeof start>>;
  return {
    ada,
    expectStatus,
    admit,
    start,
    as,
    checkpoint,
    park,
    complete,
    one,
    runOf,
    waitOf,
    events,
    sweepTimers,
    caseId,
    task,
  } as const;
}

it('keeps pause, resume and interrupt of agent runs exactly-once and free of orphaned waits', async () => {
  const stack = await startQueryWaitStack({
    project: 'pauseresume-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const {
      ada,
      expectStatus,
      admit,
      start,
      as,
      checkpoint,
      park,
      complete,
      one,
      runOf,
      waitOf,
      events,
      sweepTimers,
      caseId,
      task,
    } = await flows(stack);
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

it('races cancellation against timer firing and signal delivery on one wait without deadlock', async () => {
  const stack = await startQueryWaitStack({
    project: 'pauserace-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  const connection = stack.apiConnection;
  const coordinator = new pg.Pool({ ...connection, user: 'agentdb_coordinator', max: 2 });
  coordinator.on('error', () => undefined);
  try {
    const f = await flows(stack);
    const { ada, expectStatus, admit, start, as, checkpoint, park, one, runOf, waitOf, events } = f;
    const caseOf = async () =>
      (await one('SELECT lifecycle FROM core.cases WHERE case_id = $1', [f.caseId]))['lifecycle'];
    const deadlocks = async () =>
      Number(
        (
          await one(
            'SELECT deadlocks::int AS n FROM pg_stat_database WHERE datname = current_database()',
            [],
          )
        )['n'],
      );
    // Backends of this database waiting on a row or transaction lock.
    const lockWaiters = async () =>
      Number(
        (
          await one(
            `SELECT count(DISTINCT pid)::int AS n FROM pg_locks WHERE NOT granted
                AND (database IS NULL
                  OR database = (SELECT oid FROM pg_database WHERE datname = current_database()))`,
            [],
          )
        )['n'],
      );
    const until = async (what: string, ready: () => Promise<boolean>) => {
      const deadline = Date.now() + 20_000;
      while (!(await ready())) {
        if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
        await sleep(25);
      }
    };
    // A gate: one owner transaction holding a row lock until it is released.
    const gate = async (sql: string, values: unknown[]) => {
      const client = new pg.Client({ ...connection, user: 'agentdb_migrator' });
      client.on('error', () => undefined);
      await client.connect();
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE agentdb_owner');
      await client.query(`SELECT set_config('agentdb.scope', 'platform', true)`);
      expect((await client.query(sql, values)).rowCount).toBe(1);
      return async () => {
        await client.query('COMMIT');
        await client.end();
      };
    };
    const settle = <T>(promise: Promise<T>) =>
      promise.then(
        (value) => ({ ok: true as const, value }),
        (error: unknown) => ({ ok: false as const, error }),
      );
    const sweep = () =>
      stack.coordinatorQuery('SELECT core.sweep_due_timer_waits(100) AS n').then((r) => {
        return Number(r.rows[0]!['n']);
      });
    // A run parked on its own timer wait (not yet due), in the shared case.
    const paused = async (dueInMs = 3_600_000) => {
      const taskId = await f.task();
      const itemId = await admit({ caseId: f.caseId, taskId });
      const attempt = await start(itemId);
      const dueAt = new Date(Date.now() + dueInMs).toISOString();
      const wait = await expectStatus(
        as(attempt, `/v1/cases/${f.caseId}/waits`, { kind: 'time', dueAt, taskId }),
        201,
      );
      const waitId = String(wait['waitId']);
      const cp = await checkpoint(attempt, [{ waitId, kind: 'time' }]);
      expect(await expectStatus(park(attempt, cp), 200)).toMatchObject({ waiting: true });
      const run = await runOf(attempt.runId);
      expect(run['lifecycle']).toBe('waiting');
      return {
        attempt,
        itemId,
        waitId,
        runId: attempt.runId,
        version: Number(run['version']),
        dueAt: Date.parse(dueAt),
      };
    };
    const cancel = (runId: string, expectedVersion: number, key: string) =>
      ada(`/v1/runs/${runId}/cancel`, { expectedVersion }, key);
    const makeDue = (waitId: string) =>
      stack.ownerQuery(
        `UPDATE core.waits SET wake_at = clock_timestamp() - interval '1 second' WHERE wait_id = $1`,
        [waitId],
      );
    // After the continuation won: the stale cancel is refused, the same operation key then
    // cancels the continued run once, and replays of that key answer the same body.
    const cancelAfterContinuation = async (
      p: Awaited<ReturnType<typeof paused>>,
      key: string,
      loser: { status: number; body: Body },
    ) => {
      expect(loser.status, JSON.stringify(loser.body)).toBe(409);
      expect(loser.body).toMatchObject({ code: 'version_conflict', retryable: false });
      const moved = await runOf(p.runId);
      expect(moved).toEqual({ lifecycle: 'queued', version: p.version + 1 });
      const successor = await one(
        `SELECT item_id::text AS item, state FROM core.queue WHERE parent_item_id = $1`,
        [p.itemId],
      );
      expect(successor['state']).toBe('ready');
      const done = await expectStatus(cancel(p.runId, p.version + 1, key), 200);
      expect(done).toMatchObject({
        runId: p.runId,
        lifecycle: 'cancelled',
        version: p.version + 2,
      });
      expect(await expectStatus(cancel(p.runId, p.version + 1, key), 200)).toEqual(done);
      expect(await runOf(p.runId)).toEqual({ lifecycle: 'cancelled', version: p.version + 2 });
      expect(
        await one('SELECT state FROM core.queue WHERE item_id = $1', [successor['item']]),
      ).toEqual({ state: 'done' });
      expect(await events('run.cancelled', 'runId', p.runId)).toBe(1);
      expect(await events('wait.cancelled', 'waitId', p.waitId)).toBe(0);
    };

    const before = await deadlocks();

    // ---- A. The timer sweep holds the wait and waits for the parked row; cancel arrives. ----
    const a = await paused();
    let release = await gate('SELECT 1 FROM core.queue WHERE item_id = $1 FOR UPDATE', [a.itemId]);
    await makeDue(a.waitId);
    const swept = settle(sweep());
    await until('the sweep to block on the parked row', async () => (await lockWaiters()) >= 1);
    const aKey = randomUUID();
    const aCancel = settle(cancel(a.runId, a.version, aKey));
    await until('the cancel to block', async () => (await lockWaiters()) >= 2);
    await release();
    const aSweep = await swept;
    expect(aSweep.ok, aSweep.ok ? '' : String(aSweep.error)).toBe(true);
    const aLoser = await aCancel;
    expect(aLoser.ok).toBe(true);
    expect(await deadlocks()).toBe(before);
    expect(await events('timer.fired', 'waitId', a.waitId)).toBe(1);
    expect(await waitOf(a.waitId)).toEqual({ status: 'satisfied', version: 2 });
    await cancelAfterContinuation(a, aKey, aLoser.ok ? aLoser.value : { status: 0, body: {} });

    // ---- B. Cancel holds the run's rows and waits for the run; the timer falls due. ----
    const b = await paused(4_000);
    release = await gate('SELECT 1 FROM core.runs WHERE run_id = $1 FOR UPDATE', [b.runId]);
    const bKey = randomUUID();
    const bCancel = settle(cancel(b.runId, b.version, bKey));
    await until('the cancel to block on the run', async () => (await lockWaiters()) >= 1);
    await sleep(Math.max(0, b.dueAt + 200 - Date.now()));
    // The sweep must not queue behind the cancel: the cancel already holds the wait.
    const bSweep = settle(sweep());
    const first = await Promise.race([
      bSweep.then(() => 'sweep' as const),
      until('a second lock waiter', async () => (await lockWaiters()) >= 2).then(
        () => 'blocked' as const,
      ),
    ]);
    await release();
    const bSwept = await bSweep;
    const bDone = await bCancel;
    expect(await deadlocks()).toBe(before);
    expect(first).toBe('sweep');
    expect(bSwept).toEqual({ ok: true, value: 0 });
    expect(bDone.ok).toBe(true);
    const bBody = bDone.ok ? bDone.value : { status: 0, body: {} };
    expect(bBody.status, JSON.stringify(bBody.body)).toBe(200);
    expect(bBody.body).toMatchObject({ lifecycle: 'cancelled', version: b.version + 1 });
    expect(await expectStatus(cancel(b.runId, b.version, bKey), 200)).toEqual(bBody.body);
    expect(await waitOf(b.waitId)).toEqual({ status: 'cancelled', version: 2 });
    expect(await events('wait.cancelled', 'waitId', b.waitId)).toBe(1);
    expect(await sweep()).toBe(0);
    expect(await events('timer.fired', 'waitId', b.waitId)).toBe(0);
    expect(await runOf(b.runId)).toEqual({ lifecycle: 'cancelled', version: b.version + 1 });
    expect(
      (
        await stack.ownerQuery(
          'SELECT count(*)::int AS n FROM core.queue WHERE parent_item_id = $1',
          [b.itemId],
        )
      ).rows,
    ).toEqual([{ n: 0 }]);

    // ---- C. A signal continuation holds the wait and waits for the parked row; cancel. ----
    const c = await paused();
    release = await gate('SELECT 1 FROM core.queue WHERE item_id = $1 FOR UPDATE', [c.itemId]);
    const tenantId = String(
      (await one('SELECT tenant_id::text AS t FROM core.waits WHERE wait_id = $1', [c.waitId]))[
        't'
      ],
    );
    const signalled = settle(
      withTenantGucTransaction(coordinator, { scope: 'platform' }, (client) =>
        materializeWaitContinuation(client, {
          tenantId,
          waitId: c.waitId,
          triggerKind: 'signal',
        }),
      ),
    );
    await until(
      'the continuation to block on the parked row',
      async () => (await lockWaiters()) >= 1,
    );
    const cKey = randomUUID();
    const cCancel = settle(cancel(c.runId, c.version, cKey));
    await until('the cancel to block', async () => (await lockWaiters()) >= 2);
    await release();
    const cSignal = await signalled;
    expect(cSignal.ok, cSignal.ok ? '' : String(cSignal.error)).toBe(true);
    expect(cSignal.ok && cSignal.value.continued).toBe(true);
    const cLoser = await cCancel;
    expect(await deadlocks()).toBe(before);
    expect(await waitOf(c.waitId)).toEqual({ status: 'satisfied', version: 2 });
    await cancelAfterContinuation(c, cKey, cLoser.ok ? cLoser.value : { status: 0, body: {} });

    // Nothing of the three runs is left waiting, so the case no longer waits.
    const left = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.waits WHERE case_id = $1 AND status = 'waiting'`,
      [f.caseId],
    );
    expect(left.rows).toEqual([{ n: 0 }]);
    expect(await caseOf()).toBe('open');
  } finally {
    await coordinator.end();
    await stack.stop();
  }
}, 240_000);
