import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { acceptQueryWithFinalizedInput, claimAndParse } from './claim-materialization.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { platformHeaders } from './publication-stack.helpers.ts';

let stack: GovernanceStack;
const key = () => randomUUID();
const version = `reviewed-${randomUUID().replaceAll('-', '').slice(0, 12)}`;

async function accept(extra?: Record<string, unknown>) {
  return acceptQueryWithFinalizedInput(
    stack,
    `spend-${key()}`,
    JSON.stringify({ prompt: 'one' }),
    extra,
  );
}

async function workerSql(functionName: string, input: object, attemptId: string, token: string) {
  const client = new pg.Client(stack.apiConnection);
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT core.begin_request($1,$2,$3,$4,$5,$6)', [
      'worker',
      null,
      stack.ids.worker1,
      key(),
      key(),
      attemptId,
    ]);
    const result = await client.query<{ result: Record<string, unknown> }>(
      `SELECT core.${functionName}($1::jsonb,$2) AS result`,
      [input, token],
    );
    await client.query('COMMIT');
    return result.rows[0]?.result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

async function tenantSql(functionName: string, input: object) {
  const client = new pg.Client(stack.apiConnection);
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT core.begin_request($1,$2,$3,$4,$5,NULL)', [
      'tenant',
      stack.ids.tenantA,
      stack.ids['a2-mailbox-admin'],
      key(),
      key(),
    ]);
    const result = await client.query<{ result: Record<string, unknown> }>(
      `SELECT core.${functionName}($1::jsonb) AS result`,
      [input],
    );
    await client.query('COMMIT');
    return result.rows[0]?.result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

