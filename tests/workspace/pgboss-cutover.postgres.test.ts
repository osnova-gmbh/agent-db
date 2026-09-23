import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createCoordinatorTimerQueue,
  createQueueCutover,
} from '../../packages/database/src/index.ts';
import { tenantHeaders } from './publication-stack.helpers.ts';
import { startCutoverFixture } from './pgboss-cutover.helpers.ts';
import { proveLegacyDispatches } from './pgboss-cutover-dispatch-proof.ts';

describe('populated pg-boss cutover', () => {
  let f: Awaited<ReturnType<typeof startCutoverFixture>>;
  beforeAll(async () => {
    f = await startCutoverFixture();
  }, 240_000);
  afterAll(async () => {
    await f?.stop();
  }, 120_000);

  it('preserves budget and audit, binds current work, and enables after replay-safe drain', async () => {
    const { admin, ids, operator, adapters } = f;
    const queue = adapters.createTransactionalApiQueue();
    await queue.start();
    const cutover = createQueueCutover(operator, queue);
    const ordinaryPool = new pg.Pool({ ...f.ctx.connection('agentdb_api'), max: 1 });
    try {
      await expect(createQueueCutover(ordinaryPool, queue).inventory()).rejects.toThrow(
        'permission_denied',
      );
    } finally {
      await ordinaryPool.end();
    }
    await proveLegacyDispatches(f, cutover, queue);

    const delayed = await f.acceptLegacy();
    const delayedDispatch = String(delayed['dispatchId']);
    const retryDue = new Date(Date.now() + 120_000);
    const delayedLink = await f.attachLegacyProcessing(delayedDispatch, 2, 3, 'retry', retryDue);
    expect(await cutover.step()).toBe('bound-dispatch');
    const delayedJob = (
      await admin.query(
        `SELECT d.pgboss_attempt_base,j.retry_limit,j.start_after
         FROM core.queue_dispatches d JOIN pgboss.job j ON j.id=d.pgboss_job_id
         WHERE d.dispatch_id=$1::uuid`,
        [delayedDispatch],
      )
    ).rows[0];
    expect(delayedJob.pgboss_attempt_base).toBe(2);
    expect(delayedJob.retry_limit).toBe(0);
    expect(new Date(delayedJob.start_after).getTime()).toBeGreaterThan(Date.now());
    expect(
      (
        await admin.query(
          'SELECT processing_id FROM core.processing_receipts WHERE intake_id=$1::uuid',
          [delayedLink.intakeId],
        )
      ).rows[0].processing_id,
    ).toBe(delayedLink.processingId);

    const exhausted = await f.acceptLegacy();
    const exhaustedDispatch = String(exhausted['dispatchId']);
    const exhaustedLink = await f.attachLegacyProcessing(
      exhaustedDispatch,
      3,
      3,
      'retry',
      new Date(Date.now() - 1000),
    );
    expect(await cutover.step()).toBe('exhausted');
    expect(
      (
        await admin.query(
          'SELECT state,reason_code FROM core.processing_items WHERE processing_id=$1::uuid',
          [exhaustedLink.processingId],
        )
      ).rows[0],
    ).toEqual({ state: 'review_required', reason_code: 'cutover_retry_exhausted' });
    expect(
      (
        await admin.query(
          'SELECT pgboss_job_id FROM core.queue_dispatches WHERE dispatch_id=$1::uuid',
          [exhaustedDispatch],
        )
      ).rows[0].pgboss_job_id,
    ).toBeNull();

    const completedProcessing = await f.acceptLegacy();
    const completedDispatch = String(completedProcessing['dispatchId']);
    const completedLink = await f.attachLegacyProcessing(
      completedDispatch,
      1,
      3,
      'completed',
      null,
    );
    expect(await cutover.step()).toBe('retired-processing');
    expect(
      (
        await admin.query('SELECT state FROM core.processing_items WHERE processing_id=$1::uuid', [
          completedLink.processingId,
        ])
      ).rows[0].state,
    ).toBe('completed');

    const paused = await f.acceptLegacy();
    const pausedDispatch = String(paused['dispatchId']);
    const pausedLink = await f.attachLegacyProcessing(pausedDispatch, 1, 3, 'paused', null);
    expect(await cutover.step()).toBe('retired-processing');
    expect(
      (
        await admin.query('SELECT state FROM core.processing_items WHERE processing_id=$1::uuid', [
          pausedLink.processingId,
        ])
      ).rows[0].state,
    ).toBe('paused');
    expect(
      (
        await admin.query('SELECT pgboss_job_id FROM core.queue_dispatches WHERE dispatch_id=$1', [
          pausedDispatch,
        ])
      ).rows[0].pgboss_job_id,
    ).toBeNull();

    const genericExhausted = await f.acceptLegacy();
    const genericDispatch = String(genericExhausted['dispatchId']);
    const genericWork = (
      await admin.query(
        'SELECT work_item_id,generation FROM core.queue_dispatches WHERE dispatch_id=$1::uuid',
        [genericDispatch],
      )
    ).rows[0];
    await admin.query(
      `INSERT INTO core.work_attempts
       (tenant_id,attempt_id,work_item_id,dispatch_id,worker_principal_id,generation,
        token_hash,lease_expires_at,lifecycle)
       SELECT $1::uuid,gen_random_uuid(),$2::uuid,$3::uuid,$4::uuid,$5::integer,
         decode(repeat('c',64),'hex'),clock_timestamp()-interval '1 minute','expired'
       FROM generate_series(1,5)`,
      [ids.tenantA, genericWork.work_item_id, genericDispatch, ids.worker1, genericWork.generation],
    );
    expect(await cutover.step()).toBe('exhausted');
    expect(
      (
        await admin.query('SELECT lifecycle FROM core.work_items WHERE work_item_id=$1', [
          genericWork.work_item_id,
        ])
      ).rows[0].lifecycle,
    ).toBe('dead');
    expect(
      (
        await admin.query('SELECT pgboss_job_id FROM core.queue_dispatches WHERE dispatch_id=$1', [
          genericDispatch,
        ])
      ).rows[0].pgboss_job_id,
    ).toBeNull();

    const prepared = await f.prepareLegacyAction();
    const uncertain = await f.prepareLegacyAction();
    const completed = await f.prepareLegacyAction();
    const timedOut = await f.prepareLegacyAction();
    const timedOutAttempt = randomUUID();
    await admin.query(
      `INSERT INTO core.action_attempts
       (tenant_id,attempt_id,action_id,kind,generation,lifecycle)
       VALUES($1::uuid,$2::uuid,$3::uuid,'dispatch',1,'active')`,
      [ids.tenantA, timedOutAttempt, timedOut],
    );
    await admin.query(
      `UPDATE core.actions SET lifecycle='dispatching',current_attempt_id=$3::uuid,
         version=version+1 WHERE tenant_id=$1::uuid AND action_id=$2::uuid`,
      [ids.tenantA, timedOut, timedOutAttempt],
    );
    await admin.query(
      `INSERT INTO core.provider_dispatch_authorities
       (tenant_id,attempt_id,token_hash,resource_key,expires_at,consumed_at)
       VALUES($1::uuid,$2::uuid,decode(repeat('d',64),'hex'),$3,
         clock_timestamp()-interval '1 minute',clock_timestamp()-interval '2 minutes')`,
      [ids.tenantA, timedOutAttempt, `cutover-provider:${timedOut}`],
    );
    await expect(cutover.step()).rejects.toThrow('invalid_transition');
    await admin.query('BEGIN');
    try {
      await admin.query('SELECT core.adopt_system_context()');
      await admin.query('SELECT core.expire_provider_dispatches()');
      await admin.query('COMMIT');
    } catch (error) {
      await admin.query('ROLLBACK');
      throw error;
    }
    expect(
      (await admin.query('SELECT lifecycle FROM core.actions WHERE action_id=$1', [timedOut]))
        .rows[0].lifecycle,
    ).toBe('unknown');
    await admin.query(
      `UPDATE core.actions SET lifecycle='unknown',version=version+1
       WHERE tenant_id=$1::uuid AND action_id=$2::uuid`,
      [ids.tenantA, uncertain],
    );
    await admin.query(
      `UPDATE core.actions SET lifecycle='succeeded',version=version+1
       WHERE tenant_id=$1::uuid AND action_id=$2::uuid`,
      [ids.tenantA, completed],
    );
    const ada = (key: string) => tenantHeaders('', 'ada', ids.tenantA!, key);
    const opened = await f.post(
      '/v1/cases',
      { title: 'Cutover time wait' },
      ada(`cutover-case-${randomUUID()}`),
    );
    expect(opened.status, JSON.stringify(opened.body)).toBe(201);
    const wait = await f.post(
      `/v1/cases/${String(opened.body['caseId'])}/waits`,
      { kind: 'time', dueAt: new Date(Date.now() + 60_000).toISOString(), mandatory: true },
      ada(`cutover-wait-${randomUUID()}`),
    );
    expect(wait.status, JSON.stringify(wait.body)).toBe(201);
    expect((await cutover.inventory()).unboundRunnableActions).toBeGreaterThanOrEqual(2);
    await expect(cutover.enable()).rejects.toThrow();
    const operations: string[] = [];
    for (let index = 0; index < 20; index += 1) {
      const operation = await cutover.step();
      if (!operation) break;
      operations.push(operation);
    }
    expect(operations).toContain('bound-action-dispatch');
    expect(operations).toContain('bound-action-reconcile');
    expect(operations).toContain('bound-timer');
    expect(operations).toContain('reconciled-outbox');
    const actionJobs = await admin.query(
      `SELECT action_id,kind FROM core.action_queue_jobs
       WHERE tenant_id=$1::uuid AND pgboss_job_id IS NOT NULL
         AND action_id IN ($2::uuid,$3::uuid,$4::uuid,$5::uuid) ORDER BY action_id`,
      [ids.tenantA, prepared, uncertain, completed, timedOut],
    );
    expect(actionJobs.rows).toEqual(
      expect.arrayContaining([
        { action_id: prepared, kind: 'dispatch' },
        { action_id: uncertain, kind: 'reconcile' },
        { action_id: timedOut, kind: 'reconcile' },
      ]),
    );
    expect(actionJobs.rows.some((row) => row.action_id === completed)).toBe(false);
    expect(
      (await admin.query('SELECT lifecycle FROM core.actions WHERE action_id=$1', [completed]))
        .rows[0].lifecycle,
    ).toBe('succeeded');
    const timer = await admin.query(
      `SELECT t.pgboss_job_id,j.name,j.state FROM core.timers t
       JOIN pgboss.job j ON j.id=t.pgboss_job_id WHERE t.wait_id=$1::uuid`,
      [wait.body['waitId']],
    );
    expect(timer.rows[0]).toMatchObject({ name: 'agentdb.timer', state: 'created' });

    const restartedPool = new pg.Pool({
      ...f.ctx.connection('agentdb_local'),
      password: f.ctx.env.POSTGRES_PASSWORD,
      max: 1,
    });
    try {
      expect(await createQueueCutover(restartedPool, queue).step()).toBeUndefined();
    } finally {
      await restartedPool.end();
    }
    const enabled = await cutover.enable();
    expect(enabled).toMatchObject({
      cutoverEnabled: true,
      unboundRunnableDispatches: 0,
      unboundRunnableActions: 0,
      unboundScheduledTimers: 0,
      pendingLegacyPublications: 0,
    });
    expect((await admin.query('SELECT core.recovery_predicates_ok() AS ok')).rows[0].ok).toBe(true);
    expect(
      (
        await admin.query(
          `SELECT has_function_privilege('agentdb_coordinator',
            'core.cmd_claim_due_timers_before_cutover(integer)','EXECUTE') AS allowed`,
        )
      ).rows[0].allowed,
    ).toBe(false);
    await admin.query(
      "UPDATE core.timers SET due_at=clock_timestamp()-interval '1 second' WHERE wait_id=$1::uuid",
      [wait.body['waitId']],
    );
    await admin.query(
      "UPDATE pgboss.job SET start_after=clock_timestamp()-interval '1 second' WHERE id=$1",
      [timer.rows[0].pgboss_job_id],
    );
    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE agentdb_coordinator');
      await expect(admin.query('SELECT core.cmd_claim_due_timers(1)')).rejects.toThrow(
        'invalid_transition',
      );
    } finally {
      await admin.query('ROLLBACK');
    }
    expect(await createCoordinatorTimerQueue(operator, queue).releaseDue()).toBe(1);
    expect(
      (
        await admin.query('SELECT lifecycle FROM core.timers WHERE wait_id=$1::uuid', [
          wait.body['waitId'],
        ])
      ).rows[0].lifecycle,
    ).toBe('fired');
  }, 120_000);
});
