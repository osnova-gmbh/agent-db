import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  claimQueuedWork,
  continuationFixture,
  queuedWork,
  successor,
  type ContinuationFixture,
  type ParentShape,
} from './wait-continuation.helpers.ts';

const shapes: ParentShape[] = ['run', 'task', 'run_plus_task'];
const timings = ['before-claim', 'before-park', 'after-park'] as const;

describe('waits bound before their work is claimed', () => {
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

  for (const timing of timings) {
    it.each(shapes)(
      `${timing}: a queued %s leaf resumes once with its exact checkpoint`,
      async (shape) => {
        const prefix = `queued-${timing}-${shape}`;
        const queued = await queuedWork(fixture, shape, prefix);
        const waitId = await queued.wait();
        const binding = await fixture.stack.ownerQuery(
          `SELECT predecessor_work_item_id,continuation
        FROM core.wait_requirements WHERE wait_id=$1`,
          [waitId],
        );
        expect(binding.rows).toHaveLength(1);
        expect(binding.rows[0]).toMatchObject({
          predecessor_work_item_id: queued.workItemId,
          continuation: 'pending',
        });
        if (timing === 'before-claim') {
          await fixture.due(waitId);
          expect(await fixture.timer.releaseDue()).toBe(1);
          expect(await successor(fixture, queued)).toHaveLength(0);
        }
        const work = await claimQueuedWork(fixture, queued, prefix);
        if (timing === 'before-park') {
          await fixture.due(waitId);
          expect(await fixture.timer.releaseDue()).toBe(1);
          expect(await successor(fixture, work)).toHaveLength(0);
        }
        await work.park();
        if (timing === 'after-park') {
          expect(await successor(fixture, work)).toHaveLength(0);
          await fixture.due(waitId);
          expect(await fixture.timer.releaseDue()).toBe(1);
        }
        const children = await successor(fixture, work);
        expect(children).toHaveLength(1);
        expect(children[0]).toMatchObject({
          parent_shape: shape,
          root_work_item_id: work.rootWorkItemId,
          supersedes_work_item_id: work.workItemId,
          generation: work.generation + 1,
          resume_checkpoint_id: work.checkpointId,
          prior_execution_id: work.executionId,
          predecessor_lifecycle: 'settled',
          settlement_kind: 'continued',
        });
        expect(children[0]?.['pgboss_job_id']).toBeTruthy();
        expect(await fixture.timer.releaseDue()).toBe(0);
      },
      120_000,
    );
  }

  it.each(shapes)(
    'rejects ambiguous queued %s roots before committing any wait',
    async (shape) => {
      const queued = await queuedWork(fixture, shape, `queued-ambiguous-${shape}`);
      const extraWork = randomUUID();
      const extraDispatch = randomUUID();
      await fixture.stack.ownerQuery(
        `SELECT core.create_work_with_dispatch($1,$2,$3,$4,$5,$6,$7,$8,1,
      NULL,NULL,NULL,NULL,NULL,'{}'::jsonb,NULL)`,
        [
          fixture.stack.ids.tenantA,
          extraWork,
          extraDispatch,
          shape,
          queued.runId,
          queued.caseId,
          queued.taskId,
          fixture.stack.ids.pool,
        ],
      );
      await fixture.stack.admitFixtureDispatch(extraDispatch);
      await expect(queued.wait()).rejects.toThrow(/ambiguous_route/);
      const stored = await fixture.stack.ownerQuery(
        `SELECT count(*)::int AS n FROM core.wait_requirements
      WHERE predecessor_work_item_id IN ($1,$2)`,
        [queued.workItemId, extraWork],
      );
      expect(stored.rows[0]?.['n']).toBe(0);
      expect(await successor(fixture, queued)).toHaveLength(0);
    },
    120_000,
  );

  it.each(shapes)(
    'does not revive a cancelled parent for a wait captured while %s was queued',
    async (shape) => {
      const queued = await queuedWork(fixture, shape, `queued-cancelled-${shape}`);
      const waitId = await queued.wait();
      const resource = queued.runId ? `/v1/runs/${queued.runId}` : `/v1/cases/${queued.caseId}`;
      const parent = await fixture.stack.get(resource, fixture.stack.ada(`queued-${shape}-parent`));
      expect(parent.status).toBe(200);
      const cancelled = await fixture.stack.post(
        `${resource}/cancel`,
        { expectedVersion: parent.body['version'] },
        fixture.stack.ada(`queued-${shape}-cancel`),
      );
      expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
      await fixture.due(waitId);
      await fixture.timer.releaseDue();
      expect(await successor(fixture, queued)).toHaveLength(0);
      const after = await fixture.stack.get(resource, fixture.stack.ada(`queued-${shape}-after`));
      expect(after.body['lifecycle']).toBe('cancelled');
    },
    120_000,
  );
});
