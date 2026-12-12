import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { ApiTransactionalQueuePort } from '@agentdb/application';
import { createQueueCutover } from '../../packages/database/src/index.ts';
import { startCutoverFixture } from './pgboss-cutover.helpers.ts';

export async function proveLegacyDispatches(
  f: Awaited<ReturnType<typeof startCutoverFixture>>,
  cutover: ReturnType<typeof createQueueCutover>,
  queue: ApiTransactionalQueuePort,
): Promise<void> {
  const { admin, ids, operator, adapters } = f;
  const first = await f.acceptLegacy();
  const firstDispatch = String(first['dispatchId']);
  const work = await admin.query(
    'SELECT work_item_id,generation FROM core.queue_dispatches WHERE dispatch_id=$1::uuid',
    [firstDispatch],
  );
  await admin.query(
    `INSERT INTO core.work_attempts
       (tenant_id,attempt_id,work_item_id,dispatch_id,worker_principal_id,generation,
        token_hash,lease_expires_at,lifecycle)
       VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::integer,
         decode(repeat('a',64),'hex'),clock_timestamp()-interval '1 minute','expired')`,
    [
      ids.tenantA,
      randomUUID(),
      work.rows[0].work_item_id,
      firstDispatch,
      ids.worker1,
      work.rows[0].generation,
    ],
  );
  const oldQueue = adapters.createCoordinatorQueue();
  await oldQueue.publish({
    queue: 'agentdb.work',
    jobId: `old-${firstDispatch}`,
    payload: {
      kind: 'queue.publication',
      dispatchId: firstDispatch,
      jobId: `agentdb-dispatch-${firstDispatch}`,
      queueName: 'agentdb.work',
      workItemId: String(work.rows[0].work_item_id),
    },
  });
  const oldJob = await admin.query(
    `SELECT id FROM pgboss.job WHERE name='agentdb.work' AND data->>'dispatchId'=$1`,
    [firstDispatch],
  );
  expect(oldJob.rows).toHaveLength(1);
  await admin.query(
    `WITH published AS (
         UPDATE core.outbox_messages SET lifecycle='published'
           WHERE destination='queue.publication'
             AND payload->>'dispatchId'=$1 RETURNING outbox_id)
       INSERT INTO core.outbox_delivery_evidence(outbox_id,job_id)
         SELECT outbox_id,$2 FROM published`,
    [firstDispatch, oldJob.rows[0].id],
  );
  expect((await cutover.inventory()).unboundRunnableDispatches).toBe(1);
  expect(await cutover.step()).toBe('bound-dispatch');
  const bound = await admin.query(
    `SELECT d.pgboss_job_id,d.pgboss_attempt_base,j.retry_limit,
         j.data->>'businessKey' AS key
       FROM core.queue_dispatches d JOIN pgboss.job j ON j.id=d.pgboss_job_id
       WHERE d.dispatch_id=$1::uuid`,
    [firstDispatch],
  );
  expect(bound.rows[0]).toMatchObject({ pgboss_attempt_base: 1, retry_limit: 3 });
  expect(bound.rows[0].key).toMatch(/^work:/);
  expect(
    (await admin.query('SELECT state FROM pgboss.job WHERE id=$1', [oldJob.rows[0].id])).rows[0]
      .state,
  ).toBe('cancelled');
  expect(await cutover.step()).toBeUndefined();

  const second = await f.acceptLegacy();
  const secondDispatch = String(second['dispatchId']);
  await admin.query(
    `UPDATE core.outbox_messages SET lifecycle='published'
       WHERE destination='queue.publication' AND payload->>'dispatchId'=$1`,
    [secondDispatch],
  );
  const failing = createQueueCutover(operator, {
    ...queue,
    send: async () => {
      throw new Error('injected queue outage');
    },
  });
  await expect(failing.step()).rejects.toThrow('injected queue outage');
  expect(
    (
      await admin.query(
        'SELECT pgboss_job_id,queue_transaction_nonce FROM core.queue_dispatches WHERE dispatch_id=$1',
        [secondDispatch],
      )
    ).rows[0],
  ).toEqual({ pgboss_job_id: null, queue_transaction_nonce: null });
  await expect(cutover.enable()).rejects.toThrow();
  expect(await cutover.step()).toBe('bound-dispatch');
  expect(
    (
      await admin.query(
        `SELECT count(*)::integer AS n FROM core.outbox_delivery_evidence e
         JOIN core.outbox_messages o USING(outbox_id)
         WHERE o.payload->>'dispatchId'=$1`,
        [secondDispatch],
      )
    ).rows[0].n,
  ).toBe(1);

  const active = await f.acceptLegacy();
  const activeDispatch = String(active['dispatchId']);
  const activeWork = (
    await admin.query(
      `SELECT tenant_id,work_item_id,generation FROM core.queue_dispatches
         WHERE dispatch_id=$1::uuid`,
      [activeDispatch],
    )
  ).rows[0];
  const activeAttempt = randomUUID();
  await admin.query(
    `INSERT INTO core.work_attempts
       (tenant_id,attempt_id,work_item_id,dispatch_id,worker_principal_id,generation,
         token_hash,lease_expires_at,lifecycle)
       VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::integer,
         decode(repeat('b',64),'hex'),clock_timestamp()-interval '1 minute','active')`,
    [
      ids.tenantA,
      activeAttempt,
      activeWork.work_item_id,
      activeDispatch,
      ids.worker1,
      activeWork.generation,
    ],
  );
  await admin.query(
    `UPDATE core.work_items SET lifecycle='claimed',current_attempt_id=$2::uuid
       WHERE work_item_id=$1::uuid`,
    [activeWork.work_item_id, activeAttempt],
  );
  await expect(cutover.step()).rejects.toThrow('invalid_transition');
  await admin.query('BEGIN');
  try {
    await admin.query('SET LOCAL ROLE agentdb_coordinator');
    const drained = await admin.query('SELECT core.cmd_expire_stale_work_attempts(1) AS result');
    expect(drained.rows[0].result).toHaveLength(1);
    await admin.query('COMMIT');
  } catch (error) {
    await admin.query('ROLLBACK');
    throw error;
  }
  expect(await cutover.step()).toBe('bound-dispatch');
}
