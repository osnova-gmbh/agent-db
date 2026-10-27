import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  claimedWork,
  continuationFixture,
  successor,
  type ContinuationFixture,
  type ParentShape,
} from './wait-continuation.helpers.ts';

describe('durable automatic wait continuation', () => {
  let fixture: ContinuationFixture;
  beforeAll(async () => {
    fixture = await continuationFixture();
  }, 300_000);
  afterEach(async () => {
    await fixture?.stack.ownerQuery('SELECT core.set_test_clock(NULL::timestamptz)');
  });
  afterAll(async () => {
    await fixture?.stop();
  }, 120_000);

  it.each<ParentShape>(['run', 'task', 'run_plus_task'])(
    'continues %s after downtime without a client wake',
    async (shape) => {
      const work = await claimedWork(fixture, shape, `automatic-${shape}`);
      const waitId = await work.wait();
      await work.park();
      const parked = await fixture.stack.ownerQuery(
        `SELECT lifecycle,current_attempt_id FROM core.work_items WHERE work_item_id=$1`,
        [work.workItemId],
      );
      expect(parked.rows[0]).toMatchObject({ lifecycle: 'parked', current_attempt_id: null });
      await fixture.stack.restartApi();
      await fixture.stack.restartCoordinator();
      await fixture.due(waitId);
      expect(await fixture.timer.releaseDue()).toBe(1);
      const rows = await successor(fixture, work);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        parent_shape: shape,
        root_work_item_id: work.rootWorkItemId,
        supersedes_work_item_id: work.workItemId,
        generation: work.generation + 1,
        run_id: work.runId,
        case_id: work.caseId,
        task_id: work.taskId,
        resume_checkpoint_id: work.checkpointId,
        prior_execution_id: work.executionId,
        predecessor_lifecycle: 'settled',
        settlement_kind: 'continued',
      });
      expect(rows[0]?.['pgboss_job_id']).toBeTruthy();
      expect(await fixture.timer.releaseDue()).toBe(0);
      const stale = await fixture.stack.post(
        `/v1/worker/attempts/${work.attemptId}/heartbeat`,
        { generation: work.generation },
        fixture.stack.workerAttempt(work.token, `stale-${shape}`),
      );
      expect(stale.status).toBe(409);
      const claim = await fixture.stack.withOnlyFixtureDispatch(
        String(rows[0]?.['dispatch_id']),
        () =>
          fixture.stack.post(
            '/v1/worker/claims',
            {},
            fixture.stack.worker('worker-2', `successor-${shape}`),
          ),
      );
      expect(claim.status, JSON.stringify(claim.body)).toBe(201);
      expect(claim.body['resume']).toMatchObject({
        checkpointId: work.checkpointId,
        priorExecutionId: work.executionId,
      });
    },
    120_000,
  );

  it.each<ParentShape>(['run', 'task', 'run_plus_task'])(
    'catches a timer delivered before %s parks',
    async (shape) => {
      const work = await claimedWork(fixture, shape, `early-${shape}`);
      const waitId = await work.wait();
      await fixture.due(waitId);
      expect(await fixture.timer.releaseDue()).toBe(1);
      expect(await successor(fixture, work)).toHaveLength(0);
      await work.park();
      expect(await successor(fixture, work)).toHaveLength(1);
      const binding = await fixture.stack.ownerQuery(
        `SELECT settlement,continuation FROM core.wait_requirements WHERE wait_id=$1`,
        [waitId],
      );
      expect(binding.rows[0]).toMatchObject({ settlement: 'expired', continuation: 'continued' });
    },
    120_000,
  );

  it('rolls back timer settlement and acknowledgement when another transaction locks its work', async () => {
    const work = await claimedWork(fixture, 'run_plus_task', 'contended');
    const waitId = await work.wait();
    await work.park();
    await fixture.due(waitId);
    await fixture.withWorkLock(work.workItemId, async () => {
      await expect(fixture.timer.releaseDue()).rejects.toThrow();
      const state = await fixture.stack.ownerQuery(
        `SELECT wait.lifecycle,job.state AS job_state FROM core.waits wait
        JOIN core.timers timer USING(tenant_id,wait_id) JOIN pgboss.job job ON job.id=timer.pgboss_job_id WHERE wait.wait_id=$1`,
        [waitId],
      );
      expect(state.rows[0]).toMatchObject({ lifecycle: 'pending', job_state: 'created' });
      expect(await successor(fixture, work)).toHaveLength(0);
    });
    expect(await fixture.timer.releaseDue()).toBe(1);
    expect(await successor(fixture, work)).toHaveLength(1);
  }, 120_000);

  it('coalesces multiple waits, concurrent timer deliveries and explicit resume into one successor', async () => {
    const work = await claimedWork(fixture, 'run_plus_task', 'multiple');
    const first = await work.wait('first');
    const last = await work.wait('last');
    await work.park();
    await fixture.due(first);
    expect(await fixture.timer.releaseDue()).toBe(1);
    expect(await successor(fixture, work)).toHaveLength(0);
    await fixture.due(last);
    const deliveries = await Promise.allSettled([
      fixture.timer.releaseDue(),
      fixture.timer.releaseDue(),
    ]);
    expect(
      deliveries.some((delivery) => delivery.status === 'fulfilled' && delivery.value === 1),
    ).toBe(true);
    const resumed = await fixture.stack.post(
      `/v1/tasks/${work.taskId}/resume`,
      {},
      fixture.stack.ada('multiple-resume'),
    );
    expect(resumed.status, JSON.stringify(resumed.body)).toBe(200);
    const rows = await successor(fixture, work);
    expect(rows).toHaveLength(1);
    expect(resumed.body['workItemId']).toBe(rows[0]?.['work_item_id']);
    const links = await fixture.stack.ownerQuery(
      `SELECT count(DISTINCT successor_work_item_id)::int AS successors
      FROM core.wait_requirements WHERE predecessor_work_item_id=$1`,
      [work.workItemId],
    );
    expect(links.rows[0]?.['successors']).toBe(1);
  }, 120_000);

  it('retains an approval across another wait and API restart, then continues without another reviewer wake', async () => {
    const work = await claimedWork(fixture, 'run_plus_task', 'review-blocked');
    const otherWait = await work.wait('other');
    const requested = await fixture.stack.post(
      `/v1/worker/attempts/${work.attemptId}/human-decisions`,
      {
        generation: work.generation,
        operationId: 'review.exact',
        payloadSha256: 'b'.repeat(64),
        authorizedDeciderId: fixture.stack.ids.ada,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      },
      fixture.stack.workerAttempt(work.token, 'review-blocked-request'),
    );
    expect(requested.status, JSON.stringify(requested.body)).toBe(201);
    await work.park();
    const approved = await fixture.stack.post(
      `/v1/human-decisions/${String(requested.body['requestId'])}/decide`,
      {
        decision: 'approve',
        operationId: 'review.exact',
        payloadSha256: 'b'.repeat(64),
        agentVersionId: requested.body['agentVersionId'],
        packagePinsSha256: requested.body['packagePinsSha256'],
      },
      fixture.stack.ada('review-blocked-approve'),
    );
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body['state']).toBe('approved');
    expect(await successor(fixture, work)).toHaveLength(0);
    await fixture.stack.restartApi();
    await fixture.due(otherWait);
    expect(await fixture.timer.releaseDue()).toBe(1);
    expect(await successor(fixture, work)).toHaveLength(1);
    const exact = await fixture.stack.ownerQuery(
      `SELECT core.accepted_human_decision_receipt($1,$2,decode($3,'hex'),$4,$5) AS accepted`,
      [
        fixture.stack.ids.tenantA,
        requested.body['requestId'],
        'b'.repeat(64),
        'review.exact',
        fixture.stack.ids.ada,
      ],
    );
    expect(exact.rows[0]?.['accepted']).toBe(true);
    const changed = await fixture.stack.ownerQuery(
      `SELECT core.accepted_human_decision_receipt($1,$2,decode($3,'hex'),$4,$5) AS accepted`,
      [
        fixture.stack.ids.tenantA,
        requested.body['requestId'],
        'c'.repeat(64),
        'review.exact',
        fixture.stack.ids.ada,
      ],
    );
    expect(changed.rows[0]?.['accepted']).toBe(false);
  }, 120_000);

  it('restarts actual PostgreSQL before delivering one persisted overdue continuation', async () => {
    const work = await claimedWork(fixture, 'run_plus_task', 'postgres-restart');
    const waitId = await work.wait();
    await work.park();
    await fixture.stack.restartPostgres();
    await fixture.due(waitId);
    expect(await fixture.timer.releaseDue()).toBe(1);
    expect(await successor(fixture, work)).toHaveLength(1);
  }, 180_000);

  it('keeps requirement identity immutable and internal registration unavailable to tenants', async () => {
    const work = await claimedWork(fixture, 'run_plus_task', 'requirement-identity');
    const waitId = await work.wait();
    await expect(
      fixture.stack.ownerQuery(
        `SELECT core.register_wait_requirement($1,$2,$2,$3,'wait.resume',decode($4,'hex'),'{"action":"recheck"}')`,
        [fixture.stack.ids.tenantA, waitId, work.workItemId, 'd'.repeat(64)],
      ),
    ).rejects.toThrow();
    const rights = await fixture.stack.ownerQuery(`SELECT has_function_privilege('agentdb_api',
      'core.register_wait_requirement(uuid,uuid,uuid,uuid,text,bytea,jsonb)','EXECUTE') AS granted`);
    expect(rights.rows[0]?.['granted']).toBe(false);
    await expect(
      fixture.stack.ownerQuery(
        `SELECT core.register_wait_requirement($1,$2,$3,$4,'policy.recheck',decode($5,'hex'),'{"action":"recheck"}')`,
        [fixture.stack.ids.tenantB, randomUUID(), waitId, work.workItemId, 'e'.repeat(64)],
      ),
    ).rejects.toThrow();
  }, 120_000);
});
