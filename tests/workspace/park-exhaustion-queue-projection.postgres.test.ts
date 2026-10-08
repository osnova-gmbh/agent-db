import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptRunQuery,
  claimDispatch,
  startWorkLineageStack,
  type WorkLineageStack,
} from './work-lineage-settlement-kind.helpers.ts';
import { tenantHeaders } from './publication-stack.helpers.ts';

const CHECKPOINT_V2 = {
  format: 'agentdb.checkpoint.v2',
  cursor: { kind: 'deterministic', value: 'park-before-wait' },
  completedActions: [],
  pendingWaits: [],
  pendingActions: [],
  resumeFormat: 'agentdb.checkpoint.v2',
};

type ClaimedWork = {
  caseId: string;
  taskId: string;
  workItemId: string;
  dispatchId: string;
  attemptId: string;
  generation: number;
  token: string;
};

describe('park settlement, work exhaustion, and queue projection', () => {
  let stack: WorkLineageStack;

  beforeAll(async () => {
    stack = await startWorkLineageStack({
      project: 'agentdb-park-exhaustion-queue',
      port: 55505,
      adminPort: 18145,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  async function createClaimedWork(key: string): Promise<ClaimedWork> {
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
    const query = await acceptRunQuery(stack, key, { caseId, taskId });
    expect(query.status).toBe(202);
    const claim = await claimDispatch(stack, String(query.body['dispatchId']), `${key}-claim`);
    expect(claim.status).toBe(201);
    return {
      caseId,
      taskId,
      workItemId: String(query.body['workItemId']),
      dispatchId: String(query.body['dispatchId']),
      attemptId: String(claim.body['attemptId']),
      generation: Number(claim.body['generation']),
      token: String(claim.body['token']),
    };
  }

  async function readWork(workItemId: string) {
    const row = await stack.ownerQuery(
      `SELECT w.work_item_id, w.lifecycle, w.generation, w.current_attempt_id,
              d.dispatch_id, d.lifecycle AS dispatch_lifecycle
         FROM core.work_items w
         JOIN core.queue_dispatches d ON d.work_item_id = w.work_item_id
          AND d.dispatch_id = (
            SELECT dispatch_id FROM core.queue_dispatches
             WHERE work_item_id = w.work_item_id
             ORDER BY created_at DESC LIMIT 1
          )
        WHERE w.root_work_item_id = $1::uuid
          AND NOT EXISTS (
            SELECT 1 FROM core.work_items successor
             WHERE successor.tenant_id = w.tenant_id
               AND successor.supersedes_work_item_id = w.work_item_id
          )`,
      [workItemId],
    );
    return row.rows[0] ?? {};
  }

  async function expireCurrentAttempt(work: ClaimedWork) {
    await stack.expireFixtureAttempt(work.attemptId);
    const job = await stack.ownerQuery(
      `SELECT j.state,j.retry_count,j.retry_limit FROM pgboss.job j
         JOIN core.work_attempts a ON a.pgboss_job_id=j.id
        WHERE a.attempt_id=$1::uuid`,
      [work.attemptId],
    );
    return job.rows[0] as { state: string; retry_count: number; retry_limit: number };
  }

  it('rejects park without a current v2 checkpoint and releases every lease after a valid park', async () => {
    const work = await createClaimedWork('park-checkpoint');
    const barePark = await stack.post(
      `/v1/worker/attempts/${work.attemptId}/park`,
      { generation: work.generation },
      stack.workerAttempt(work.token, 'park-bare'),
    );
    expect(barePark.status).toBe(400);
    expect(barePark.body['code']).toBe('validation_failed');
    expect(await readWork(work.workItemId)).toMatchObject({
      lifecycle: 'claimed',
      current_attempt_id: work.attemptId,
    });

    const exec = await stack.post(
      `/v1/worker/attempts/${work.attemptId}/executions`,
      { generation: work.generation },
      stack.workerAttempt(work.token, 'park-exec'),
    );
    expect(exec.status).toBe(201);
    const checkpoint = await stack.post(
      `/v1/worker/executions/${String(exec.body['executionId'])}/checkpoints`,
      { generation: work.generation, payload: CHECKPOINT_V2 },
      stack.workerAttempt(work.token, 'park-checkpoint-write'),
    );
    expect(checkpoint.status).toBe(201);
    expect(checkpoint.body['format']).toBe('agentdb.checkpoint.v2');

    await stack.post(
      `/v1/cases/${work.caseId}/waits`,
      {
        kind: 'time',
        dueAt: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString(),
        mandatory: true,
        taskId: work.taskId,
      },
      stack.ada('park-wait'),
    );
    const parked = await stack.post(
      `/v1/worker/attempts/${work.attemptId}/park`,
      { generation: work.generation, checkpointId: checkpoint.body['checkpointId'] },
      stack.workerAttempt(work.token, 'park-valid'),
    );
    expect(parked.status).toBe(200);
    const leases = await stack.ownerQuery(
      `SELECT
         (SELECT count(*)::int FROM core.work_attempts
           WHERE work_item_id = $1::uuid AND lifecycle = 'active') AS active_attempts,
         (SELECT current_attempt_id IS NULL FROM core.work_items
           WHERE work_item_id = $1::uuid) AS lease_cleared,
         (SELECT payload ->> 'format' FROM core.checkpoints
           WHERE attempt_id = $2::uuid ORDER BY created_at DESC LIMIT 1) AS checkpoint_format,
         (SELECT lifecycle FROM core.queue_dispatches WHERE dispatch_id = $3::uuid) AS dispatch_lifecycle`,
      [work.workItemId, work.attemptId, work.dispatchId],
    );
    expect(leases.rows[0]).toMatchObject({
      active_attempts: 0,
      lease_cleared: true,
      checkpoint_format: 'agentdb.checkpoint.v2',
      dispatch_lifecycle: 'obsolete',
    });

    const stale = await stack.post(
      `/v1/worker/attempts/${work.attemptId}/park`,
      { generation: work.generation, checkpointId: checkpoint.body['checkpointId'] },
      stack.workerAttempt(work.token, 'park-stale'),
    );
    expect([409, 401]).toContain(stale.status);
    expect((await readWork(work.workItemId))['lifecycle']).toBe('parked');
  }, 120_000);

  it('deduplicates identical signals and supersedes changed normalization', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Signal normalization' },
      stack.ada('signal-case'),
    );
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Inspect normalization' },
      stack.ada('signal-task'),
    );
    const taskId = String(task.body['taskId']);
    const sourceIdentity = `test:signal:${caseId}`;
    const ingest = async (
      signalId: string,
      outputHash: string,
    ): Promise<Record<string, unknown>> => {
      const result = await stack.ownerQuery(
        `WITH context AS MATERIALIZED (SELECT core.adopt_system_context())
         SELECT core.record_normalized_signal(
           $1::uuid, $2::uuid, $3, 'work.exhausted', 1, 'high',
           'requires_operator',
           jsonb_build_array(jsonb_build_object('objectId', $5::uuid, 'roleName', 'affected')),
           jsonb_build_object('caseId', $4::uuid, 'taskId', $5::uuid),
           '{}'::jsonb, 'WORK_RETRY_BUDGET_EXHAUSTED', '{}'::jsonb,
           jsonb_build_object('outputHash', $6::text),
           'internal', '{"registryVersion":1,"profileVersion":1}'::jsonb,
           core.now()
         ) AS signal
         FROM context`,
        [stack.ids.tenantA, signalId, sourceIdentity, caseId, taskId, outputHash],
      );
      return (result.rows[0]?.['signal'] as Record<string, unknown>) ?? {};
    };

    const firstId = randomUUID();
    const duplicate = await ingest(firstId, '1'.repeat(64));
    const replay = await ingest(randomUUID(), '1'.repeat(64));
    expect(duplicate['deduplicated']).toBe(false);
    expect(replay).toMatchObject({ signalId: firstId, deduplicated: true });

    const replacementId = randomUUID();
    const replacement = await ingest(replacementId, '2'.repeat(64));
    expect(replacement).toMatchObject({
      signalId: replacementId,
      supersededSignalId: firstId,
      deduplicated: false,
    });
    const persisted = await stack.ownerQuery(
      `SELECT signal_id, status, superseded_by_signal_id
         FROM core.signals
        WHERE tenant_id = $1::uuid AND source_identity = $2
        ORDER BY recorded_at`,
      [stack.ids.tenantA, sourceIdentity],
    );
    expect(persisted.rows).toEqual([
      expect.objectContaining({
        signal_id: firstId,
        status: 'superseded',
        superseded_by_signal_id: replacementId,
      }),
      expect.objectContaining({
        signal_id: replacementId,
        status: 'active',
      }),
    ]);
    const attributed = await stack.ownerQuery(
      `SELECT count(DISTINCT event.event_id)::int AS events,
              count(link.object_id)::int AS links
         FROM core.events event
         JOIN core.event_objects link
           ON link.tenant_id = event.tenant_id
          AND link.event_id = event.event_id
        WHERE event.tenant_id = $1::uuid
          AND event.type_key = 'signal.ingested'
          AND event.payload ->> 'sourceIdentity' = $2`,
      [stack.ids.tenantA, sourceIdentity],
    );
    expect(attributed.rows[0]).toMatchObject({ events: 2, links: 4 });
  }, 120_000);

  it('marks work dead after three queue-owned attempts and requires authorized redrive', async () => {
    const work = await createClaimedWork('exhaust-dead');
    const budget = await stack.ownerQuery(
      `SELECT j.retry_count,j.retry_limit FROM pgboss.job j
         JOIN core.work_attempts a ON a.pgboss_job_id=j.id
        WHERE a.attempt_id=$1::uuid`,
      [work.attemptId],
    );
    expect(budget.rows[0]).toMatchObject({ retry_count: 0, retry_limit: 2 });
    let current = work;
    for (let index = 0; index < 3; index += 1) {
      const expired = await expireCurrentAttempt(current);
      expect(expired.state).toBe(index < 2 ? 'retry' : 'failed');
      // pg-boss increments retry_count when the retry is fetched, not when
      // supervision first moves the expired delivery into retry state.
      expect(expired.retry_count).toBe(index < 2 ? index : expired.retry_limit);
      if (index < 2) {
        const next = await claimDispatch(stack, current.dispatchId, `exhaust-reclaim-${index}`);
        expect(next.status).toBe(201);
        const previous = await stack.ownerQuery(
          'SELECT lifecycle FROM core.work_attempts WHERE attempt_id=$1::uuid',
          [current.attemptId],
        );
        expect(previous.rows[0]?.['lifecycle']).toBe('expired');
        current = {
          ...current,
          attemptId: String(next.body['attemptId']),
          generation: Number(next.body['generation']),
          token: String(next.body['token']),
        };
      }
    }

    await stack.projectFailedFixtureJobs();

    const dead = await readWork(work.workItemId);
    expect(dead['lifecycle']).toBe('dead');
    expect(dead['dispatch_lifecycle']).toBe('settled');
    const attention = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.attention_items
        WHERE case_id = $1::uuid AND lifecycle = 'open'`,
      [work.caseId],
    );
    expect(Number(attention.rows[0]?.['n'] ?? 0)).toBeGreaterThan(0);
    const signal = await stack.ownerQuery(
      `SELECT recoverability, normalized_code
         FROM core.signals
        WHERE tenant_id = $1::uuid
          AND source_identity = $2
          AND status = 'active'`,
      [stack.ids.tenantA, `work:exhausted:${work.workItemId}:policy:1`],
    );
    expect(signal.rows[0]).toMatchObject({
      recoverability: 'requires_operator',
      normalized_code: 'WORK_RETRY_BUDGET_EXHAUSTED',
    });
    const sameTenantForeign = tenantHeaders(
      'https://idp.example',
      'cam',
      stack.ids.tenantA,
      'exhaust-redrive-same-tenant-foreign',
    );
    const hiddenDeadLetters = await stack.get('/v1/queue/dead-letter', sameTenantForeign);
    expect(hiddenDeadLetters.status).toBe(200);
    expect(
      ((hiddenDeadLetters.body['items'] as Array<Record<string, unknown>>) ?? []).some(
        (item) => item['workItemId'] === work.workItemId,
      ),
    ).toBe(false);
    await stack.ownerQuery(
      `INSERT INTO core.case_participants (
         tenant_id, participant_id, case_id, principal_id, role
       ) VALUES ($1::uuid, gen_random_uuid(), $2::uuid, $3::uuid, 'member')`,
      [stack.ids.tenantA, work.caseId, stack.ids.cam],
    );
    const participantWithoutRunGrant = await stack.get('/v1/queue/dead-letter', sameTenantForeign);
    expect(
      ((participantWithoutRunGrant.body['items'] as Array<Record<string, unknown>>) ?? []).some(
        (item) => item['workItemId'] === work.workItemId,
      ),
    ).toBe(false);
    const unauthorizedRedrive = await stack.post(
      `/v1/queue/dead-letter/${work.workItemId}/redrive`,
      {},
      sameTenantForeign,
    );
    expect([401, 403, 404]).toContain(unauthorizedRedrive.status);

    const foreign = await stack.post(
      `/v1/queue/dead-letter/${work.workItemId}/redrive`,
      {},
      stack.bev('exhaust-redrive-foreign'),
    );
    expect([401, 403, 404]).toContain(foreign.status);
    expect((await readWork(work.workItemId))['lifecycle']).toBe('dead');

    const concurrentRedrives = await Promise.all(
      ['a', 'b'].map((suffix) =>
        stack.post(
          `/v1/queue/dead-letter/${work.workItemId}/redrive`,
          {},
          stack.ada(`exhaust-redrive-${suffix}`),
        ),
      ),
    );
    const redrive = concurrentRedrives.find((response) => response.status === 200)!;
    expect(redrive.status).toBe(200);
    expect(concurrentRedrives.filter((response) => response.status === 200)).toHaveLength(1);
    expect([400, 404]).toContain(
      concurrentRedrives.find((response) => response.status !== 200)?.status,
    );
    const successors = await stack.ownerQuery(
      `SELECT count(*)::int AS n
         FROM core.work_items
        WHERE tenant_id = $1::uuid AND supersedes_work_item_id = $2::uuid`,
      [stack.ids.tenantA, work.workItemId],
    );
    expect(successors.rows[0]?.['n']).toBe(1);
    const after = await readWork(work.workItemId);
    expect(after['lifecycle']).not.toBe('dead');
    expect(Number(after['generation'])).toBeGreaterThan(Number(dead['generation']));
  }, 120_000);

  it('projects queue, dead work, and redrive without transport internals', async () => {
    const claimed = await createClaimedWork('queue-claimed');
    const listed = await stack.get('/v1/queue/items', stack.ada('queue-list'));
    expect(listed.status).toBe(200);
    expect(Array.isArray(listed.body['items'])).toBe(true);
    const items = listed.body['items'] as Array<Record<string, unknown>>;
    expect(items.some((item) => item['workItemId'] === claimed.workItemId)).toBe(true);
    expect(items.some((item) => item['lifecycle'] === 'claimed')).toBe(true);
    for (const item of items) {
      expect(item['workItemId']).toEqual(expect.any(String));
      expect(item['generation']).toEqual(expect.any(Number));
      expect(JSON.stringify(item)).not.toMatch(/pgboss|pg-boss|jobName/i);
    }

    const deadLetters = await stack.get('/v1/queue/dead-letter', stack.ada('queue-dead'));
    expect(deadLetters.status).toBe(200);
    expect(Array.isArray(deadLetters.body['items'])).toBe(true);
    expect(JSON.stringify(deadLetters.body)).not.toMatch(/pgboss|pg-boss|jobName/i);

    const foreignList = await stack.get('/v1/queue/items', stack.bev('queue-list-foreign'));
    expect(foreignList.status).toBe(200);
    const foreignItems = (foreignList.body['items'] as Array<Record<string, unknown>>) ?? [];
    expect(foreignItems.some((item) => item['workItemId'] === claimed.workItemId)).toBe(false);
    const sameTenantForeign = await stack.get(
      '/v1/queue/items',
      tenantHeaders(
        'https://idp.example',
        'cam',
        stack.ids.tenantA,
        'queue-list-same-tenant-foreign',
      ),
    );
    expect(sameTenantForeign.status).toBe(200);
    expect(
      ((sameTenantForeign.body['items'] as Array<Record<string, unknown>>) ?? []).some(
        (item) => item['workItemId'] === claimed.workItemId,
      ),
    ).toBe(false);
    const invalidCursor = await stack.get(
      `/v1/queue/items?after=${encodeURIComponent("'; DROP TABLE core.work_items; --")}`,
      stack.ada('queue-list-invalid-cursor'),
    );
    expect(invalidCursor.status).toBe(400);
    expect((await readWork(claimed.workItemId))['lifecycle']).toBe('claimed');
  }, 120_000);
});
