import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptRunQuery,
  claimDispatch,
  completeAttemptWithResult,
  startWorkLineageStack,
  type WorkLineageStack,
} from './work-lineage-settlement-kind.helpers.ts';

describe('case cancellation propagation (WS3-T09 postgres)', () => {
  let stack: WorkLineageStack;

  beforeAll(async () => {
    stack = await startWorkLineageStack({
      project: 'agentdb-ws3-cancel-propagation',
      port: 55604,
      adminPort: 18144,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  async function createClaimedCase(key: string) {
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
    const taskId = String(task.body['taskId']);
    const accepted = await acceptRunQuery(stack, `${key}-run`, { caseId, taskId });
    await stack.publishPending();
    const claim = await claimDispatch(stack, String(accepted.body['dispatchId']), `${key}-claim`);
    return {
      caseId,
      taskId,
      runId: String(accepted.body['runId']),
      workItemId: String(accepted.body['workItemId']),
      dispatchId: String(accepted.body['dispatchId']),
      attemptId: String(claim.body['attemptId']),
      generation: Number(claim.body['generation']),
      token: String(claim.body['token']),
    };
  }

  async function currentCaseVersion(caseId: string) {
    const row = await stack.ownerQuery(`SELECT version FROM core.cases WHERE case_id = $1::uuid`, [
      caseId,
    ]);
    return Number(row.rows[0]?.['version']);
  }

  async function seedAction(caseId: string, lifecycle: string) {
    const actionId = randomUUID();
    const attemptId = randomUUID();
    const workspace = await stack.ownerQuery(
      `SELECT workspace_id
         FROM core.cases
        WHERE tenant_id = $1::uuid AND case_id = $2::uuid`,
      [stack.ids.tenantA, caseId],
    );
    await stack.ownerQuery(
      `INSERT INTO core.objects (
         tenant_id, object_id, type_key, type_version, workspace_id
       ) VALUES ($1::uuid, $2::uuid, 'action', 1, $3::uuid)`,
      [stack.ids.tenantA, actionId, workspace.rows[0]?.['workspace_id']],
    );
    await stack.ownerQuery(
      `INSERT INTO core.actions (
         tenant_id, action_id, lifecycle, case_id, provider, credential_account,
         operation, idempotency_key, principal_id, input_sha256
       ) VALUES (
         $1::uuid, $2::uuid, $3, $4::uuid, 'test-provider', 'test-account',
         'test-operation', $5, $6::uuid, decode(repeat('ab', 32), 'hex')
       )`,
      [stack.ids.tenantA, actionId, lifecycle, caseId, `action-${actionId}`, stack.ids.ada],
    );
    if (lifecycle === 'dispatching') {
      await stack.ownerQuery(
        `INSERT INTO core.action_attempts (
           tenant_id, attempt_id, action_id, kind, generation, lifecycle
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'dispatch', 1, 'active')`,
        [stack.ids.tenantA, attemptId, actionId],
      );
      await stack.ownerQuery(
        `UPDATE core.actions
            SET current_attempt_id = $2::uuid
          WHERE tenant_id = $1::uuid AND action_id = $3::uuid`,
        [stack.ids.tenantA, attemptId, actionId],
      );
    }
    return { actionId, attemptId };
  }

  it('atomically cancels case-bound work and routes uncertain actions to reconciliation', async () => {
    const flow = await createClaimedCase('ws3-cancel-full');
    const execution = await stack.post(
      `/v1/worker/attempts/${flow.attemptId}/executions`,
      { generation: flow.generation },
      stack.workerAttempt(flow.token, 'ws3-cancel-full-execution'),
    );
    expect(execution.status).toBe(201);
    const dueAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const wait = await stack.post(
      `/v1/cases/${flow.caseId}/waits`,
      { kind: 'time', dueAt, taskId: flow.taskId },
      stack.ada('ws3-cancel-full-wait'),
    );
    expect(wait.status).toBe(201);
    const prepared = await seedAction(flow.caseId, 'prepared');
    const awaiting = await seedAction(flow.caseId, 'awaiting_approval');
    const dispatching = await seedAction(flow.caseId, 'dispatching');
    const unknown = await seedAction(flow.caseId, 'unknown');
    const expectedVersion = await currentCaseVersion(flow.caseId);
    const headers = stack.ada('ws3-cancel-full-command');

    const cancelled = await stack.post(
      `/v1/cases/${flow.caseId}/cancel`,
      { expectedVersion },
      headers,
    );
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(cancelled.body).toMatchObject({ caseId: flow.caseId, lifecycle: 'cancelled' });
    const replay = await stack.post(
      `/v1/cases/${flow.caseId}/cancel`,
      { expectedVersion },
      headers,
    );
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(cancelled.body);

    const state = await stack.ownerQuery(
      `SELECT
         (SELECT lifecycle FROM core.tasks WHERE task_id = $1::uuid) AS task,
         (SELECT lifecycle FROM core.waits WHERE wait_id = $2::uuid) AS wait,
         (SELECT lifecycle FROM core.timers WHERE wait_id = $2::uuid) AS timer,
         (SELECT lifecycle FROM core.runs WHERE run_id = $3::uuid) AS run,
         (SELECT lifecycle FROM core.work_items WHERE work_item_id = $4::uuid) AS work,
         (SELECT settlement_kind FROM core.work_items WHERE work_item_id = $4::uuid) AS settlement,
         (SELECT lifecycle FROM core.work_attempts WHERE attempt_id = $5::uuid) AS attempt,
         (SELECT lifecycle FROM core.executions WHERE execution_id = $6::uuid) AS execution,
         (SELECT lifecycle FROM core.queue_dispatches WHERE dispatch_id = $7::uuid) AS dispatch`,
      [
        flow.taskId,
        wait.body['waitId'],
        flow.runId,
        flow.workItemId,
        flow.attemptId,
        execution.body['executionId'],
        flow.dispatchId,
      ],
    );
    expect(state.rows[0]).toMatchObject({
      task: 'cancelled',
      wait: 'cancelled',
      timer: 'cancelled',
      run: 'cancelled',
      work: 'settled',
      settlement: 'cancelled',
      attempt: 'superseded',
      execution: 'interrupted',
      dispatch: 'obsolete',
    });

    const actions = await stack.ownerQuery(
      `SELECT action_id, lifecycle, current_attempt_id
         FROM core.actions
        WHERE action_id = ANY($1::uuid[])
        ORDER BY action_id`,
      [[prepared.actionId, awaiting.actionId, dispatching.actionId, unknown.actionId]],
    );
    const byId = Object.fromEntries(actions.rows.map((row) => [String(row['action_id']), row]));
    expect(byId[prepared.actionId]?.['lifecycle']).toBe('cancelled');
    expect(byId[awaiting.actionId]?.['lifecycle']).toBe('cancelled');
    expect(byId[dispatching.actionId]).toMatchObject({
      lifecycle: 'reconciliation_required',
      current_attempt_id: null,
    });
    expect(byId[unknown.actionId]).toMatchObject({
      lifecycle: 'reconciliation_required',
      current_attempt_id: null,
    });
    const dispatchAttempt = await stack.ownerQuery(
      `SELECT lifecycle FROM core.action_attempts WHERE attempt_id = $1::uuid`,
      [dispatching.attemptId],
    );
    expect(dispatchAttempt.rows[0]?.['lifecycle']).toBe('superseded');
    const reconcileOutbox = await stack.ownerQuery(
      `SELECT count(*)::int AS n
         FROM core.outbox_messages
        WHERE destination = 'action.reconcile'
          AND payload ->> 'actionId' = ANY($1::text[])`,
      [[dispatching.actionId, unknown.actionId]],
    );
    expect(reconcileOutbox.rows[0]?.['n']).toBe(2);

    const stale = await completeAttemptWithResult(stack, flow, 'ws3-cancel-full-stale-complete');
    expect([401, 404, 409]).toContain(stale.status);

    const events = await stack.ownerQuery(
      `SELECT payload
         FROM core.events
        WHERE tenant_id = $1::uuid
          AND type_key = 'case.cancellation.propagated'
          AND payload ->> 'caseId' = $2
        ORDER BY accepted_at`,
      [stack.ids.tenantA, flow.caseId],
    );
    expect(events.rows).toHaveLength(1);
    expect(events.rows[0]?.['payload']?.['dispositions']).toMatchObject({
      waitsCancelled: 1,
      timersCancelled: 1,
      tasksCancelled: 1,
      executionsInterrupted: 1,
      workCancelled: 1,
      attemptsSuperseded: 1,
      dispatchesObsoleted: 1,
      runsCancelled: 1,
      actionsCancelled: 2,
      actionsReconciliationRequired: 2,
    });
  });

  it('serializes cancellation against worker settlement without mixed state', async () => {
    const flow = await createClaimedCase('ws3-cancel-race');
    const expectedVersion = await currentCaseVersion(flow.caseId);
    const [cancelled, completed] = await Promise.all([
      stack.post(
        `/v1/cases/${flow.caseId}/cancel`,
        { expectedVersion },
        stack.ada('ws3-cancel-race-command'),
      ),
      completeAttemptWithResult(stack, flow, 'ws3-cancel-race-complete'),
    ]);
    if (cancelled.status === 409) {
      // Settlement can advance the case version before cancellation takes the
      // case lock. Reconcile that valid ordering with a fresh expected version.
      expect(cancelled.body['code']).toBe('version_conflict');
      const retried = await stack.post(
        `/v1/cases/${flow.caseId}/cancel`,
        { expectedVersion: await currentCaseVersion(flow.caseId) },
        stack.ada('ws3-cancel-race-command-retry'),
      );
      expect(retried.status, JSON.stringify(retried.body)).toBe(200);
    } else {
      expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    }
    expect([200, 401, 404, 409]).toContain(completed.status);
    const row = await stack.ownerQuery(
      `SELECT c.lifecycle AS case_lifecycle,
              t.lifecycle AS task_lifecycle,
              w.lifecycle AS work_lifecycle,
              w.settlement_kind,
              a.lifecycle AS attempt_lifecycle
         FROM core.cases c
         JOIN core.tasks t ON t.tenant_id = c.tenant_id AND t.case_id = c.case_id
         JOIN core.work_items w ON w.tenant_id = t.tenant_id AND w.task_id = t.task_id
         JOIN core.work_attempts a
           ON a.tenant_id = w.tenant_id AND a.attempt_id = w.current_attempt_id
        WHERE c.case_id = $1::uuid`,
      [flow.caseId],
    );
    expect(row.rows[0]?.['case_lifecycle']).toBe('cancelled');
    if (completed.status === 200) {
      expect(row.rows[0]).toMatchObject({
        task_lifecycle: 'completed',
        work_lifecycle: 'settled',
        settlement_kind: 'succeeded',
        attempt_lifecycle: 'succeeded',
      });
    } else {
      expect(row.rows[0]).toMatchObject({
        task_lifecycle: 'cancelled',
        work_lifecycle: 'settled',
        settlement_kind: 'cancelled',
        attempt_lifecycle: 'superseded',
      });
    }
    const eventCount = await stack.ownerQuery(
      `SELECT count(*)::int AS n
         FROM core.events
        WHERE type_key = 'case.cancellation.propagated'
          AND payload ->> 'caseId' = $1`,
      [flow.caseId],
    );
    expect(eventCount.rows[0]?.['n']).toBe(1);
  });
});
