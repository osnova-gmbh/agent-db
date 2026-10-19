import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import type { ClaimMaterializationStack } from './claim-materialization.helpers.ts';
import type { processingFixture } from './durable-processing.helpers.ts';

type Item = Record<string, unknown>;
type Context = {
  stack: () => ClaimMaterializationStack;
  fixture: () => ReturnType<typeof processingFixture>;
  tenant: () => string;
  installation: () => string;
  oldItem: (content: string, namespace: string) => Promise<Item>;
  completedTwin: (content: string, namespace: string) => Promise<Item>;
  setInstallationStatus: (status: 'active' | 'retained') => Promise<void>;
};
const COMMAND =
  'SELECT core.cmd_close_superseded_inactive_processing($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5) AS result';

export function inactiveAttemptClosureCases(context: Context): void {
  it('fences only an inactive exact delivery and rolls back on a refused closure', async () => {
    const stack = context.stack();
    await context.setInstallationStatus('active');
    const content = 'inactive-attempt-' + randomUUID();
    const item = await context.oldItem(content, 'invoice:inactive-original');
    const twin = await context.completedTwin(content, 'invoice:inactive-twin');
    const wrongTwin = await context.completedTwin(
      'different-' + randomUUID(),
      'invoice:inactive-twin',
    );
    const active = await context.fixture().claim(item, 'inactive-claim-' + randomUUID());
    const parameters = [
      context.tenant(),
      item['processingId'],
      twin['processingId'],
      context.installation(),
      'verified completed twin, inactive delivery',
    ];
    const attemptState = async () =>
      (
        await stack.ownerQuery(
          'SELECT lifecycle FROM core.work_attempts WHERE attempt_id=$1::uuid',
          [active.attemptId],
        )
      ).rows[0]?.['lifecycle'];

    // A live queue delivery is never fenced, even when closure has a valid twin.
    await context.setInstallationStatus('retained');
    await expect(stack.coordinatorQuery(COMMAND, parameters)).rejects.toMatchObject({
      message: 'invalid_transition',
      detail: 'inactive exact queue delivery required',
    });
    expect(await attemptState()).toBe('active');
    await stack.ownerQuery(
      `UPDATE pgboss.job j SET state='retry' FROM core.queue_dispatches d
        WHERE d.dispatch_id=$1::uuid AND j.id=d.pgboss_job_id AND j.name=d.queue_name`,
      [item['dispatchId']],
    );
    // Fencing and closure are atomic: retention and twin failures restore the attempt.
    await context.setInstallationStatus('active');
    await expect(stack.coordinatorQuery(COMMAND, parameters)).rejects.toMatchObject({
      message: 'invalid_transition',
      detail: 'retained installation required',
    });
    expect(await attemptState()).toBe('active');
    await context.setInstallationStatus('retained');
    await expect(
      stack.coordinatorQuery(COMMAND, [
        parameters[0],
        parameters[1],
        wrongTwin['processingId'],
        parameters[3],
        parameters[4],
      ]),
    ).rejects.toMatchObject({
      message: 'invalid_transition',
      detail: 'completed superseding processing required',
    });
    expect(await attemptState()).toBe('active');
    // A changed queue generation cannot stand in for the old attempt's delivery.
    await stack.ownerQuery(
      'UPDATE core.work_attempts SET pgboss_retry_count=99 WHERE attempt_id=$1::uuid',
      [active.attemptId],
    );
    await expect(stack.coordinatorQuery(COMMAND, parameters)).rejects.toMatchObject({
      message: 'invalid_transition',
      detail: 'inactive exact queue delivery required',
    });
    await stack.ownerQuery(
      `UPDATE core.work_attempts a SET pgboss_retry_count=j.retry_count
      FROM core.queue_dispatches d JOIN pgboss.job j ON j.id=d.pgboss_job_id AND j.name=d.queue_name
      WHERE a.attempt_id=$1::uuid AND a.dispatch_id=d.dispatch_id`,
      [active.attemptId],
    );
    const closed = await stack.coordinatorQuery(COMMAND, parameters);
    expect(closed.rows[0]?.['result']).toMatchObject({
      state: 'completed',
      reasonCode: 'superseded_by_processing',
      fencedAttempts: [
        { attemptId: active.attemptId, previousLifecycle: 'active', queueState: 'retry' },
      ],
    });
    expect(await attemptState()).toBe('expired');
    const rejected = await stack.post(
      `/v1/worker/attempts/${active.attemptId}/executions`,
      { generation: active.generation },
      stack.workerAttempt(active.token, 'fenced-' + randomUUID()),
    );
    expect(rejected.status).toBeGreaterThanOrEqual(400);
    expect(rejected.status).toBeLessThan(500);
    await stack.coordinatorQuery(COMMAND, parameters);
    const events = await stack.ownerQuery(
      `SELECT payload FROM core.events
      WHERE type_key='processing.inactive_attempts_fenced' AND payload->>'processingId'=$1`,
      [item['processingId']],
    );
    expect(events.rows).toHaveLength(1);
    expect(events.rows[0]?.['payload']).toMatchObject({
      attempts: [{ attemptId: active.attemptId, previousLifecycle: 'active', queueState: 'retry' }],
    });
    await context.setInstallationStatus('active');
  }, 180_000);

  it('keeps inactive-attempt closure restricted to the platform host', async () => {
    const row = await context.stack().ownerQuery(`SELECT
      has_function_privilege('agentdb_api',
        'core.cmd_close_superseded_inactive_processing(uuid,uuid,uuid,uuid,text)','EXECUTE') AS api,
      has_function_privilege('agentdb_queue_api',
        'core.cmd_close_superseded_inactive_processing(uuid,uuid,uuid,uuid,text)','EXECUTE') AS queue,
      has_function_privilege('agentdb_coordinator',
        'core.cmd_close_superseded_inactive_processing(uuid,uuid,uuid,uuid,text)','EXECUTE') AS host`);
    expect(row.rows[0]).toEqual({ api: false, queue: false, host: true });
  });
}
