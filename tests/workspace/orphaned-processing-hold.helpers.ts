import { createHash, randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';

type Fixture = ReturnType<typeof processingFixture>;
export interface OrphanSeed {
  request: Record<string, unknown>;
  body: Awaited<ReturnType<Fixture['admission']>>;
  processingId: string;
  workId: string;
  runId: string;
  executionId: string;
  attemptId: string;
  poolId: string;
  job: Record<string, unknown>;
}

export async function orphanSeed(
  stack: GovernanceStack,
  fixture: Fixture,
  reviewed = false,
): Promise<OrphanSeed> {
  const key = 'orphan-' + randomUUID();
  const body = await fixture.admission(key);
  const response = await stack.post(
    '/v1/processing-items/admit',
    {
      ...body,
      intake: {
        ...body.intake,
        ...(reviewed ? { sourceMetadata: { reviewId: randomUUID() } } : {}),
      },
    },
    stack.ada(key),
  );
  expect(response.status, JSON.stringify(response.body)).toBe(202);
  const admitted = { body, item: response.body };
  const active = await fixture.claim(admitted.item, 'claim-' + randomUUID());
  const execution = await stack.post(
    `/v1/worker/attempts/${active.attemptId}/executions`,
    { generation: active.generation },
    stack.workerAttempt(active.token, randomUUID()),
  );
  expect(execution.status, JSON.stringify(execution.body)).toBe(201);
  const row = (
    await stack.ownerQuery(
      `SELECT p.version,p.processing_id,p.run_id,p.work_item_id,
    p.dispatch_id,a.attempt_id,a.version AS attempt_version,a.pgboss_job_id,a.pgboss_retry_count,
    a.lease_expires_at::text,r.pool_id,to_jsonb(j) AS job FROM core.processing_items p
    JOIN core.work_items w USING(tenant_id,work_item_id)
    JOIN core.work_attempts a ON a.tenant_id=w.tenant_id AND a.attempt_id=w.current_attempt_id
    JOIN core.runs r ON r.tenant_id=p.tenant_id AND r.run_id=p.run_id
    JOIN pgboss.job j ON j.id=a.pgboss_job_id WHERE p.processing_id=$1`,
      [admitted.item['processingId']],
    )
  ).rows[0] as Record<string, unknown>;
  expect(row['lease_expires_at']).toBe('infinity');
  await stack.queueFixtureQuery('DELETE FROM pgboss.job WHERE id=$1', [row['pgboss_job_id']]);
  return {
    request: {
      processingId: row['processing_id'],
      expectedVersion: row['version'],
      installationId: stack.ids.installationA,
      attemptId: row['attempt_id'],
      expectedAttemptVersion: Number(row['attempt_version']),
      dispatchId: row['dispatch_id'],
      jobId: row['pgboss_job_id'],
      deliveryGeneration: row['pgboss_retry_count'],
      reasonCode: 'operator_verified_missing_delivery',
    },
    body: admitted.body,
    processingId: String(row['processing_id']),
    workId: String(row['work_item_id']),
    runId: String(row['run_id']),
    attemptId: String(row['attempt_id']),
    poolId: String(row['pool_id']),
    executionId: String(execution.body['executionId']),
    job: row['job'] as Record<string, unknown>,
  };
}

export async function retainSeeds(stack: GovernanceStack, pool: string): Promise<void> {
  await stack.ownerQuery(
    "UPDATE core.agent_deployments SET status='retained' WHERE installation_id=$1",
    [stack.ids.installationA],
  );
  await stack.ownerQuery(
    "UPDATE core.agent_installations SET status='retained' WHERE installation_id=$1",
    [stack.ids.installationA],
  );
  await stack.ownerQuery("UPDATE core.pool_workers SET status='disabled' WHERE pool_id=$1", [pool]);
}

export async function hold(
  stack: GovernanceStack,
  seed: OrphanSeed,
  key = randomUUID(),
  patch: Record<string, unknown> = {},
): ReturnType<GovernanceStack['coordinatorQuery']> {
  return stack.coordinatorQuery(
    'SELECT core.cmd_hold_orphaned_processing($1::uuid,$2::jsonb,$3) AS result',
    [stack.ids.tenantA, { ...seed.request, ...patch }, key],
  );
}

export async function state(
  stack: GovernanceStack,
  seed: OrphanSeed,
): Promise<Record<string, unknown>> {
  return (
    await stack.ownerQuery(
      `SELECT p.state,p.version,p.reason_code,p.attempts,
    w.lifecycle AS work,w.current_attempt_id,r.lifecycle AS run,d.lifecycle AS dispatch,
    a.lifecycle AS attempt,e.lifecycle AS execution FROM core.processing_items p
    JOIN core.work_items w USING(tenant_id,work_item_id)
    JOIN core.runs r ON r.tenant_id=p.tenant_id AND r.run_id=p.run_id
    JOIN core.queue_dispatches d ON d.tenant_id=p.tenant_id AND d.dispatch_id=p.dispatch_id
    JOIN core.work_attempts a ON a.attempt_id=$2 JOIN core.executions e ON e.execution_id=$3
    WHERE p.processing_id=$1`,
      [seed.processingId, seed.attemptId, seed.executionId],
    )
  ).rows[0] as Record<string, unknown>;
}

export async function financialPins(stack: GovernanceStack, seed: OrphanSeed): Promise<string> {
  // Same PDF, separate processing identity and work lineage; none of its unknown
  // financial outcomes may be changed by recovery of the old run.
  const admission = {
    ...seed.body,
    namespace: 'invoice:newer-financial',
    intake: { ...seed.body.intake, externalEventId: 'newer-' + randomUUID() },
  };
  const newer = await stack.post('/v1/processing-items/admit', admission, stack.ada(randomUUID()));
  expect(newer.status, JSON.stringify(newer.body)).toBe(202);
  const active = await processingFixture(stack).claim(newer.body, randomUUID());
  const execution = await stack.post(
    `/v1/worker/attempts/${active.attemptId}/executions`,
    { generation: active.generation },
    stack.workerAttempt(active.token, randomUUID()),
  );
  expect(execution.status).toBe(201);
  const actions = [randomUUID(), randomUUID()];
  for (const [index, actionId] of actions.entries()) {
    await stack.ownerQuery(
      "INSERT INTO core.objects(tenant_id,object_id,type_key,type_version) VALUES($1,$2,'action',1)",
      [stack.ids.tenantA, actionId],
    );
    await stack.ownerQuery(
      `INSERT INTO core.actions(tenant_id,action_id,provider,credential_account,
      operation,idempotency_key,principal_id,input_sha256,lifecycle,execution_id,review_reason)
      VALUES($1,$2,'lexware','fixture-finance','voucher_ingestion',$2::uuid::text,$3,decode($4,'hex'),$5,$6,$7)`,
      [
        stack.ids.tenantA,
        actionId,
        stack.ids.ada,
        createHash('sha256').update(actionId).digest('hex'),
        index === 0 ? 'review_required' : 'succeeded',
        index === 0 ? execution.body['executionId'] : null,
        index === 0 ? 'reconciliation_retry_exhausted' : null,
      ],
    );
    const attemptId = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.action_attempts(tenant_id,attempt_id,action_id,kind,
      generation,lifecycle,outcome,completed_at) VALUES($1,$2,$3,'dispatch',1,'failed','unknown',core.now())`,
      [stack.ids.tenantA, attemptId, actionId],
    );
    if (index === 1)
      await stack.ownerQuery(
        `INSERT INTO core.provider_resource_ownership
      VALUES($1,$2,$3,$4,true)`,
        ['fixture-preserved-quarantine', stack.ids.tenantA, actionId, attemptId],
      );
  }
  await stack.ownerQuery(
    `UPDATE core.processing_items SET state='review_required',
    reason_code='action_reconciliation_retry_exhausted',awaited_action_id=$2 WHERE processing_id=$1`,
    [newer.body['processingId'], actions[0]],
  );
  return String(newer.body['processingId']);
}

export async function protectedSnapshot(stack: GovernanceStack, newer: string): Promise<unknown> {
  const tables = [
    'actions',
    'action_attempts',
    'action_evidence_artifacts',
    'provider_dispatch_authorities',
    'provider_resource_ownership',
    'agent_installations',
    'agent_deployments',
    'pool_workers',
  ];
  const fields = tables.map(
    (name) =>
      `'${name}',(SELECT encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text),'[]'::jsonb)::text,'UTF8')),'hex') FROM core.${name} x)`,
  );
  return (
    await stack.ownerQuery(
      `SELECT jsonb_build_object(${fields.join(',')},
    'newer',(SELECT to_jsonb(p) FROM core.processing_items p WHERE processing_id=$1),
    'jobs',(SELECT count(*) FROM pgboss.job WHERE name LIKE 'agentdb.work.%' OR name LIKE 'agentdb.action.%'),
    'dispatches',(SELECT count(*) FROM core.queue_dispatches)) AS result`,
      [newer],
    )
  ).rows[0]['result'];
}

export async function restoreJob(stack: GovernanceStack, seed: OrphanSeed): Promise<void> {
  await stack.queueFixtureQuery(
    'INSERT INTO pgboss.job SELECT * FROM jsonb_populate_record(NULL::pgboss.job,$1::jsonb)',
    [seed.job],
  );
}
