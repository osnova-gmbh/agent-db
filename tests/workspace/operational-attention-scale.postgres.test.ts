import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { processingFixture } from './durable-processing.helpers.ts';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';

let stack: GovernanceStack;
let route: Record<string, unknown>;
const source = 'gmail:' + 'd'.repeat(64);

async function observe(key: string) {
  const result = await stack.post('/v1/operational-attention/observe', route, stack.cam(key));
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body;
}

describe('operational attention ignores settled history but preserves recovery', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('attention_scale', 18873);
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability) VALUES($1,gen_random_uuid(),$2,'discovery.scan')",
      [stack.ids.tenantA, stack.ids.ada],
    );
    const registered = await stack.post(
      '/v1/mailbox-sources',
      {
        source,
        namespace: 'invoice:test-account',
        checkpointKey: 'attention-scale',
        scannerPrincipalId: stack.ids.ada,
      },
      stack.mailboxAdmin('attention-scale-register'),
    );
    expect(registered.status, JSON.stringify(registered.body)).toBe(201);
    route = {
      namespace: 'invoice:test-account',
      installationId: stack.ids.installationA,
      sourceId: registered.body['sourceId'],
      configurationSha256: 'a'.repeat(64),
      scanGeneration: 1,
    };
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,'operational.attention.observe',$3)",
      [stack.ids.tenantA, stack.ids.cam, route],
    );
  }, 240000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);

  it('observes a new failure and one recovery despite over 20,000 completed records', async () => {
    const admitted = await processingFixture(stack).admit('attention-scale-' + randomUUID());
    await stack.ownerQuery(
      `WITH template AS (
      SELECT * FROM core.processing_items WHERE processing_id=$1
    ), ids AS (SELECT gen_random_uuid() AS id FROM generate_series(1,20001)),
    created_work AS (INSERT INTO core.work_items
      (tenant_id,work_item_id,parent_shape,run_id,lifecycle,root_work_item_id,settlement_kind)
      SELECT t.tenant_id,ids.id,'run',t.run_id,'settled',ids.id,'succeeded'
      FROM template t CROSS JOIN ids RETURNING tenant_id,work_item_id)
    INSERT INTO core.processing_items(tenant_id,namespace,content_sha256,configuration_sha256,
      source_artifact_id,intake_id,run_id,work_item_id,dispatch_id,state)
    SELECT t.tenant_id,t.namespace,sha256(convert_to(w.work_item_id::text,'UTF8')),
      t.configuration_sha256,t.source_artifact_id,t.intake_id,t.run_id,w.work_item_id,
      t.dispatch_id,'completed' FROM template t JOIN created_work w USING(tenant_id)`,
      [admitted.item['processingId']],
    );
    expect((await observe('scale-healthy'))['observedRecords']).toBe(0);
    await stack.ownerQuery(
      "UPDATE core.processing_items SET state='review_required',version=version+1 WHERE processing_id=$1",
      [admitted.item['processingId']],
    );
    expect(await observe('scale-failure')).toMatchObject({
      observedRecords: 1,
      transitionsCreated: 1,
    });
    await stack.ownerQuery(
      "UPDATE core.processing_items SET state='completed',version=version+1 WHERE processing_id=$1",
      [admitted.item['processingId']],
    );
    expect(await observe('scale-recovery')).toMatchObject({
      observedRecords: 1,
      transitionsCreated: 1,
    });
    expect(await observe('scale-settled')).toMatchObject({
      observedRecords: 0,
      transitionsCreated: 0,
    });
    const events = await stack.ownerQuery(
      `SELECT payload FROM core.events
      WHERE type_key='operational.attention.transition' AND payload->>'recordKey'=$1
      ORDER BY accepted_at,event_id`,
      ['processing:' + String(admitted.item['processingId'])],
    );
    expect(events.rows).toHaveLength(2);
    const [failure, recovery] = events.rows.map((row) => row['payload'] as Record<string, unknown>);
    expect(failure!['transitionKind']).toBe('failure');
    expect(recovery!['transitionKind']).toBe('recovery');
    expect(recovery!['incidentAnchor']).toBe(failure!['incidentAnchor']);
  }, 30000);

  it('retains checkpoint and attachment recoveries after their alert predicate clears', async () => {
    const job = randomUUID();
    const checkpoint = {
      namespace: route['namespace'],
      key: 'mail-triage:scale',
      state: {
        source,
        scan_generation: 1,
        decision: {
          outcome: 'review',
          reason_code: 'ambiguous_invoice',
          policy_revision: 'a'.repeat(64),
          input_sha256: 'b'.repeat(64),
        },
      },
    };
    const saved = await stack.post(
      '/v1/discovery-checkpoints',
      { ...checkpoint, expectedVersion: 0 },
      stack.ada('scale-review'),
    );
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    await stack.ownerQuery(
      `INSERT INTO core.mailbox_attachment_jobs
      (tenant_id,source_id,event_id,message_id,attachment_ref,job_id)
      VALUES($1,$2,$3,'scale-message','scale-attachment',$4)`,
      [stack.ids.tenantA, route['sourceId'], 'c'.repeat(64), job],
    );
    expect(await observe('scale-secondary-failures')).toMatchObject({
      observedRecords: 2,
      transitionsCreated: 2,
    });
    const resolved = await stack.post(
      '/v1/discovery-checkpoints',
      {
        ...checkpoint,
        expectedVersion: 1,
        state: {
          ...checkpoint.state,
          decision: { ...checkpoint.state.decision, outcome: 'process' },
        },
      },
      stack.ada('scale-review-resolved'),
    );
    expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
    await stack.ownerQuery(
      `WITH actor AS MATERIALIZED (SELECT core.begin_request('tenant',$1::uuid,$3::uuid,
        gen_random_uuid(),gen_random_uuid(),NULL))
      INSERT INTO core.mailbox_delivery_results
      (tenant_id,source_id,principal_id,kind,request_key,request_hash,job_id,result)
      SELECT $1,$2,$3,'attachment','scale-settle',decode($4,'hex'),$5,'{}' FROM actor`,
      [stack.ids.tenantA, route['sourceId'], stack.ids.ada, 'b'.repeat(64), job],
    );
    expect(await observe('scale-secondary-recoveries')).toMatchObject({
      observedRecords: 2,
      transitionsCreated: 2,
    });
    expect(await observe('scale-secondary-settled')).toMatchObject({
      observedRecords: 0,
      transitionsCreated: 0,
    });
  });
});
