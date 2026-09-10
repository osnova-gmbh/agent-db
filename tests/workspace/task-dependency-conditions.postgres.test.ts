import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptRunQuery,
  claimDispatch,
  completeAttemptWithResult,
  startWorkLineageStack,
  type WorkLineageStack,
} from './work-lineage-settlement-kind.helpers.ts';

describe('task dependency conditions (WS3-T07 postgres)', () => {
  let stack: WorkLineageStack;

  beforeAll(async () => {
    stack = await startWorkLineageStack({
      project: 'agentdb-ws3-task-dependencies',
      port: 55503,
      adminPort: 18143,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  async function createCase(key: string) {
    const response = await stack.post(
      '/v1/cases',
      { title: `${key} case` },
      stack.ada(`${key}-case`),
    );
    expect(response.status).toBe(201);
    return String(response.body['caseId']);
  }

  async function createTask(caseId: string, key: string) {
    const response = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: `${key} task` },
      stack.ada(`${key}-task`),
    );
    expect(response.status).toBe(201);
    return String(response.body['taskId']);
  }

  async function transition(taskId: string, version: number, lifecycle: string, key: string) {
    return stack.post(
      `/v1/tasks/${taskId}/transitions`,
      { expectedVersion: version, lifecycle },
      stack.ada(key),
    );
  }

  async function depend(
    successorId: string,
    predecessorId: string,
    condition: 'completed' | 'terminal' | undefined,
    key: string,
  ) {
    return stack.post(
      `/v1/tasks/${successorId}/dependencies`,
      { predecessorTaskId: predecessorId, ...(condition ? { condition } : {}) },
      stack.ada(key),
    );
  }

  async function lifecycle(taskId: string) {
    const row = await stack.ownerQuery(
      `SELECT lifecycle, version FROM core.tasks WHERE task_id = $1::uuid`,
      [taskId],
    );
    return row.rows[0] ?? {};
  }

  async function eventCount(type: string, taskId: string) {
    const row = await stack.ownerQuery(
      `SELECT count(*)::int AS n
         FROM core.events event
         JOIN core.event_objects object
           ON object.tenant_id = event.tenant_id AND object.event_id = event.event_id
        WHERE event.type_key = $1
          AND object.object_id = $2::uuid`,
      [type, taskId],
    );
    return Number(row.rows[0]?.['n'] ?? 0);
  }

  it('unblocks a successor once when the default terminal condition is satisfied', async () => {
    const caseId = await createCase('ws3-dep-default');
    const predecessorId = await createTask(caseId, 'ws3-dep-default-pred');
    const successorId = await createTask(caseId, 'ws3-dep-default-succ');
    expect(
      (await depend(successorId, predecessorId, undefined, 'ws3-dep-default-edge')).status,
    ).toBe(201);
    expect(await lifecycle(successorId)).toMatchObject({ lifecycle: 'blocked' });
    expect(
      (await transition(predecessorId, 1, 'in_progress', 'ws3-dep-default-start')).status,
    ).toBe(200);
    expect(
      (await transition(predecessorId, 2, 'completed', 'ws3-dep-default-complete')).status,
    ).toBe(200);
    expect(await lifecycle(successorId)).toMatchObject({ lifecycle: 'ready' });
    expect(await eventCount('task.unblocked', successorId)).toBe(1);
  });

  it('keeps completed-only successors blocked and requests attention on cancellation', async () => {
    const caseId = await createCase('ws3-dep-unsatisfied');
    const predecessorId = await createTask(caseId, 'ws3-dep-unsatisfied-pred');
    const successorId = await createTask(caseId, 'ws3-dep-unsatisfied-succ');
    expect(
      (await depend(successorId, predecessorId, 'completed', 'ws3-dep-unsatisfied-edge')).status,
    ).toBe(201);
    expect(
      (await transition(predecessorId, 1, 'cancelled', 'ws3-dep-unsatisfied-cancel')).status,
    ).toBe(200);
    expect(await lifecycle(successorId)).toMatchObject({ lifecycle: 'blocked' });
    expect(await eventCount('task.unblocked', successorId)).toBe(0);
    expect(
      (await transition(successorId, 2, 'ready', 'ws3-dep-unsatisfied-manual-unblock')).status,
    ).toBe(409);
    const attention = await stack.ownerQuery(
      `SELECT reason, lifecycle
         FROM core.attention_items
        WHERE case_id = $1::uuid`,
      [caseId],
    );
    expect(attention.rows).toHaveLength(1);
    expect(attention.rows[0]).toMatchObject({ lifecycle: 'open' });
    expect(String(attention.rows[0]?.['reason'])).toContain('requires completed');
  });

  it('treats cancellation as satisfying the terminal compatibility condition', async () => {
    const caseId = await createCase('ws3-dep-terminal');
    const predecessorId = await createTask(caseId, 'ws3-dep-terminal-pred');
    const successorId = await createTask(caseId, 'ws3-dep-terminal-succ');
    expect(
      (await depend(successorId, predecessorId, 'terminal', 'ws3-dep-terminal-edge')).status,
    ).toBe(201);
    expect(
      (await transition(predecessorId, 1, 'cancelled', 'ws3-dep-terminal-cancel')).status,
    ).toBe(200);
    expect(await lifecycle(successorId)).toMatchObject({ lifecycle: 'ready' });
    expect(await eventCount('task.unblocked', successorId)).toBe(1);
  });

  it('converges to one unblock when two predecessors complete concurrently', async () => {
    const caseId = await createCase('ws3-dep-race');
    const leftId = await createTask(caseId, 'ws3-dep-race-left');
    const rightId = await createTask(caseId, 'ws3-dep-race-right');
    const successorId = await createTask(caseId, 'ws3-dep-race-succ');
    expect((await transition(leftId, 1, 'in_progress', 'ws3-dep-race-left-start')).status).toBe(
      200,
    );
    expect((await transition(rightId, 1, 'in_progress', 'ws3-dep-race-right-start')).status).toBe(
      200,
    );
    expect((await depend(successorId, leftId, 'completed', 'ws3-dep-race-left-edge')).status).toBe(
      201,
    );
    expect(
      (await depend(successorId, rightId, 'completed', 'ws3-dep-race-right-edge')).status,
    ).toBe(201);
    const [left, right] = await Promise.all([
      transition(leftId, 2, 'completed', 'ws3-dep-race-left-complete'),
      transition(rightId, 2, 'completed', 'ws3-dep-race-right-complete'),
    ]);
    expect(left.status).toBe(200);
    expect(right.status).toBe(200);
    expect(await lifecycle(successorId)).toMatchObject({ lifecycle: 'ready' });
    expect(await eventCount('task.unblocked', successorId)).toBe(1);
  });

  it('invokes dependency evaluation from linked work settlement', async () => {
    const caseId = await createCase('ws3-dep-work');
    const predecessorId = await createTask(caseId, 'ws3-dep-work-pred');
    const successorId = await createTask(caseId, 'ws3-dep-work-succ');
    expect(
      (await depend(successorId, predecessorId, 'completed', 'ws3-dep-work-edge')).status,
    ).toBe(201);
    const accepted = await acceptRunQuery(stack, 'ws3-dep-work-run', {
      caseId,
      taskId: predecessorId,
    });
    await stack.publishPending();
    const claim = await claimDispatch(
      stack,
      String(accepted.body['dispatchId']),
      'ws3-dep-work-claim',
    );
    const completed = await completeAttemptWithResult(
      stack,
      {
        attemptId: String(claim.body['attemptId']),
        generation: Number(claim.body['generation']),
        token: String(claim.body['token']),
      },
      'ws3-dep-work-complete',
    );
    expect(completed.status).toBe(200);
    expect(await lifecycle(predecessorId)).toMatchObject({ lifecycle: 'completed' });
    expect(await lifecycle(successorId)).toMatchObject({ lifecycle: 'ready' });
    expect(await eventCount('task.unblocked', successorId)).toBe(1);
  });

  it('continues rejecting cycles and cross-case edges', async () => {
    const caseId = await createCase('ws3-dep-guards');
    const leftId = await createTask(caseId, 'ws3-dep-guards-left');
    const rightId = await createTask(caseId, 'ws3-dep-guards-right');
    expect((await depend(rightId, leftId, undefined, 'ws3-dep-guards-first')).status).toBe(201);
    expect((await depend(leftId, rightId, undefined, 'ws3-dep-guards-cycle')).status).toBe(400);

    const otherCase = await createCase('ws3-dep-guards-other');
    const otherTask = await createTask(otherCase, 'ws3-dep-guards-other-task');
    expect((await depend(otherTask, leftId, undefined, 'ws3-dep-guards-cross')).status).toBe(400);
  });
});
