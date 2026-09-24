import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptRunQuery,
  claimDispatch,
  completeAttemptWithResult,
  failAttempt,
  startWorkLineageStack,
  type WorkLineageStack,
} from './work-lineage-settlement-kind.helpers.ts';
import { acceptIntake, proposeCreate, resolveCreate } from './ws2-intake-case-graph.helpers.ts';

type ClaimedRoot = {
  runId: string;
  workItemId: string;
  dispatchId: string;
  attemptId: string;
  generation: number;
  token: string;
};

describe('deterministic task settlement (WS3-T06 postgres)', () => {
  let stack: WorkLineageStack;

  beforeAll(async () => {
    stack = await startWorkLineageStack({
      project: 'agentdb-ws3-task-settlement',
      port: 55502,
      adminPort: 18142,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  async function createTask(key: string) {
    const opened = await stack.post(
      '/v1/cases',
      { title: `${key} case` },
      stack.ada(`${key}-case`),
    );
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: `${key} task` },
      stack.ada(`${key}-task`),
    );
    return { caseId, taskId: String(task.body['taskId']) };
  }

  async function createClaimedRoots(key: string, count: number) {
    const { caseId, taskId } = await createTask(key);
    const accepted = [];
    for (let index = 0; index < count; index += 1) {
      const response = await acceptRunQuery(stack, `${key}-root-${index}`, { caseId, taskId });
      expect(response.status).toBe(202);
      accepted.push(response);
    }
    await stack.publishPending();
    const roots: ClaimedRoot[] = [];
    for (const [index, response] of accepted.entries()) {
      const claim = await claimDispatch(
        stack,
        String(response.body['dispatchId']),
        `${key}-claim-${index}`,
      );
      expect(claim.status).toBe(201);
      roots.push({
        runId: String(response.body['runId']),
        workItemId: String(response.body['workItemId']),
        dispatchId: String(response.body['dispatchId']),
        attemptId: String(claim.body['attemptId']),
        generation: Number(claim.body['generation']),
        token: String(claim.body['token']),
      });
    }
    return { caseId, taskId, roots };
  }

  async function readTask(taskId: string) {
    const result = await stack.ownerQuery(
      `SELECT lifecycle, version FROM core.tasks WHERE task_id = $1::uuid`,
      [taskId],
    );
    return result.rows[0] ?? {};
  }

  async function settledEventCount(taskId: string) {
    const result = await stack.ownerQuery(
      `SELECT count(*)::int AS n
         FROM core.events e
         JOIN core.event_objects o
           ON o.tenant_id = e.tenant_id AND o.event_id = e.event_id
        WHERE e.type_key = 'task.settled'
          AND o.object_id = $1::uuid
          AND o.role_name = 'subject'`,
      [taskId],
    );
    return Number(result.rows[0]?.['n'] ?? 0);
  }

  it('does not complete a multi-lineage task until every current leaf succeeds', async () => {
    const flow = await createClaimedRoots('ws3-settle-multi', 2);
    const first = await completeAttemptWithResult(
      stack,
      flow.roots[0]!,
      'ws3-settle-multi-complete-0',
    );
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect((await readTask(flow.taskId))['lifecycle']).not.toBe('completed');
    expect(await settledEventCount(flow.taskId)).toBe(0);

    const second = await completeAttemptWithResult(
      stack,
      flow.roots[1]!,
      'ws3-settle-multi-complete-1',
    );
    expect(second.status).toBe(200);
    expect(await readTask(flow.taskId)).toMatchObject({ lifecycle: 'completed' });
    expect(await settledEventCount(flow.taskId)).toBe(1);
    const caseRow = await stack.ownerQuery(
      `SELECT lifecycle FROM core.cases WHERE case_id = $1::uuid`,
      [flow.caseId],
    );
    expect(caseRow.rows[0]?.['lifecycle']).not.toBe('completed');
  });

  it('lets a failed current leaf outrank a succeeded lineage', async () => {
    const flow = await createClaimedRoots('ws3-settle-precedence', 2);
    await stack.ownerQuery(
      `UPDATE pgboss.job j SET retry_limit=0
         FROM core.work_attempts a
        WHERE a.attempt_id=$1::uuid AND j.id=a.pgboss_job_id`,
      [flow.roots[1]!.attemptId],
    );
    expect(
      (await completeAttemptWithResult(stack, flow.roots[0]!, 'ws3-settle-precedence-complete'))
        .status,
    ).toBe(200);
    expect((await failAttempt(stack, flow.roots[1]!, 'ws3-settle-precedence-fail')).status).toBe(
      200,
    );
    expect(await readTask(flow.taskId)).toMatchObject({ lifecycle: 'failed' });
    expect(await settledEventCount(flow.taskId)).toBe(1);
  });

  it('keeps a task non-terminal when an expired attempt is requeued', async () => {
    const flow = await createClaimedRoots('ws3-settle-retryable', 1);
    await stack.expireFixtureAttempt(flow.roots[0]!.attemptId);
    const retried = await claimDispatch(
      stack,
      flow.roots[0]!.dispatchId,
      'ws3-settle-retryable-redelivery',
    );
    expect(retried.status).toBe(201);
    expect(retried.body['attemptId']).not.toBe(flow.roots[0]!.attemptId);
    const expired = await stack.ownerQuery(
      'SELECT lifecycle FROM core.work_attempts WHERE attempt_id=$1::uuid',
      [flow.roots[0]!.attemptId],
    );
    expect(expired.rows[0]?.['lifecycle']).toBe('expired');
    expect((await readTask(flow.taskId))['lifecycle']).not.toBe('failed');
    expect(await settledEventCount(flow.taskId)).toBe(0);
  });

  it('settles exactly once when the last required roots complete concurrently', async () => {
    const flow = await createClaimedRoots('ws3-settle-race', 2);
    const [left, right] = await Promise.all([
      completeAttemptWithResult(stack, flow.roots[0]!, 'ws3-settle-race-left'),
      completeAttemptWithResult(stack, flow.roots[1]!, 'ws3-settle-race-right'),
    ]);
    expect(left.status).toBe(200);
    expect(right.status).toBe(200);
    expect(await readTask(flow.taskId)).toMatchObject({ lifecycle: 'completed' });
    expect(await settledEventCount(flow.taskId)).toBe(1);
  });

  it('settles template-started run-plus-task work without closing the case', async () => {
    const templateKey = `settlement.${randomUUID()}`;
    const provisioned = await stack.post(
      '/v1/case-start-templates',
      {
        templateKey,
        templateVersion: 1,
        installationId: stack.ids.installationA,
        tasks: [{ title: 'Template settlement task' }],
      },
      stack.ada('ws3-settle-template-provision'),
    );
    expect(provisioned.status).toBe(201);
    const accepted = await acceptIntake(stack, 'ws3-settle-template');
    const intakeId = String(accepted.response.body['intakeId']);
    const candidate = await proposeCreate(stack, intakeId, 1, 'ws3-settle-template');
    const resolved = await resolveCreate(
      stack,
      intakeId,
      String(candidate.body['candidateId']),
      2,
      'ws3-settle-template',
      { key: templateKey, version: 1 },
    );
    expect(resolved.status).toBe(200);
    const started = (resolved.body['startedWork'] as Array<Record<string, unknown>>)[0]!;
    await stack.publishPending();
    const claim = await claimDispatch(
      stack,
      String(started['dispatchId']),
      'ws3-settle-template-claim',
    );
    const completed = await completeAttemptWithResult(
      stack,
      {
        attemptId: String(claim.body['attemptId']),
        generation: Number(claim.body['generation']),
        token: String(claim.body['token']),
      },
      'ws3-settle-template-complete',
    );
    expect(completed.status).toBe(200);
    expect(await readTask(String(started['taskId']))).toMatchObject({
      lifecycle: 'completed',
    });
    const caseId = String((resolved.body['case'] as Record<string, unknown>)['caseId']);
    const caseRow = await stack.ownerQuery(
      `SELECT lifecycle FROM core.cases WHERE case_id = $1::uuid`,
      [caseId],
    );
    expect(caseRow.rows[0]?.['lifecycle']).not.toBe('completed');
  });
});
