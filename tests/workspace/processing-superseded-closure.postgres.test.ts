import './existing-postgres.setup.ts';
import { inactiveAttemptClosureCases } from './superseded-inactive-attempts.case.ts';
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';

const CLOSE =
  'SELECT core.cmd_close_superseded_processing($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5) AS result';

type Item = Record<string, unknown>;

describe('closing superseded processing of a retained installation', () => {
  let stack: ClaimMaterializationStack;
  let fixture: ReturnType<typeof processingFixture>;
  let tenantId: string;
  let installation: string;
  let successorInstallation: string;
  inactiveAttemptClosureCases({
    stack: () => stack,
    fixture: () => fixture,
    tenant: () => tenantId,
    installation: () => installation,
    oldItem,
    completedTwin,
    setInstallationStatus,
  });

  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-superseded-closure',
      port: process.env['AGENTDB_TEST_EXISTING_POSTGRES'] === '1' ? 55524 : 55533,
      adminPort: 18183,
    });
    fixture = processingFixture(stack);
    tenantId = stack.ids['tenantA']!;
    installation = stack.ids['installationA']!;
    // A second installation row of the same definition stands for the successor route.
    // Only its identity is needed: the command compares installations, not workers.
    const route = (
      await stack.ownerQuery(
        `SELECT definition_id,version_id,agent_principal_id,executable_sha256,manifest_sha256
           FROM core.agent_installations WHERE installation_id=$1::uuid`,
        [installation],
      )
    ).rows[0]!;
    successorInstallation = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.objects (tenant_id, object_id, type_key, type_version)
       VALUES ($1::uuid, $2::uuid, 'installation', 1)`,
      [tenantId, successorInstallation],
    );
    await stack.ownerQuery(
      `INSERT INTO core.agent_installations (tenant_id, installation_id, definition_id, version_id,
         agent_principal_id, status, executable_sha256, manifest_sha256)
       VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,'retained',$6,$7)`,
      [
        tenantId,
        successorInstallation,
        route['definition_id'],
        route['version_id'],
        route['agent_principal_id'],
        route['executable_sha256'],
        route['manifest_sha256'],
      ],
    );
  }, 240_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  async function refused(promise: Promise<unknown>, detail: RegExp) {
    const error = await promise.then(
      () => undefined,
      (caught: unknown) => caught as { message?: string; detail?: string },
    );
    expect(error, 'closure must be refused').toBeDefined();
    expect(error?.message).toBe('invalid_transition');
    expect(error?.detail).toMatch(detail);
  }

  async function snapshot(processingId: unknown) {
    const row = await stack.ownerQuery(
      `SELECT p.state,p.reason_code,w.lifecycle AS work,w.settlement_kind,r.lifecycle AS run,
              d.lifecycle AS dispatch,j.state::text AS job
         FROM core.processing_items p
         JOIN core.work_items w ON w.tenant_id=p.tenant_id AND w.work_item_id=p.work_item_id
         JOIN core.runs r ON r.tenant_id=p.tenant_id AND r.run_id=p.run_id
         LEFT JOIN core.queue_dispatches d ON d.tenant_id=p.tenant_id AND d.dispatch_id=p.dispatch_id
         LEFT JOIN pgboss.job j ON j.id=d.pgboss_job_id
        WHERE p.processing_id=$1::uuid`,
      [processingId],
    );
    return row.rows[0]!;
  }

  /** Admit the given content as a new intake event (unique per call) in a namespace. */
  async function admitContent(content: string, namespace: string): Promise<Item> {
    const body = await fixture.admission(content + '#' + randomUUID());
    const source = await stack.post(
      '/v1/artifact-uploads',
      {
        mediaType: 'text/plain',
        classification: 'internal',
        sha256: createHash('sha256').update(content, 'utf8').digest('hex'),
        byteLength: Buffer.byteLength(content),
      },
      stack.ada('src-alloc-' + randomUUID()),
    );
    expect(source.status, JSON.stringify(source.body)).toBe(201);
    await stack.putContent(
      `/v1/artifact-uploads/${String(source.body['uploadId'])}/content`,
      content,
      stack.ada('src-up-' + randomUUID()),
    );
    const finalized = await stack.post(
      `/v1/artifact-uploads/${String(source.body['uploadId'])}/finalize`,
      {
        sha256: createHash('sha256').update(content, 'utf8').digest('hex'),
        byteLength: Buffer.byteLength(content),
      },
      stack.ada('src-fin-' + randomUUID()),
    );
    expect(finalized.status, JSON.stringify(finalized.body)).toBe(200);
    const sha256 = createHash('sha256').update(content, 'utf8').digest('hex');
    const artifactId = String(finalized.body['artifactId']);
    const request = {
      ...body,
      namespace,
      sourceArtifactId: artifactId,
      contentSha256: sha256,
      inputAttachments: [
        {
          artifactId,
          sha256,
          byteLength: Buffer.byteLength(content),
          mediaType: String(finalized.body['mediaType'] ?? 'text/plain'),
        },
      ],
    };
    const admitted = await stack.post(
      '/v1/processing-items/admit',
      request,
      stack.ada('admit-' + randomUUID()),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    await stack.publishPending();
    return admitted.body;
  }

  /** The completed item of another installation that already handled the same content. */
  async function completedTwin(content: string, namespace: string): Promise<Item> {
    const admitted = await admitContent(content, namespace);
    const done = await fixture.outcome(admitted, 'completed', 'twin-' + randomUUID());
    // Model that it was processed under the successor installation.
    await stack
      .ownerQuery(
        `UPDATE core.runs SET installation_id=$2::uuid
        WHERE run_id=(SELECT run_id FROM core.processing_items WHERE processing_id=$1::uuid)`,
        [done.item['processingId'], successorInstallation],
      )
      .catch(async () => {
        // Run route pins are immutable; record the successor through the pin guard bypass
        // reserved for test fixtures instead.
        await stack.ownerQuery('ALTER TABLE core.runs DISABLE TRIGGER run_route_pin_update');
        try {
          await stack.ownerQuery(
            `UPDATE core.runs SET installation_id=$2::uuid
            WHERE run_id=(SELECT run_id FROM core.processing_items WHERE processing_id=$1::uuid)`,
            [done.item['processingId'], successorInstallation],
          );
        } finally {
          await stack.ownerQuery('ALTER TABLE core.runs ENABLE TRIGGER run_route_pin_update');
        }
      });
    return done.item;
  }

  async function oldItem(content: string, namespace: string): Promise<Item> {
    return admitContent(content, namespace);
  }

  async function setInstallationStatus(status: 'active' | 'retained') {
    await stack
      .ownerQuery(`UPDATE core.agent_installations SET status=$2 WHERE installation_id=$1::uuid`, [
        installation,
        status,
      ])
      .catch(async () => {
        await stack.ownerQuery(
          'ALTER TABLE core.agent_installations DISABLE TRIGGER installation_cohort_update',
        );
        try {
          await stack.ownerQuery(
            `UPDATE core.agent_installations SET status=$2 WHERE installation_id=$1::uuid`,
            [installation, status],
          );
        } finally {
          await stack.ownerQuery(
            'ALTER TABLE core.agent_installations ENABLE TRIGGER installation_cohort_update',
          );
        }
      });
  }

  it('closes a queued item only for a retained installation with a completed twin', async () => {
    const content = 'superseded-queued-' + randomUUID();
    const original = await oldItem(content, 'invoice:old-route');
    expect(await snapshot(original['processingId'])).toMatchObject({
      state: 'queued',
      job: 'created',
    });

    // Admissions need an active route, so create both completed twins first.
    const unrelated = await completedTwin('unrelated-' + randomUUID(), 'invoice:new-route');
    const twin = await completedTwin(content, 'invoice:new-route');

    // The installation must be retained.
    await refused(
      stack.coordinatorQuery(CLOSE, [
        tenantId,
        original['processingId'],
        twin['processingId'],
        installation,
        'test',
      ]),
      /retained installation required/,
    );
    await setInstallationStatus('retained');

    // A completed item of a different content never supersedes.
    await refused(
      stack.coordinatorQuery(CLOSE, [
        tenantId,
        original['processingId'],
        unrelated['processingId'],
        installation,
        'test',
      ]),
      /completed superseding processing required/,
    );

    // The stated installation must own the run.
    await refused(
      stack.coordinatorQuery(CLOSE, [
        tenantId,
        original['processingId'],
        twin['processingId'],
        successorInstallation,
        'test',
      ]),
      /retained installation required/,
    );

    const closed = await stack.coordinatorQuery(CLOSE, [
      tenantId,
      original['processingId'],
      twin['processingId'],
      installation,
      'already completed by successor',
    ]);
    expect(closed.rows[0]?.['result']).toMatchObject({
      processingId: original['processingId'],
      state: 'completed',
      reasonCode: 'superseded_by_processing',
      closedActions: [],
    });
    expect(await snapshot(original['processingId'])).toMatchObject({
      state: 'completed',
      reason_code: 'superseded_by_processing',
      work: 'settled',
      settlement_kind: 'superseded',
      run: 'cancelled',
      dispatch: 'settled',
      job: 'cancelled',
    });

    const events = await stack.ownerQuery(
      `SELECT payload FROM core.events
        WHERE type_key='processing.superseded' AND payload->'current'->>'processingId'=$1`,
      [original['processingId']],
    );
    expect(events.rows).toHaveLength(1);
    expect(events.rows[0]?.['payload']).toMatchObject({
      previous: { state: 'queued', processingId: original['processingId'] },
      current: { state: 'completed', reasonCode: 'superseded_by_processing' },
      supersedingProcessingId: twin['processingId'],
      supersedingInstallationId: successorInstallation,
      reason: 'already completed by successor',
    });

    // Repeating is a no-op without a second audit event.
    const replay = await stack.coordinatorQuery(CLOSE, [
      tenantId,
      original['processingId'],
      twin['processingId'],
      installation,
      'already completed by successor',
    ]);
    expect(replay.rows[0]?.['result']).toMatchObject({ state: 'completed' });
    const count = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.events
        WHERE type_key='processing.superseded' AND payload->'current'->>'processingId'=$1`,
      [original['processingId']],
    );
    expect(count.rows[0]?.['n']).toBe(1);

    // A naturally completed item is never relabelled.
    await refused(
      stack.coordinatorQuery(CLOSE, [
        tenantId,
        twin['processingId'],
        original['processingId'],
        successorInstallation,
        'test',
      ]),
      /already completed|retained installation required/,
    );
    await setInstallationStatus('active');
  }, 180_000);

  it('refuses an active attempt or an unsettled action, and closes a review item', async () => {
    const content = 'superseded-review-' + randomUUID();
    await setInstallationStatus('active');
    const original = await oldItem(content, 'invoice:old-route');
    const reviewed = await fixture.outcome(original, 'review_required', 'review-' + randomUUID());
    expect(reviewed.item['state']).toBe('review_required');
    const twin = await completedTwin(content, 'invoice:new-route');

    const work = (
      await stack.ownerQuery(
        `SELECT tenant_id,work_item_id,dispatch_id FROM core.processing_items WHERE processing_id=$1::uuid`,
        [original['processingId']],
      )
    ).rows[0]!;

    // An active work attempt blocks closure.
    const activeAttempt = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.work_attempts(tenant_id,attempt_id,work_item_id,dispatch_id,worker_principal_id,
         generation,token_hash,lease_expires_at,lifecycle)
       VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,99,sha256('t'::bytea),now()+interval '1 hour','active')`,
      [
        work['tenant_id'],
        activeAttempt,
        work['work_item_id'],
        work['dispatch_id'],
        stack.ids['worker1'],
      ],
    );
    // A retained cohort admits no new claims, so the attempt above predates retention.
    await setInstallationStatus('retained');
    await refused(
      stack.coordinatorQuery(CLOSE, [
        tenantId,
        original['processingId'],
        twin['processingId'],
        installation,
        'test',
      ]),
      /active processing attempt/,
    );
    await stack.ownerQuery(
      `UPDATE core.work_attempts SET lifecycle='failed' WHERE attempt_id=$1::uuid`,
      [activeAttempt],
    );

    const closed = await stack.coordinatorQuery(CLOSE, [
      tenantId,
      original['processingId'],
      twin['processingId'],
      installation,
      'review item superseded',
    ]);
    expect(closed.rows[0]?.['result']).toMatchObject({
      state: 'completed',
      reasonCode: 'superseded_by_processing',
    });
    const events = await stack.ownerQuery(
      `SELECT payload->'previous'->>'state' AS previous, payload->'previous'->>'reasonCode' AS reason
         FROM core.events
        WHERE type_key='processing.superseded' AND payload->'current'->>'processingId'=$1`,
      [original['processingId']],
    );
    expect(events.rows).toEqual([{ previous: 'review_required', reason: 'test_outcome' }]);
    await setInstallationStatus('active');
  }, 180_000);

  it('cancels a review-held action, but refuses one that still holds a provider resource', async () => {
    const content = 'superseded-action-' + randomUUID();
    await setInstallationStatus('active');
    const original = await oldItem(content, 'invoice:old-route');
    const reviewed = await fixture.outcome(original, 'review_required', 'action-' + randomUUID());
    expect(reviewed.item['state']).toBe('review_required');
    const twin = await completedTwin(content, 'invoice:new-route');
    await setInstallationStatus('retained');

    const work = (
      await stack.ownerQuery(
        `SELECT tenant_id,work_item_id FROM core.processing_items WHERE processing_id=$1::uuid`,
        [original['processingId']],
      )
    ).rows[0]!;
    // An exhausted, uncertain upload action left waiting in review (fixture rows).
    const actionId = randomUUID();
    await stack
      .ownerQuery(
        `INSERT INTO core.objects (tenant_id, object_id, type_key, type_version)
       VALUES ($1::uuid, $2::uuid, 'action', 1) ON CONFLICT DO NOTHING`,
        [work['tenant_id'], actionId],
      )
      .catch(() => undefined);
    await stack.ownerQuery(
      `INSERT INTO core.actions(tenant_id,action_id,lifecycle,provider,credential_account,operation,
         idempotency_key,principal_id,input_sha256,review_reason)
       VALUES($1::uuid,$2::uuid,'review_required','fixture','fixture-account','voucher_ingestion',
         $3,$4::uuid,sha256('a'::bytea),'reconciliation_retry_exhausted')`,
      [work['tenant_id'], actionId, 'fixture-' + actionId, stack.ids['agent']],
    );
    await stack.ownerQuery(
      `INSERT INTO core.action_work_bindings(tenant_id,action_id,work_item_id) VALUES($1::uuid,$2::uuid,$3::uuid)`,
      [work['tenant_id'], actionId, work['work_item_id']],
    );

    // While the action still owns a provider resource the closure is refused.
    const attemptId = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.action_attempts(tenant_id,attempt_id,action_id,kind,generation,lifecycle,outcome,completed_at)
       VALUES($1::uuid,$2::uuid,$3::uuid,'dispatch',1,'failed','unknown',now())`,
      [work['tenant_id'], attemptId, actionId],
    );
    await stack.ownerQuery(
      `INSERT INTO core.provider_resource_ownership(resource_key,tenant_id,action_id,attempt_id,quarantined)
       VALUES($1,$2::uuid,$3::uuid,$4::uuid,true)`,
      ['fixture-account:' + actionId, work['tenant_id'], actionId, attemptId],
    );
    await refused(
      stack.coordinatorQuery(CLOSE, [
        tenantId,
        original['processingId'],
        twin['processingId'],
        installation,
        'test',
      ]),
      /unsettled action/,
    );
    await stack.ownerQuery(
      `DELETE FROM core.provider_resource_ownership WHERE action_id=$1::uuid`,
      [actionId],
    );

    const closed = await stack.coordinatorQuery(CLOSE, [
      tenantId,
      original['processingId'],
      twin['processingId'],
      installation,
      'uncertain upload superseded by verified booking',
    ]);
    expect(closed.rows[0]?.['result']).toMatchObject({
      state: 'completed',
      reasonCode: 'superseded_by_processing',
      closedActions: [actionId],
    });
    const action = await stack.ownerQuery(
      `SELECT lifecycle,review_reason FROM core.actions WHERE action_id=$1::uuid`,
      [actionId],
    );
    expect(action.rows[0]).toEqual({
      lifecycle: 'cancelled',
      review_reason: 'superseded_by_processing',
    });
    const events = await stack.ownerQuery(
      `SELECT payload FROM core.events WHERE type_key='action.superseded' AND payload->>'actionId'=$1`,
      [actionId],
    );
    expect(events.rows).toHaveLength(1);
    expect(events.rows[0]?.['payload']).toMatchObject({
      previousLifecycle: 'review_required',
      previousReviewReason: 'reconciliation_retry_exhausted',
      processingId: original['processingId'],
      supersedingProcessingId: twin['processingId'],
    });
    await setInstallationStatus('active');
  }, 180_000);

  it('is reserved for the platform host role', async () => {
    const grants = await stack.ownerQuery(
      `SELECT has_function_privilege('agentdb_api',
                'core.cmd_close_superseded_processing(uuid,uuid,uuid,uuid,text)','EXECUTE') AS api,
              has_function_privilege('agentdb_queue_api',
                'core.cmd_close_superseded_processing(uuid,uuid,uuid,uuid,text)','EXECUTE') AS queue,
              has_function_privilege('agentdb_coordinator',
                'core.cmd_close_superseded_processing(uuid,uuid,uuid,uuid,text)','EXECUTE') AS host`,
    );
    expect(grants.rows[0]).toEqual({ api: false, queue: false, host: true });
  });
});