describe('per-run model spend admission', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('model_spend', 18827);
  }, 180000);
  afterAll(async () => stack?.stop(), 120000);

  it('fails closed without a reviewed installation policy, then pins the exact policy and a lower caller cap', async () => {
    const absent = await accept();
    expect(absent.query.status, JSON.stringify(absent.query.body)).toBe(202);
    const noPolicy = await stack.ownerQuery(
      'SELECT cap::text, settings_version_id, price_version FROM core.run_model_spend WHERE tenant_id=$1::uuid AND run_id=$2::uuid',
      [stack.ids.tenantA, absent.query.body['runId']],
    );
    expect(noPolicy.rows[0]).toMatchObject({
      cap: '0.000000000000',
      settings_version_id: null,
      price_version: null,
    });
    const noPolicyClaim = (
      await claimAndParse(stack, String(absent.query.body['dispatchId']), key())
    ).resource;
    expect(noPolicyClaim.modelSpend).toMatchObject({
      runId: absent.query.body['runId'],
      installationId: stack.ids.installationA,
      settingsVersionId: null,
      settingsSha256: null,
      priceVersion: null,
      currency: null,
      cap: '0.000000000000',
      spent: '0.000000000000',
      outstanding: '0.000000000000',
      available: '0.000000000000',
    });

    await stack.ownerQuery(
      `INSERT INTO core.model_price_versions(price_version,currency,rates,content_sha256,reviewed_by)
       VALUES($1,'USD',$2::jsonb,decode(repeat('00',32),'hex'),'test-reviewer')`,
      [
        version,
        JSON.stringify({ 'model.test': { inputPerMillion: '1.25', outputPerMillion: '2.5' } }),
      ],
    );
    const policy = await stack.post(
      '/v1/agent-settings',
      {
        installationId: stack.ids.installationA,
        settingsKey: 'model-spend',
        schemaKey: 'model.spend.v1',
        expectedVersion: 0,
        values: { currency: 'USD', priceVersion: version, maxRunCost: '10.000000000001' },
      },
      stack.mailboxAdmin(key()),
    );
    expect(policy.status, JSON.stringify(policy.body)).toBe(200);

    await stack.ownerQuery(
      `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability, scope)
       VALUES ($1::uuid, gen_random_uuid(), $2::uuid, 'agent.settings.write',
               jsonb_build_object('installationId', $3::text))`,
      [stack.ids.tenantA, stack.ids.cam, stack.ids.installationA],
    );
    const delegatedAuthority = await stack.ownerQuery(
      `SELECT
         EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=$1::uuid
           AND principal_id=$2::uuid AND capability='agent.settings.write'
           AND scope->>'installationId'=$3::text AND revoked_at IS NULL) AS writer,
         EXISTS(SELECT 1 FROM core.memberships WHERE tenant_id=$1::uuid
           AND principal_id=$2::uuid AND role_name='tenant_admin'
           AND revoked_at IS NULL) AS admin`,
      [stack.ids.tenantA, stack.ids.cam, stack.ids.installationA],
    );
    expect(delegatedAuthority.rows[0]).toMatchObject({ writer: true, admin: false });
    const delegatedRaise = await stack.post(
      '/v1/agent-settings',
      {
        installationId: stack.ids.installationA,
        settingsKey: 'model-spend',
        schemaKey: 'model.spend.v1',
        expectedVersion: 1,
        values: { currency: 'USD', priceVersion: version, maxRunCost: '1000000' },
      },
      stack.cam(key()),
    );
    expect(delegatedRaise.status, JSON.stringify(delegatedRaise.body)).toBe(403);
    const unchangedPolicy = await stack.ownerQuery(
      `SELECT version FROM core.agent_settings
        WHERE tenant_id=$1::uuid AND installation_id=$2::uuid AND settings_key='model-spend'`,
      [stack.ids.tenantA, stack.ids.installationA],
    );
    expect(unchangedPolicy.rows[0]?.['version']).toBe('1');

    const lowered = await accept({ modelSpend: { currency: 'USD', maxCost: '3.25' } });
    expect(lowered.query.status, JSON.stringify(lowered.query.body)).toBe(202);
    const pinned = await stack.ownerQuery(
      'SELECT cap::text, currency, price_version, settings_version_id FROM core.run_model_spend WHERE tenant_id=$1::uuid AND run_id=$2::uuid',
      [stack.ids.tenantA, lowered.query.body['runId']],
    );
    expect(pinned.rows[0]).toMatchObject({
      cap: '3.250000000000',
      currency: 'USD',
      price_version: version,
    });
    expect(pinned.rows[0]?.['settings_version_id']).toBe(policy.body['settingsVersionId']);
    const pinnedClaim = (
      await claimAndParse(stack, String(lowered.query.body['dispatchId']), key())
    ).resource;
    expect(pinnedClaim.modelSpend).toMatchObject({
      runId: lowered.query.body['runId'],
      installationId: stack.ids.installationA,
      settingsVersionId: policy.body['settingsVersionId'],
      settingsSha256: policy.body['contentSha256'],
      priceVersion: version,
      currency: 'USD',
      cap: '3.250000000000',
      spent: '0.000000000000',
      outstanding: '0.000000000000',
      available: '3.250000000000',
    });

    const raised = await accept({ modelSpend: { currency: 'USD', maxCost: '10.000000000002' } });
    expect(raised.query.status).not.toBe(202);
    const mismatch = await accept({ modelSpend: { currency: 'EUR', maxCost: '1' } });
    expect(mismatch.query.status).not.toBe(202);
    const original = await stack.ownerQuery(
      'SELECT cap::text, settings_version_id FROM core.run_model_spend WHERE tenant_id=$1::uuid AND run_id=$2::uuid',
      [stack.ids.tenantA, lowered.query.body['runId']],
    );
    expect(original.rows[0]?.['cap']).toBe('3.250000000000');
    const revisedPolicy = await stack.post(
      '/v1/agent-settings',
      {
        installationId: stack.ids.installationA,
        settingsKey: 'model-spend',
        schemaKey: 'model.spend.v1',
        expectedVersion: 1,
        values: { currency: 'USD', priceVersion: version, maxRunCost: '20' },
      },
      stack.mailboxAdmin(key()),
    );
    expect(revisedPolicy.status, JSON.stringify(revisedPolicy.body)).toBe(200);
    const admittedAfterRevision = await accept();
    expect(
      admittedAfterRevision.query.status,
      JSON.stringify(admittedAfterRevision.query.body),
    ).toBe(202);
    const caps = await stack.ownerQuery(
      `SELECT run_id, cap::text, settings_version_id FROM core.run_model_spend
       WHERE tenant_id=$1::uuid AND run_id IN ($2::uuid,$3::uuid)`,
      [stack.ids.tenantA, lowered.query.body['runId'], admittedAfterRevision.query.body['runId']],
    );
    const byRun = new Map(caps.rows.map((row) => [row['run_id'], row]));
    expect(byRun.get(lowered.query.body['runId'])).toMatchObject({
      cap: '3.250000000000',
      settings_version_id: policy.body['settingsVersionId'],
    });
    expect(byRun.get(admittedAfterRevision.query.body['runId'])).toMatchObject({
      cap: '20.000000000000',
      settings_version_id: revisedPolicy.body['settingsVersionId'],
    });
  }, 180000);

  it('keeps reviewed prices and run snapshots immutable and rejects unsupported policy rates', async () => {
    await expect(
      stack.ownerQuery('UPDATE core.model_price_versions SET currency=$2 WHERE price_version=$1', [
        version,
        'EUR',
      ]),
    ).rejects.toThrow();
    await expect(
      stack.ownerQuery('UPDATE core.run_model_spend SET cap=100 WHERE price_version=$1', [version]),
    ).rejects.toThrow();
    await expect(
      stack.ownerQuery(
        `INSERT INTO core.model_price_versions(price_version,currency,rates,content_sha256,reviewed_by)
         VALUES($1,'USD',$2::jsonb,decode(repeat('00',32),'hex'),'test-reviewer')`,
        [
          `invalid-${key()}`,
          JSON.stringify({ bad: { inputPerMillion: '-1', outputPerMillion: '2' } }),
        ],
      ),
    ).rejects.toThrow();
  }, 120000);

  it('serializes decimal reservations, replays exact commitments, and retains uncertain funds', async () => {
    const accepted = await accept({ modelSpend: { currency: 'USD', maxCost: '3.25' } });
    expect(accepted.query.status, JSON.stringify(accepted.query.body)).toBe(202);
    const claim = (await claimAndParse(stack, String(accepted.query.body['dispatchId']), key()))
      .resource;
    const started = await stack.post(
      `/v1/worker/attempts/${claim.attemptId}/executions`,
      { generation: claim.generation },
      stack.workerAttempt(claim.token, key()),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    const executionId = String(started.body['executionId']);
    const call = (callId: string, requestId: string) => ({
      executionId,
      generation: claim.generation,
      callId,
      requestId,
      requestSha256: 'a'.repeat(64),
      modelKey: 'model.test',
      priceVersion: version,
      currency: 'USD',
      maxInputTokens: 500000,
      maxOutputTokens: 500000,
    });
    const first = call(key(), `req-${key()}`);
    const second = call(key(), `req-${key()}`);
    const [one, two] = await Promise.allSettled([
      workerSql('cmd_reserve_model_spend', first, claim.attemptId, claim.token),
      workerSql('cmd_reserve_model_spend', second, claim.attemptId, claim.token),
    ]);
    expect(
      [one.status, two.status].sort(),
      JSON.stringify([
        one.status === 'rejected' ? String(one.reason) : one.value,
        two.status === 'rejected' ? String(two.reason) : two.value,
      ]),
    ).toEqual(['fulfilled', 'rejected']);
    const winner = one.status === 'fulfilled' ? first : second;
    const denied =
      one.status === 'rejected' ? one.reason : two.status === 'rejected' ? two.reason : undefined;
    expect(String(denied)).toContain('policy_denied');
    const exact = await stack.post(
      `/v1/worker/executions/${executionId}/model-spend/reservations`,
      {
        generation: winner.generation,
        callId: winner.callId,
        requestId: winner.requestId,
        requestSha256: winner.requestSha256,
        modelKey: winner.modelKey,
        priceVersion: winner.priceVersion,
        currency: winner.currency,
        maxInputTokens: winner.maxInputTokens,
        maxOutputTokens: winner.maxOutputTokens,
      },
      stack.workerAttempt(claim.token, key()),
    );
    expect(exact.status, JSON.stringify(exact.body)).toBe(201);
    expect(exact.body['reservedCost']).toBe('1.875000000000');
    await expect(
      workerSql(
        'cmd_reserve_model_spend',
        { ...winner, maxOutputTokens: 499999 },
        claim.attemptId,
        claim.token,
      ),
    ).rejects.toThrow(/idempotency_conflict/);
    const settled = {
      executionId,
      generation: claim.generation,
      callId: winner.callId,
      actualInputTokens: 100000,
      actualOutputTokens: 100000,
      evidenceSha256: 'b'.repeat(64),
    };
    const receipt = await stack.post(
      `/v1/worker/executions/${executionId}/model-spend/reservations/${winner.callId}/settle`,
      {
        generation: claim.generation,
        actualInputTokens: settled.actualInputTokens,
        actualOutputTokens: settled.actualOutputTokens,
        evidenceSha256: settled.evidenceSha256,
      },
      stack.workerAttempt(claim.token, key()),
    );
    expect(receipt.status, JSON.stringify(receipt.body)).toBe(200);
    expect(receipt.body['actualCost']).toBe('0.375000000000');
    expect(
      await workerSql('cmd_settle_model_spend', settled, claim.attemptId, claim.token),
    ).toEqual(receipt.body);
    await expect(
      workerSql('cmd_reserve_model_spend', winner, claim.attemptId, claim.token),
    ).rejects.toThrow(/invalid_transition/);
    await expect(
      workerSql(
        'cmd_settle_model_spend',
        { ...settled, evidenceSha256: 'c'.repeat(64) },
        claim.attemptId,
        claim.token,
      ),
    ).rejects.toThrow(/idempotency_conflict/);
    const next = call(key(), `req-${key()}`);
    await workerSql('cmd_reserve_model_spend', next, claim.attemptId, claim.token);
    const uncertain = {
      executionId,
      generation: claim.generation,
      callId: next.callId,
      reasonSha256: 'd'.repeat(64),
    };
    const held = await stack.post(
      `/v1/worker/executions/${executionId}/model-spend/reservations/${next.callId}/uncertain`,
      { generation: claim.generation, reasonSha256: uncertain.reasonSha256 },
      stack.workerAttempt(claim.token, key()),
    );
    expect(held.status, JSON.stringify(held.body)).toBe(200);
    expect(held.body['state']).toBe('uncertain');
    expect(
      await workerSql('cmd_mark_model_spend_uncertain', uncertain, claim.attemptId, claim.token),
    ).toEqual(held.body);
    await expect(
      workerSql('cmd_reserve_model_spend', next, claim.attemptId, claim.token),
    ).rejects.toThrow(/invalid_transition/);
    await expect(
      workerSql(
        'cmd_settle_model_spend',
        { ...settled, callId: next.callId },
        claim.attemptId,
        claim.token,
      ),
    ).rejects.toThrow(/invalid_transition/);
    const balance = await stack.ownerQuery(
      'SELECT core.model_spend_balance($1::uuid,$2::uuid) AS balance',
      [stack.ids.tenantA, accepted.query.body['runId']],
    );
    expect(balance.rows[0]?.['balance']).toMatchObject({
      spent: '0.375000000000',
      outstanding: '1.875000000000',
      available: '1.000000000000',
    });

    const evidence = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({
        provider: 'test',
        callId: next.callId,
        outcome: 'not_charged',
        reviewed: true,
      }),
      `spend-reconcile-${key()}`,
    );
    const reconcile = {
      runId: accepted.query.body['runId'],
      callId: next.callId,
      attemptId: claim.attemptId,
      generation: claim.generation,
      expectedReasonSha256: uncertain.reasonSha256,
      outcome: 'not_charged',
      actualInputTokens: 0,
      actualOutputTokens: 0,
      evidenceArtifactId: evidence.artifactId,
      evidenceSha256: evidence.sha256,
    };
    const tenantBAdmin = await stack.post(
      '/v1/admin/memberships',
      { tenantId: stack.ids.tenantB, principalId: stack.ids.bev, role: 'tenant_admin' },
      platformHeaders(`spend-b-admin-${key()}`),
    );
    expect(tenantBAdmin.status, JSON.stringify(tenantBAdmin.body)).toBe(201);
    const tenantBAuthority = await stack.ownerQuery(
      `SELECT tenant.lifecycle,
         EXISTS(SELECT 1 FROM core.memberships membership
           WHERE membership.tenant_id=tenant.tenant_id
             AND membership.principal_id=$2::uuid
             AND membership.role_name='tenant_admin'
             AND membership.revoked_at IS NULL) AS is_admin
       FROM core.tenants tenant WHERE tenant.tenant_id=$1::uuid`,
      [stack.ids.tenantB, stack.ids.bev],
    );
    expect(tenantBAuthority.rows[0]).toMatchObject({ lifecycle: 'active', is_admin: true });
    const wrongTenant = await stack.post(
      `/v1/runs/${reconcile.runId}/model-spend/reservations/${reconcile.callId}/reconcile`,
      {
        attemptId: reconcile.attemptId,
        generation: reconcile.generation,
        expectedReasonSha256: reconcile.expectedReasonSha256,
        outcome: reconcile.outcome,
        actualInputTokens: reconcile.actualInputTokens,
        actualOutputTokens: reconcile.actualOutputTokens,
        evidenceArtifactId: reconcile.evidenceArtifactId,
        evidenceSha256: reconcile.evidenceSha256,
      },
      stack.bev(key()),
    );
    expect(wrongTenant.status, JSON.stringify(wrongTenant.body)).toBe(403);
    await expect(tenantSql('cmd_reconcile_model_spend', reconcile)).rejects.toThrow(
      /invalid_transition/,
    );
    const failed = await stack.post(
      `/v1/worker/attempts/${claim.attemptId}/fail`,
      { generation: claim.generation },
      stack.workerAttempt(claim.token, key()),
    );
    expect(failed.status, JSON.stringify(failed.body)).toBe(200);
    await expect(
      tenantSql('cmd_reconcile_model_spend', {
        ...reconcile,
        evidenceArtifactId: null,
      }),
    ).rejects.toThrow(/validation_failed/);
    const unresolved = await stack.ownerQuery(
      `SELECT count(*)::int AS count FROM core.model_call_resolutions
        WHERE tenant_id=$1::uuid AND run_id=$2::uuid AND call_id=$3::uuid`,
      [stack.ids.tenantA, reconcile.runId, reconcile.callId],
    );
    expect(unresolved.rows[0]?.['count']).toBe(0);
    await expect(
      tenantSql('cmd_reconcile_model_spend', {
        ...reconcile,
        outcome: 'charged',
        actualInputTokens: 600000,
        actualOutputTokens: 600000,
      }),
    ).rejects.toThrow(/validation_failed/);
    await expect(
      tenantSql('cmd_reconcile_model_spend', {
        ...reconcile,
        expectedReasonSha256: 'f'.repeat(64),
      }),
    ).rejects.toThrow(/version_conflict/);
    const resolved = await stack.post(
      `/v1/runs/${reconcile.runId}/model-spend/reservations/${reconcile.callId}/reconcile`,
      {
        attemptId: reconcile.attemptId,
        generation: reconcile.generation,
        expectedReasonSha256: reconcile.expectedReasonSha256,
        outcome: reconcile.outcome,
        actualInputTokens: reconcile.actualInputTokens,
        actualOutputTokens: reconcile.actualOutputTokens,
        evidenceArtifactId: reconcile.evidenceArtifactId,
        evidenceSha256: reconcile.evidenceSha256,
      },
      stack.mailboxAdmin(key()),
    );
    expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
    expect(resolved.body['balance']).toMatchObject({
      spent: '0.375000000000',
      outstanding: '0.000000000000',
      available: '2.875000000000',
    });
    const pinnedEvidence = await stack.ownerQuery(
      `SELECT source, evidence_artifact_id FROM core.model_call_resolutions
        WHERE tenant_id=$1::uuid AND run_id=$2::uuid AND call_id=$3::uuid`,
      [stack.ids.tenantA, reconcile.runId, reconcile.callId],
    );
    expect(pinnedEvidence.rows[0]).toMatchObject({
      source: 'reconciliation',
      evidence_artifact_id: evidence.artifactId,
    });
    expect(await tenantSql('cmd_reconcile_model_spend', reconcile)).toEqual(resolved.body);
  }, 180000);

  it('carries one pinned budget and outstanding reservation through a checkpoint-bound task resume', async () => {
    const opened = await stack.post('/v1/cases', { title: 'Spend resume' }, stack.ada(key()));
    expect(opened.status, JSON.stringify(opened.body)).toBe(201);
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Resume with outstanding usage' },
      stack.ada(key()),
    );
    expect(task.status, JSON.stringify(task.body)).toBe(201);
    const taskId = String(task.body['taskId']);
    const accepted = await accept({
      caseId,
      taskId,
      modelSpend: { currency: 'USD', maxCost: '1' },
    });
    expect(accepted.query.status, JSON.stringify(accepted.query.body)).toBe(202);
    const first = (await claimAndParse(stack, String(accepted.query.body['dispatchId']), key()))
      .resource;
    expect(first.parentShape).toBe('run_plus_task');
    expect(first.modelSpend).toMatchObject({
      runId: accepted.query.body['runId'],
      cap: '1.000000000000',
      outstanding: '0.000000000000',
    });
    const started = await stack.post(
      `/v1/worker/attempts/${first.attemptId}/executions`,
      { generation: first.generation },
      stack.workerAttempt(first.token, key()),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    const executionId = String(started.body['executionId']);
    const reservation = {
      executionId,
      generation: first.generation,
      callId: key(),
      requestId: `resume-${key()}`,
      requestSha256: 'a'.repeat(64),
      modelKey: 'model.test',
      priceVersion: version,
      currency: 'USD',
      maxInputTokens: 100000,
      maxOutputTokens: 100000,
    };
    const reserved = await workerSql(
      'cmd_reserve_model_spend',
      reservation,
      first.attemptId,
      first.token,
    );
    expect(reserved?.['balance']).toMatchObject({
      outstanding: '0.375000000000',
      available: '0.625000000000',
    });
    const checkpoint = await stack.post(
      `/v1/worker/executions/${executionId}/checkpoints`,
      {
        generation: first.generation,
        payload: {
          format: 'agentdb.checkpoint.v2',
          cursor: { kind: 'deterministic', value: 'spend-before-wait' },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          resumeFormat: 'agentdb.checkpoint.v2',
        },
      },
      stack.workerAttempt(first.token, key()),
    );
    expect(checkpoint.status, JSON.stringify(checkpoint.body)).toBe(201);
    const wait = await stack.post(
      `/v1/cases/${caseId}/waits`,
      {
        kind: 'time',
        dueAt: new Date(Date.now() + 86400000).toISOString(),
        mandatory: true,
        taskId,
      },
      stack.ada(key()),
    );
    expect(wait.status, JSON.stringify(wait.body)).toBe(201);
    const parked = await stack.post(
      `/v1/worker/attempts/${first.attemptId}/park`,
      { generation: first.generation, checkpointId: checkpoint.body['checkpointId'] },
      stack.workerAttempt(first.token, key()),
    );
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    expect(parked.body['waiting']).toBe(true);
    const satisfied = await stack.post(
      `/v1/waits/${String(wait.body['waitId'])}/satisfy`,
      {},
      stack.ada(key()),
    );
    expect(satisfied.status, JSON.stringify(satisfied.body)).toBe(200);
    const resumed = await stack.post(`/v1/tasks/${taskId}/resume`, {}, stack.ada(key()));
    expect(resumed.status, JSON.stringify(resumed.body)).toBe(200);
    expect(resumed.body).toMatchObject({
      runId: accepted.query.body['runId'],
      checkpointId: checkpoint.body['checkpointId'],
      priorExecutionId: executionId,
      parentShape: 'run_plus_task',
    });
    const next = (await claimAndParse(stack, String(resumed.body['dispatchId']), key())).resource;
    expect(next.runId).toBe(first.runId);
    expect(next.parents).toMatchObject({ parentShape: 'run_plus_task', runId: first.runId });
    expect(next.resume).toMatchObject({
      checkpointId: checkpoint.body['checkpointId'],
      priorExecutionId: executionId,
    });
    expect(next.modelSpend).toMatchObject({
      runId: first.runId,
      installationId: first.modelSpend?.installationId,
      settingsVersionId: first.modelSpend?.settingsVersionId,
      settingsSha256: first.modelSpend?.settingsSha256,
      priceVersion: first.modelSpend?.priceVersion,
      currency: 'USD',
      cap: '1.000000000000',
      spent: '0.000000000000',
      outstanding: '0.375000000000',
      available: '0.625000000000',
    });
    await expect(
      workerSql('cmd_reserve_model_spend', reservation, first.attemptId, first.token),
    ).rejects.toThrow();
    const snapshots = await stack.ownerQuery(
      'SELECT count(*)::int AS n FROM core.run_model_spend WHERE tenant_id=$1::uuid AND run_id=$2::uuid',
      [stack.ids.tenantA, first.runId],
    );
    expect(snapshots.rows[0]?.['n']).toBe(1);
    const nextExecution = await stack.post(
      `/v1/worker/attempts/${next.attemptId}/executions`,
      { generation: next.generation },
      stack.workerAttempt(next.token, key()),
    );
    expect(nextExecution.status, JSON.stringify(nextExecution.body)).toBe(201);
    const successorReservation = await workerSql(
      'cmd_reserve_model_spend',
      {
        ...reservation,
        executionId: nextExecution.body['executionId'],
        generation: next.generation,
        callId: key(),
        requestId: `successor-${key()}`,
      },
      next.attemptId,
      next.token,
    );
    expect(successorReservation?.['balance']).toMatchObject({
      outstanding: '0.750000000000',
      available: '0.250000000000',
    });
  }, 180000);

  it('holds a crashed worker reservation until fenced administrator adjudication', async () => {
    const accepted = await accept({ modelSpend: { currency: 'USD', maxCost: '1' } });
    expect(accepted.query.status, JSON.stringify(accepted.query.body)).toBe(202);
    const claim = (await claimAndParse(stack, String(accepted.query.body['dispatchId']), key()))
      .resource;
    const started = await stack.post(
      `/v1/worker/attempts/${claim.attemptId}/executions`,
      { generation: claim.generation },
      stack.workerAttempt(claim.token, key()),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    const executionId = String(started.body['executionId']);
    const callId = key();
    const reserved = await stack.post(
      `/v1/worker/executions/${executionId}/model-spend/reservations`,
      {
        generation: claim.generation,
        callId,
        requestId: `crashed-${key()}`,
        requestSha256: '1'.repeat(64),
        modelKey: 'model.test',
        priceVersion: version,
        currency: 'USD',
        maxInputTokens: 100000,
        maxOutputTokens: 100000,
      },
      stack.workerAttempt(claim.token, key()),
    );
    expect(reserved.status, JSON.stringify(reserved.body)).toBe(201);
    expect(reserved.body['balance']).toMatchObject({
      outstanding: '0.375000000000',
      available: '0.625000000000',
    });
    const evidence = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({ provider: 'test', callId, outcome: 'not_charged', reviewed: true }),
      `spend-crash-${key()}`,
    );
    const path = `/v1/runs/${accepted.query.body['runId']}/model-spend/reservations/${callId}/reconcile`;
    const body = {
      attemptId: claim.attemptId,
      generation: claim.generation,
      expectedReasonSha256: '2'.repeat(64),
      outcome: 'not_charged',
      actualInputTokens: 0,
      actualOutputTokens: 0,
      evidenceArtifactId: evidence.artifactId,
      evidenceSha256: evidence.sha256,
    };
    const tooEarly = await stack.post(path, body, stack.mailboxAdmin(key()));
    expect(tooEarly.body['code']).toBe('invalid_transition');
    const held = await stack.ownerQuery(
      'SELECT core.model_spend_balance($1::uuid,$2::uuid) AS balance',
      [stack.ids.tenantA, accepted.query.body['runId']],
    );
    expect(held.rows[0]?.['balance']).toMatchObject({ outstanding: '0.375000000000' });
    const failed = await stack.post(
      `/v1/worker/attempts/${claim.attemptId}/fail`,
      { generation: claim.generation },
      stack.workerAttempt(claim.token, key()),
    );
    expect(failed.status, JSON.stringify(failed.body)).toBe(200);
    const wrongFence = await stack.post(
      path,
      { ...body, generation: claim.generation + 1 },
      stack.mailboxAdmin(key()),
    );
    expect(wrongFence.body['code']).toBe('version_conflict');
    const resolved = await stack.post(path, body, stack.mailboxAdmin(key()));
    expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
    expect(resolved.body['balance']).toMatchObject({
      spent: '0.000000000000',
      outstanding: '0.000000000000',
      available: '1.000000000000',
    });
    expect((await stack.post(path, body, stack.mailboxAdmin(key()))).body).toEqual(resolved.body);
    const changedReason = await stack.post(
      path,
      { ...body, expectedReasonSha256: '3'.repeat(64) },
      stack.mailboxAdmin(key()),
    );
    expect(changedReason.body['code']).toBe('version_conflict');
    const marker = await stack.ownerQuery(
      `SELECT encode(reason_sha256,'hex') AS reason FROM core.model_call_uncertainties
       WHERE tenant_id=$1::uuid AND run_id=$2::uuid AND call_id=$3::uuid`,
      [stack.ids.tenantA, accepted.query.body['runId'], callId],
    );
    expect(marker.rows[0]?.['reason']).toBe(body.expectedReasonSha256);
  }, 180000);
});
