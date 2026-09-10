import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptQueryWithFinalizedInput,
  claimAndParse,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';

describe('claim materialization shapes (WS3-T02 postgres)', () => {
  let stack: ClaimMaterializationStack;

  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-ws3-claim-materialization',
      port: 55491,
      adminPort: 18131,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('materializes run-only claims with finalized input fetch and route', async () => {
    const { query } = await acceptQueryWithFinalizedInput(stack, 'ws3-cm-run', 'run-only-input');
    expect(query.status).toBe(202);
    const { resource } = await claimAndParse(
      stack,
      String(query.body['dispatchId']),
      'ws3-cm-run-claim',
    );
    expect(resource.parentShape).toBe('run');
    expect(resource.parents).toMatchObject({ parentShape: 'run', runId: query.body['runId'] });
    expect(resource.runId).toBe(query.body['runId']);
    expect(resource.tenantDerived).toBe(true);
    expect(resource.input.delivery).toHaveProperty('fetch');
    if ('fetch' in resource.input.delivery) {
      expect(resource.input.delivery.fetch.operationId).toBe('getClaimArtifactContent');
      expect(resource.input.delivery.fetch.authorization).toBe('attempt');
    }
    expect(resource.context.manifest.itemCount).toBeGreaterThan(0);
    expect(resource.release.claimPayloadVersion).toBe(1);
  });

  it('materializes run-plus-task claims', async () => {
    const opened = await stack.post('/v1/cases', { title: 'Claim case' }, stack.ada('ws3-cm-case'));
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Claim task' },
      stack.ada('ws3-cm-task'),
    );
    const taskId = String(task.body['taskId']);
    const { query } = await acceptQueryWithFinalizedInput(stack, 'ws3-cm-rpt', 'run-task-input', {
      caseId,
      taskId,
    });
    expect(query.status).toBe(202);
    expect(query.body['parentShape']).toBe('run_plus_task');
    const { resource } = await claimAndParse(
      stack,
      String(query.body['dispatchId']),
      'ws3-cm-rpt-claim',
    );
    expect(resource.parentShape).toBe('run_plus_task');
    expect(resource.parents).toMatchObject({
      parentShape: 'run_plus_task',
      runId: query.body['runId'],
      caseId,
      taskId,
    });
    expect(resource.context.manifest.items.length).toBeGreaterThanOrEqual(0);
  });

  it('materializes case-less triage claims with intakeId', async () => {
    const { query, input } = await acceptQueryWithFinalizedInput(
      stack,
      'ws3-cm-triage-in',
      'triage-intake-body',
    );
    expect(query.status).toBe(202);
    const intakeId = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.case_intakes (
         tenant_id, intake_id, source, external_event_id, artifact_id, artifact_sha256,
         artifact_byte_length, artifact_media_type, artifact_classification, source_type, lifecycle, version,
         triage_run_id, triage_work_item_id, triage_dispatch_id
       ) VALUES (
         $1::uuid, $2::uuid, 'api', $3, $4::uuid, decode($5, 'hex'), $6, $7, $8,
         'api.upload', 'accepted', 1, $9::uuid, $10::uuid, $11::uuid
       );`,
      [
        stack.ids.tenantA,
        intakeId,
        `triage-${randomUUID()}`,
        input.artifactId,
        input.sha256,
        input.byteLength,
        input.mediaType,
        input.classification,
        query.body['runId'],
        query.body['workItemId'],
        query.body['dispatchId'],
      ],
    );
    const { resource } = await claimAndParse(
      stack,
      String(query.body['dispatchId']),
      'ws3-cm-triage-claim',
    );
    expect(resource.parentShape).toBe('run');
    expect(resource.parents).toMatchObject({
      parentShape: 'run',
      runId: query.body['runId'],
      intakeId,
    });
  });

  it('materializes task-only claims via predecessor input lineage', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Task-only case' },
      stack.ada('ws3-cm-tcase'),
    );
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Task-only task' },
      stack.ada('ws3-cm-ttask'),
    );
    const taskId = String(task.body['taskId']);
    const { query, input } = await acceptQueryWithFinalizedInput(
      stack,
      'ws3-cm-taskonly',
      'task-only-input',
      { caseId, taskId },
    );
    const predecessor = String(query.body['workItemId']);
    const poolRow = await stack.ownerQuery(
      `SELECT pool_id FROM core.agent_deployments WHERE tenant_id = $1::uuid AND status = 'active' LIMIT 1`,
      [stack.ids.tenantA],
    );
    const poolId = String(poolRow.rows[0]?.['pool_id']);
    const successorWork = randomUUID();
    const successorDispatch = randomUUID();
    await stack.ownerQuery(
      `SELECT core.create_work_with_dispatch(
         $1::uuid, $2::uuid, $3::uuid, 'task', NULL, $4::uuid, $5::uuid, $6::uuid, 2,
         $7::uuid, $8::uuid, NULL, NULL, NULL, '{}'::jsonb, NULL
       );`,
      [
        stack.ids.tenantA,
        successorWork,
        successorDispatch,
        caseId,
        taskId,
        poolId,
        query.body['rootWorkItemId'],
        predecessor,
      ],
    );
    await stack.publishPending();
    const { resource } = await claimAndParse(stack, successorDispatch, 'ws3-cm-taskonly-claim');
    expect(resource.parentShape).toBe('task');
    expect(resource.parents).toMatchObject({ parentShape: 'task', caseId, taskId });
    expect(resource.runId).toBeUndefined();
    expect(resource.input.sha256).toBe(input.sha256);
  });
});
