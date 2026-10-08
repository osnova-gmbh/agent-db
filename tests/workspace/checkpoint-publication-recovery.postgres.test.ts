import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';
import {
  acceptRunQuery,
  claimDispatch,
  ownerCallCreateWork,
  startWorkLineageStack,
  type WorkLineageStack,
} from './work-lineage-settlement-kind.helpers.ts';

type Json = Record<string, unknown>;
const prefix = 'checkpoint-recovery-' + randomUUID().replaceAll('-', '').slice(0, 8);
const payload = (value: string): Json => ({
  format: 'agentdb.checkpoint.v2',
  resumeFormat: 'agentdb.checkpoint.v2',
  cursor: { kind: 'runtime', value },
  completedActions: [],
  pendingWaits: [],
  pendingActions: [],
});

describe('checkpoint publication survives loss before park', () => {
  let stack: WorkLineageStack;
  const previousNetwork = process.env['AGENTDB_TEST_COMPOSE_OVERRIDE_FILE'];

  beforeAll(async () => {
    process.env['AGENTDB_TEST_COMPOSE_OVERRIDE_FILE'] = fileURLToPath(
      new URL('./checkpoint-publication-recovery.network.yaml', import.meta.url),
    );
    stack = await startWorkLineageStack({
      project: prefix,
      port: await freeResourcePort(),
      adminPort: await freeResourcePort(),
    });
  }, 600_000);

  afterAll(async () => {
    try {
      await stack?.stop();
    } finally {
      if (previousNetwork === undefined) delete process.env['AGENTDB_TEST_COMPOSE_OVERRIDE_FILE'];
      else process.env['AGENTDB_TEST_COMPOSE_OVERRIDE_FILE'] = previousNetwork;
    }
  }, 120_000);

  async function admission(shape: 'run' | 'run_plus_task' | 'task') {
    let caseId: string | undefined;
    let taskId: string | undefined;
    if (shape !== 'run') {
      const opened = await stack.post('/v1/cases', { title: prefix }, stack.ada(randomUUID()));
      expect(opened.status).toBe(201);
      caseId = String(opened.body['caseId']);
      const task = await stack.post(
        `/v1/cases/${caseId}/tasks`,
        { title: prefix },
        stack.ada(randomUUID()),
      );
      expect(task.status).toBe(201);
      taskId = String(task.body['taskId']);
    }
    const admitted = await acceptRunQuery(stack, randomUUID(), caseId ? { caseId, taskId } : {});
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    let workId = String(admitted.body['workItemId']);
    let dispatchId = String(admitted.body['dispatchId']);
    if (shape === 'task') {
      if (!caseId || !taskId) throw new Error('Task fixture requires its actual parents');
      const run = await stack.ownerQuery('SELECT pool_id FROM core.runs WHERE run_id=$1', [
        admitted.body['runId'],
      ]);
      workId = randomUUID();
      dispatchId = randomUUID();
      await ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA!, {
        workItemId: workId,
        dispatchId,
        parentShape: 'task',
        caseId,
        taskId,
        poolId: String(run.rows[0]?.['pool_id']),
        generation: 2,
        rootWorkItemId: String(admitted.body['rootWorkItemId']),
        supersedesWorkItemId: String(admitted.body['workItemId']),
      });
    }
    const claim = await claimDispatch(stack, dispatchId, randomUUID());
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    const execution = await stack.post(
      `/v1/worker/attempts/${String(claim.body['attemptId'])}/executions`,
      { generation: claim.body['generation'] },
      stack.workerAttempt(String(claim.body['token']), randomUUID()),
    );
    expect(execution.status, JSON.stringify(execution.body)).toBe(201);
    return { workId, dispatchId, claim: claim.body, execution: execution.body };
  }

  async function publish(claim: Json, execution: Json, body: Json) {
    return stack.post(
      `/v1/worker/executions/${String(execution['executionId'])}/checkpoints`,
      { generation: claim['generation'], payload: body },
      stack.workerAttempt(String(claim['token']), randomUUID()),
    );
  }

  async function state(workId: string) {
    const result = await stack.ownerQuery(
      `SELECT resume_checkpoint_id, prior_execution_id,
        (SELECT count(*)::int FROM core.checkpoints c JOIN core.executions e
          USING(tenant_id, execution_id) WHERE e.work_item_id=w.work_item_id) AS checkpoints
       FROM core.work_items w WHERE work_item_id=$1`,
      [workId],
    );
    return result.rows[0] as Json;
  }

  it.each(['run', 'run_plus_task', 'task'] as const)(
    'delivers the latest committed %s checkpoint after lease loss without park',
    async (shape) => {
      const { workId, dispatchId, claim, execution } = await admission(shape);
      const first = await publish(claim, execution, payload('first'));
      expect(first.status, JSON.stringify(first.body)).toBe(201);
      const expected = payload('last-confirmed-before-process-loss');
      const latest = await publish(claim, execution, expected);
      expect(latest.status, JSON.stringify(latest.body)).toBe(201);
      expect(await state(workId)).toMatchObject({
        resume_checkpoint_id: latest.body['checkpointId'],
        prior_execution_id: execution['executionId'],
        checkpoints: 2,
      });
      await stack.expireFixtureAttempt(String(claim['attemptId']));
      await stack.projectFailedFixtureJobs();
      await stack.reconcileQueue();
      const replacement = await claimDispatch(stack, dispatchId, randomUUID());
      expect(replacement.status, JSON.stringify(replacement.body)).toBe(201);
      expect(replacement.body['attemptId']).not.toBe(claim['attemptId']);
      expect(replacement.body['parentShape']).toBe(shape);
      if (shape === 'task') expect(replacement.body['runId']).toBeUndefined();
      const resume = replacement.body['resume'] as Json;
      expect(resume).toMatchObject({
        checkpointId: latest.body['checkpointId'],
        priorExecutionId: execution['executionId'],
      });
      expect(JSON.parse(String((resume['delivery'] as Json)['inlineUtf8']))).toEqual(expected);
      const before = await state(workId);
      const stale = await publish(claim, execution, payload('stale-worker'));
      expect(stale.status).toBe(409);
      expect(await state(workId)).toEqual(before);
    },
    120_000,
  );

  it('rejects oversized bytes before either append or recovery binding, and keeps park latest-fenced', async () => {
    const { workId, claim, execution } = await admission('run');
    const first = await publish(claim, execution, payload('first'));
    expect(first.status).toBe(201);
    const before = await state(workId);
    const oversized = await publish(claim, execution, {
      ...payload('oversize'),
      padding: 'é'.repeat(32768),
    });
    expect(oversized.status).toBe(400);
    expect(oversized.body['code']).toBe('validation_failed');
    expect(await state(workId)).toEqual(before);
    const latest = await publish(claim, execution, payload('latest'));
    expect(latest.status).toBe(201);
    const park = (checkpointId: unknown) =>
      stack.post(
        `/v1/worker/attempts/${String(claim['attemptId'])}/park`,
        { generation: claim['generation'], checkpointId },
        stack.workerAttempt(String(claim['token']), randomUUID()),
      );
    expect((await park(first.body['checkpointId'])).status).toBe(409);
    const parked = await park(latest.body['checkpointId']);
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    expect(parked.body['checkpointId']).toBe(latest.body['checkpointId']);
  });

  it('publishes and materializes exactly 65536 PostgreSQL JSONB bytes on replacement', async () => {
    const { dispatchId, claim, execution } = await admission('run');
    const value = { ...payload('exact-byte-limit'), padding: '' };
    const measured = await stack.ownerQuery(
      "SELECT octet_length(convert_to($1::jsonb::text, 'UTF8')) AS bytes",
      [JSON.stringify(value)],
    );
    value.padding = 'x'.repeat(65536 - Number(measured.rows[0]?.['bytes']));
    const checkpoint = await publish(claim, execution, value);
    expect(checkpoint.status, JSON.stringify(checkpoint.body)).toBe(201);
    await stack.expireFixtureAttempt(String(claim['attemptId']));
    await stack.projectFailedFixtureJobs();
    await stack.reconcileQueue();
    const replacement = await claimDispatch(stack, dispatchId, randomUUID());
    expect(replacement.status, JSON.stringify(replacement.body)).toBe(201);
    const resume = replacement.body['resume'] as Json;
    expect(resume['byteLength']).toBe(65536);
    expect(resume['checkpointId']).toBe(checkpoint.body['checkpointId']);
    const text = String((resume['delivery'] as Json)['inlineUtf8']);
    expect(Buffer.byteLength(text, 'utf8')).toBe(65536);
    expect(JSON.parse(text)).toEqual(value);
  }, 120_000);

  it('rejects superseded and finished executions without changing recovery authority', async () => {
    const { workId, claim, execution } = await admission('run');
    const newer = await stack.post(
      `/v1/worker/attempts/${String(claim['attemptId'])}/executions`,
      { generation: claim['generation'] },
      stack.workerAttempt(String(claim['token']), randomUUID()),
    );
    expect(newer.status).toBe(201);
    const before = await state(workId);
    expect((await publish(claim, execution, payload('old-execution'))).status).toBe(409);
    expect(await state(workId)).toEqual(before);
    const finished = await stack.post(
      `/v1/worker/executions/${String(newer.body['executionId'])}/finish`,
      { generation: claim['generation'], lifecycle: 'failed' },
      stack.workerAttempt(String(claim['token']), randomUUID()),
    );
    expect(finished.status, JSON.stringify(finished.body)).toBe(200);
    expect((await publish(claim, newer.body, payload('finished-execution'))).status).toBe(409);
    expect(await state(workId)).toEqual(before);
  });

  it('fails promptly behind an inverse-order work lock without append or pin mutation', async () => {
    const { workId, claim, execution } = await admission('run');
    const before = await state(workId);
    const holder = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SET LOCAL ROLE agentdb_owner');
      await holder.query('SELECT 1 FROM core.work_items WHERE work_item_id=$1 FOR UPDATE', [
        workId,
      ]);
      const blocked = await publish(claim, execution, payload('concurrent-work-mutation'));
      expect(blocked.status, JSON.stringify(blocked.body)).toBe(409);
      expect(blocked.body['code']).toBe('version_conflict');
    } finally {
      await holder.query('ROLLBACK');
      await holder.end();
    }
    expect(await state(workId)).toEqual(before);
    expect((await publish(claim, execution, payload('after-work-lock'))).status).toBe(201);
  }, 10_000);
});
