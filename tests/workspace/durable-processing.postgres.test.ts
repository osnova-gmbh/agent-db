import './existing-postgres.setup.ts';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { getContractSchema, validateGovernanceValue } from '../../packages/contracts/src/index.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { beginRequest } from '../../packages/database/src/commands/begin-request.ts';
import {
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';
import {
  assertProcessingAudit,
  assertProcessingReadDenied,
  processingFixture,
} from './durable-processing.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import {
  enableProcessingModelPolicy,
  processingModelFixture,
} from './durable-processing-model.helpers.ts';

describe('durable generic content processing', () => {
  let stack: ClaimMaterializationStack;
  let fixture: ReturnType<typeof processingFixture>;
  let modelPolicy: string;
  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-durable-processing',
      port: process.env['AGENTDB_TEST_EXISTING_POSTGRES'] === '1' ? 55524 : 55535,
      adminPort: 18179,
    });
    fixture = processingFixture(stack);
    modelPolicy = await enableProcessingModelPolicy(stack);
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('atomically shares one work across immutable duplicate receipts and isolates namespaces', async () => {
    const body = await fixture.admission('dedup-' + randomUUID());
    const results = await Promise.all(
      [1, 2].map((n) =>
        stack.post(
          '/v1/processing-items/admit',
          {
            ...body,
            intake: { ...body.intake, externalEventId: body.intake.externalEventId + n },
          },
          stack.ada('dedup-' + n),
        ),
      ),
    );
    for (const result of results) expect(result.status, JSON.stringify(result.body)).toBe(202);
    expect(results[0]!.body['processingId']).toBe(results[1]!.body['processingId']);
    const rows = await stack.ownerQuery(
      'SELECT count(*)::int AS n FROM core.processing_receipts WHERE processing_id=$1::uuid',
      [results[0]!.body['processingId']],
    );
    expect(rows.rows[0]['n']).toBe(2);
    expect(
      (
        await stack.post(
          '/v1/processing-items/admit',
          { ...body, configurationSha256: 'b'.repeat(64) },
          stack.ada('changed-config'),
        )
      ).status,
    ).toBe(409);
    const other = await stack.post(
      '/v1/processing-items/admit',
      { ...body, namespace: 'another-account' },
      stack.ada('other-namespace'),
    );
    expect(other.status, JSON.stringify(other.body)).toBe(202);
    expect(other.body['processingId']).not.toBe(results[0]!.body['processingId']);
    expect(
      (
        await stack.get(
          '/v1/processing-items/' + results[0]!.body['processingId'],
          stack.bev('cross-tenant'),
        )
      ).status,
    ).toBe(404);
    await assertProcessingReadDenied(stack, results[0]!.body, body);
    const receipt = await stack.post(
      '/v1/case-intakes/lookup',
      { source: 'test', externalEventId: body.intake.externalEventId + '1' },
      stack.ada('receipt'),
    );
    expect(receipt.body['processingId']).toBe(results[0]!.body['processingId']);
    expect(receipt.body['artifactId']).toBe(body.intake.artifactId);
    expect(
      (
        await stack.post(
          `/v1/case-intakes/${receipt.body['intakeId']}/triage`,
          { installationId: stack.ids.installationA },
          stack.ada('managed-triage'),
        )
      ).status,
    ).toBe(409);
    await expect(
      stack.ownerQuery('DELETE FROM core.processing_receipts WHERE intake_id=$1::uuid', [
        receipt.body['intakeId'],
      ]),
    ).rejects.toThrow();
  });

  it('fences ordinary settlement and consumes exactly three attempts with a server-enforced delay', async () => {
    let { item } = await fixture.admit('retries-' + randomUUID());
    for (let n = 1; n <= 3; n++) {
      const active = await fixture.claim(item, 'budget-claim-' + n);
      expect(active.processing?.attempts).toBe(n);
      expect(active).not.toHaveProperty('resume');
      const replay = await fixture.claim(item, 'budget-claim-' + n);
      expect(replay.processing?.attempts).toBe(n);
      const result = await fixture.workerEvidence(replay, 'retry-evidence-' + n);
      if (n === 1) {
        const unrelated = await finalizeArtifactViaApi(stack, 'unrelated-evidence', 'unrelated');
        const forged = await stack.post(
          `/v1/worker/attempts/${active.attemptId}/processing-outcome`,
          {
            generation: active.generation,
            outcome: 'completed',
            reasonCode: 'forged',
            resultArtifactId: unrelated.artifactId,
          },
          stack.workerAttempt(replay.token, 'forged-result'),
        );
        expect(forged.status).toBe(404);
        const cancelled = await stack.post(
          `/v1/runs/${active.runId}/cancel`,
          { expectedVersion: 1 },
          stack.ada('ordinary-cancel'),
        );
        expect(cancelled.status).toBe(409);
      }
      const settled = await stack.post(
        `/v1/worker/attempts/${active.attemptId}/processing-outcome`,
        {
          generation: active.generation,
          outcome: 'retry',
          reasonCode: 'temporary_failure',
          resultArtifactId: result['artifactId'],
        },
        stack.workerAttempt(replay.token, 'retry-outcome-' + n),
      );
      expect(settled.status, JSON.stringify(settled.body)).toBe(200);
      const processingSchema = getContractSchema('ProcessingItemResource');
      if (!processingSchema) throw new Error('ProcessingItemResource schema is not registered');
      validateGovernanceValue(settled.body, processingSchema);
      expect(settled.body).toMatchObject({
        processingId: item['processingId'],
        state: n === 3 ? 'review_required' : 'retry',
        attempts: n,
        resultArtifactId: result['artifactId'],
      });
      const repeated = await stack.post(
        `/v1/worker/attempts/${active.attemptId}/processing-outcome`,
        {
          generation: active.generation,
          outcome: 'retry',
          reasonCode: 'temporary_failure',
          resultArtifactId: result['artifactId'],
        },
        stack.workerAttempt(replay.token, 'retry-outcome-' + n),
      );
      expect(repeated).toEqual(settled);
      const current = await stack.get(
        `/v1/processing-items/${item['processingId']}`,
        stack.ada(`retry-state-${n}`),
      );
      expect(current.status, JSON.stringify(current.body)).toBe(200);
      expect(settled.body).toEqual(current.body);
      item = current.body;
      expect(item['state']).toBe(n === 3 ? 'review_required' : 'retry');
      expect(item['attempts']).toBe(n);
      if (n < 3) {
        const delayed = await stack.ownerQuery(
          `SELECT j.start_after FROM pgboss.job j
             JOIN core.queue_dispatches d ON d.pgboss_job_id=j.id
            WHERE d.dispatch_id=$1::uuid`,
          [item['dispatchId']],
        );
        expect(new Date(delayed.rows[0]?.['start_after']).getTime()).toBeGreaterThan(
          Date.now() + 50_000,
        );
        const early = await stack.withOnlyFixtureDispatch(String(item['dispatchId']), () =>
          stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'early-' + n)),
        );
        expect(early.status).toBe(204);
        await fixture.makeDue(item);
      }
    }
    const requeue = await stack.post(
      `/v1/processing-items/${item['processingId']}/requeue`,
      { expectedVersion: item['version'], reasonCode: 'operator_fixed' },
      stack.ada('requeue'),
    );
    expect(requeue.status, JSON.stringify(requeue.body)).toBe(202);
    expect(requeue.body['attempts']).toBe(0);
    expect((await fixture.claim(requeue.body, 'requeued')).processing?.attempts).toBe(1);
  });

  it.each(['retry', 'review_required'])(
    'preserves a committed model response after downstream %s without a second model charge',
    async (outcome) => {
      const model = await processingModelFixture(stack, modelPolicy);
      const checkpoint = await model.checkpoint();
      const failed = await model.outcome('provider_schema', outcome);
      const current =
        outcome === 'retry'
          ? (
              await stack.get(
                `/v1/processing-items/${model.item['processingId']}`,
                stack.ada(randomUUID()),
              )
            ).body
          : (await model.requeue(failed, 'provider_read_verified_retry')).body;
      if (outcome === 'retry') await fixture.makeDue(current);
      const resumed = await fixture.claim(current, randomUUID());
      expect(resumed.resume?.checkpointId).toBe(checkpoint['checkpointId']);
      expect(resumed.resume?.priorExecutionId).toBe(model.executionId);
      const response = await stack.get(
        `/v1/worker/attempts/${resumed.attemptId}/artifacts/${model.model['artifactId']}/content`,
        stack.workerAttempt(resumed.token, randomUUID()),
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const charges = await stack.ownerQuery(
        `SELECT (SELECT count(*)::int FROM core.model_call_intents WHERE run_id=$1::uuid) AS intents,
          (SELECT count(*)::int FROM core.model_call_resolutions WHERE run_id=$1::uuid) AS resolutions`,
        [model.item['runId']],
      );
      expect(charges.rows[0]).toEqual({ intents: 1, resolutions: 1 });
    },
  );

  it('recovers a lost pin after a later attempt prepared the same already settled call', async () => {
    const model = await processingModelFixture(stack, modelPolicy);
    const checkpoint = await model.checkpoint();
    const failed = await model.outcome();
    const first = await model.requeue(failed);
    expect(first.status, JSON.stringify(first.body)).toBe(202);
    const active = await fixture.claim(first.body, randomUUID());
    const evidence = await fixture.workerEvidence(active, randomUUID());
    const execution = await stack.ownerQuery(
      'SELECT execution_id FROM core.executions WHERE attempt_id=$1::uuid',
      [active.attemptId],
    );
    const executionId = String(execution.rows[0]?.['execution_id']);
    const payload = structuredClone(model.payload);
    payload.runtime.execution_id = executionId;
    payload.runtime.model_slots[model.slotKey]!.phase = 'prepared';
    const prepared = await stack.post(
      `/v1/worker/executions/${executionId}/checkpoints`,
      { generation: active.generation, payload },
      stack.workerAttempt(active.token, randomUUID()),
    );
    expect(prepared.status, JSON.stringify(prepared.body)).toBe(201);
    const retryFailure = await stack.post(
      `/v1/worker/attempts/${active.attemptId}/processing-outcome`,
      {
        generation: active.generation,
        outcome: 'review_required',
        reasonCode: 'model_reservation_failed',
        resultArtifactId: evidence['artifactId'],
      },
      stack.workerAttempt(active.token, randomUUID()),
    );
    expect(retryFailure.status, JSON.stringify(retryFailure.body)).toBe(200);
    // Reproduce the pin loss caused by the previous scheduler; immutable evidence remains intact.
    await stack.ownerQuery(
      `UPDATE core.work_items SET resume_checkpoint_id=NULL,prior_execution_id=NULL
        WHERE work_item_id=$1::uuid`,
      [model.item['workItemId']],
    );
    const recovered = await model.requeue(retryFailure.body);
    expect(recovered.status, JSON.stringify(recovered.body)).toBe(202);
    const resumed = await fixture.claim(recovered.body, randomUUID());
    expect(resumed.resume?.checkpointId).toBe(checkpoint['checkpointId']);
    expect(resumed.resume?.priorExecutionId).toBe(model.executionId);
    const response = await stack.get(
      `/v1/worker/attempts/${resumed.attemptId}/artifacts/${model.model['artifactId']}/content`,
      stack.workerAttempt(resumed.token, randomUUID()),
    );
    expect(response.status, JSON.stringify(response.body)).toBe(200);
  });

  it.each([
    'root',
    'execution',
    'hash',
    'unrelated_artifact',
    'unfinished_slot',
    'changed_request',
    'malformed_slots',
  ])('refuses committed-model recovery with %s evidence', async (fault) => {
    const model = await processingModelFixture(stack, modelPolicy);
    const payload = structuredClone(model.payload);
    const slot = payload.runtime.model_slots[model.slotKey]!;
    if (fault === 'root') payload.runtime.original_work_id = randomUUID();
    if (fault === 'execution') payload.runtime.execution_id = randomUUID();
    if (fault === 'hash') slot.response.metadata.hash = 'c'.repeat(64);
    if (fault === 'unrelated_artifact') {
      const unrelated = await finalizeArtifactViaApi(stack, '{}', randomUUID());
      slot.response = {
        id: unrelated.artifactId,
        mime_type: unrelated.mediaType,
        size: unrelated.byteLength,
        metadata: { hash: unrelated.sha256 },
      };
    }
    if (fault === 'unfinished_slot' || fault === 'changed_request') {
      await model.checkpoint();
      slot.phase = fault === 'unfinished_slot' ? 'dispatch_intent' : 'prepared';
      if (fault === 'changed_request') slot.commitment.request_sha256 = 'c'.repeat(64);
    }
    await model.checkpoint(
      fault === 'malformed_slots'
        ? { ...payload, runtime: { ...payload.runtime, model_slots: [] } }
        : payload,
    );
    const failed = await model.outcome();
    const rejected = await model.requeue(failed);
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(400);
    const unchanged = await stack.get(
      `/v1/processing-items/${model.item['processingId']}`,
      stack.ada(randomUUID()),
    );
    expect(unchanged.body).toMatchObject({ state: 'review_required', version: failed['version'] });
  });

  it('refuses model-only recovery after an action was created', async () => {
    const model = await processingModelFixture(stack, modelPolicy);
    await model.checkpoint();
    const actionId = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.objects(tenant_id,object_id,type_key,type_version,workspace_id)
       SELECT tenant_id,$2::uuid,'action',1,workspace_id FROM core.runs WHERE run_id=$1::uuid`,
      [model.item['runId'], actionId],
    );
    await stack.ownerQuery(
      `INSERT INTO core.actions(tenant_id,action_id,lifecycle,execution_id,provider,credential_account,
        operation,idempotency_key,principal_id,input_sha256)
       VALUES($1::uuid,$2::uuid,'prepared',$3::uuid,'test','test','test',$2,$4::uuid,decode(repeat('ab',32),'hex'))`,
      [stack.ids.tenantA, actionId, model.executionId, stack.ids.ada],
    );
    const failed = await model.outcome();
    const rejected = await model.requeue(failed);
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(400);
  });

  it('refuses committed-model recovery when a failed item has no checkpoint', async () => {
    const { item } = await fixture.admit('no-model-checkpoint-' + randomUUID());
    const active = await fixture.claim(item, 'no-model-checkpoint-claim');
    const evidence = await fixture.workerEvidence(active, 'no-model-checkpoint-evidence');
    const failed = await stack.post(
      `/v1/worker/attempts/${active.attemptId}/processing-outcome`,
      {
        generation: active.generation,
        outcome: 'review_required',
        reasonCode: 'execution_failed',
        resultArtifactId: evidence['artifactId'],
      },
      stack.workerAttempt(active.token, 'no-model-checkpoint-failed'),
    );
    expect(failed.status, JSON.stringify(failed.body)).toBe(200);
    const rejected = await stack.post(
      `/v1/processing-items/${item['processingId']}/requeue`,
      { expectedVersion: failed.body['version'], reasonCode: 'resume_committed_model' },
      stack.ada('no-model-checkpoint-requeue'),
    );
    expect(rejected.status).toBe(400);
    const unchanged = await stack.get(
      `/v1/processing-items/${item['processingId']}`,
      stack.ada('no-model-checkpoint-unchanged'),
    );
    expect(unchanged.body).toMatchObject({
      state: 'review_required',
      version: failed.body['version'],
      dispatchId: failed.body['dispatchId'],
    });
  });

  it('pauses without spending an attempt and resumes after an explicit versioned requeue', async () => {
    const admitted = await fixture.admit('pause-' + randomUUID());
    const paused = await fixture.outcome(admitted.item, 'paused', 'paused');
    expect(paused.item['state']).toBe('paused');
    expect(paused.item['attempts']).toBe(0);
    expect(
      (
        await stack.post(
          `/v1/processing-items/${paused.item['processingId']}/requeue`,
          { expectedVersion: paused.item['version'], reasonCode: 'unauthorized' },
          stack.cam('no-grant-requeue'),
        )
      ).status,
    ).toBe(404);
    const bad = await stack.post(
      `/v1/processing-items/${paused.item['processingId']}/requeue`,
      { expectedVersion: 1, reasonCode: 'auth_restored' },
      stack.ada('stale-requeue'),
    );
    expect(bad.status).toBe(409);
    const resumed = await stack.post(
      `/v1/processing-items/${paused.item['processingId']}/requeue`,
      { expectedVersion: paused.item['version'], reasonCode: 'auth_restored' },
      stack.ada('resume'),
    );
    expect(resumed.status).toBe(202);
    await assertProcessingAudit(stack, 'processing.requeued', paused.item, resumed.body);
    const replay = await stack.post(
      `/v1/processing-items/${paused.item['processingId']}/requeue`,
      { expectedVersion: paused.item['version'], reasonCode: 'auth_restored' },
      stack.ada('resume'),
    );
    expect(replay.body).toEqual(resumed.body);
    await assertProcessingAudit(stack, 'processing.requeued', paused.item, resumed.body);
    expect((await fixture.claim(resumed.body, 'resumed')).processing?.attempts).toBe(1);
  });

  it('recovers expired processing attempts with the same budget', async () => {
    let { item } = await fixture.admit('expiry-' + randomUUID());
    let previousAttemptId: string | undefined;
    for (let n = 1; n <= 3; n++) {
      const active = await fixture.claim(item, 'expire-claim-' + n);
      if (previousAttemptId) {
        const prior = await stack.ownerQuery(
          'SELECT lifecycle FROM core.work_attempts WHERE attempt_id=$1::uuid',
          [previousAttemptId],
        );
        expect(prior.rows[0]?.['lifecycle']).toBe('expired');
      }
      await stack.expireFixtureAttempt(active.attemptId);
      previousAttemptId = active.attemptId;
      if (n === 3) await stack.projectFailedFixtureJobs();
      const current = await stack.get(
        '/v1/processing-items/' + item['processingId'],
        stack.ada('expired-' + n),
      );
      expect(current.status, JSON.stringify(current.body)).toBe(200);
      item = current.body;
      expect(item['state']).toBe(n === 3 ? 'review_required' : 'processing');
      expect(item['attempts']).toBe(n);
    }
  }, 120_000);

  it('uses compare-and-set discovery checkpoints and persists terminal imports without dispatching', async () => {
    const checkpoint = {
      namespace: 'account',
      key: randomUUID(),
      expectedVersion: 0,
      state: { cursor: 'one' },
    };
    const race = await Promise.all(
      [1, 2].map((n) =>
        stack.post('/v1/discovery-checkpoints', checkpoint, stack.ada('checkpoint-' + n)),
      ),
    );
    expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
    const found = await stack.post(
      '/v1/discovery-checkpoints/lookup',
      { namespace: checkpoint.namespace, key: checkpoint.key },
      stack.ada('lookup'),
    );
    expect(found.body['state']).toEqual({ cursor: 'one' });
    await stack.ownerQuery(
      "UPDATE core.memberships SET role_name='tenant_admin' WHERE tenant_id=$1::uuid AND principal_id=$2::uuid",
      [stack.ids.tenantA, stack.ids.ada],
    );
    const body = await fixture.admission('legacy-' + randomUUID());
    const evidence = await finalizeArtifactViaApi(stack, 'legacy-confirmed', 'legacy-result');
    const imported = await stack.post(
      '/v1/processing-items/import',
      {
        admission: body,
        state: 'completed',
        reasonCode: 'legacy_import',
        resultArtifactId: evidence.artifactId,
        attempts: 1,
        legacyId: 'sqlite:record:1',
      },
      stack.ada('import'),
    );
    expect(imported.status, JSON.stringify(imported.body)).toBe(201);
    expect(imported.body['state']).toBe('completed');
    await assertProcessingAudit(
      stack,
      'processing.imported',
      { state: 'queued', version: 1, attempts: 0 },
      imported.body,
    );
    const queued = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.queue_dispatches d
         JOIN pgboss.job j ON j.id=d.pgboss_job_id
        WHERE d.dispatch_id=$1::uuid AND j.state IN ('created','retry','active')`,
      [imported.body['dispatchId']],
    );
    expect(queued.rows[0]?.['n']).toBe(0);
  });

  it.each(['completed', 'review_required'])(
    'accepts duplicate receipts for an imported %s source without queueing settled work',
    async (state) => {
      await stack.ownerQuery(
        "UPDATE core.memberships SET role_name='tenant_admin' WHERE tenant_id=$1::uuid AND principal_id=$2::uuid",
        [stack.ids.tenantA, stack.ids.ada],
      );
      const suffix = randomUUID();
      const body = await fixture.admission('terminal-duplicate-' + suffix);
      const evidence = await finalizeArtifactViaApi(stack, 'terminal-proof', 'terminal-' + suffix);
      const imported = await stack.post(
        '/v1/processing-items/import',
        {
          admission: body,
          state,
          reasonCode: 'prior_financial_protection',
          resultArtifactId: evidence.artifactId,
          attempts: 0,
          legacyId: 'prior:' + suffix,
        },
        stack.ada('terminal-import-' + suffix),
      );
      expect(imported.status, JSON.stringify(imported.body)).toBe(201);
      const duplicate = await stack.post(
        '/v1/processing-items/admit',
        {
          ...body,
          intake: { ...body.intake, externalEventId: body.intake.externalEventId + '-duplicate' },
        },
        stack.ada('terminal-duplicate-' + suffix),
      );
      expect(duplicate.status, JSON.stringify(duplicate.body)).toBe(202);
      expect(duplicate.body['processingId']).toBe(imported.body['processingId']);
      expect(duplicate.body['state']).toBe(state);
      const projection = await stack.ownerQuery(
        `SELECT d.lifecycle AS dispatch, d.pgboss_job_id, w.lifecycle AS work,
           w.current_attempt_id, p.state, p.import_commitment,
           (SELECT count(*)::int FROM core.processing_receipts r
             WHERE r.tenant_id=p.tenant_id AND r.processing_id=p.processing_id) AS receipts
         FROM core.processing_items p JOIN core.work_items w USING(tenant_id,work_item_id)
         JOIN core.queue_dispatches d ON d.tenant_id=p.tenant_id AND d.dispatch_id=p.dispatch_id
         WHERE p.processing_id=$1::uuid`,
        [imported.body['processingId']],
      );
      expect(projection.rows[0]).toMatchObject({
        dispatch: 'settled',
        pgboss_job_id: null,
        work: 'settled',
        current_attempt_id: null,
        state,
        receipts: 2,
      });
      expect(projection.rows[0]?.['import_commitment']).not.toBeNull();

      const direct = new pg.Client(stack.apiConnection);
      await direct.connect();
      try {
        for (const [sql, values] of [
          ['SELECT core.queue_admission_target($1::uuid)', [imported.body['dispatchId']]],
          [
            'SELECT core.queue_bind_job($1::uuid,$2::uuid)',
            [imported.body['dispatchId'], randomUUID()],
          ],
        ] as const) {
          await direct.query('BEGIN');
          try {
            await beginRequest(direct, {
              scope: 'tenant',
              tenantId: stack.ids.tenantA!,
              principalId: stack.ids.ada!,
              requestId: randomUUID(),
              correlationId: randomUUID(),
            });
            await direct.query('SET LOCAL ROLE agentdb_queue_api');
            await expect(direct.query(sql, [...values])).rejects.toMatchObject({
              code: 'P0001',
              message: 'invalid_transition',
              detail: 'settled dispatch',
            });
          } finally {
            await direct.query('ROLLBACK');
          }
        }
      } finally {
        await direct.end();
      }
    },
  );
});
