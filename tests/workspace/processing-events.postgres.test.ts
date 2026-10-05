import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { claimDispatch } from './work-lineage-settlement-kind.helpers.ts';

describe('canonical invoice stage and discovery events', () => {
  let stack: GovernanceStack;
  let fixture: ReturnType<typeof processingFixture>;
  beforeAll(async () => {
    stack = await startGovernanceStack('events', 18269);
    fixture = processingFixture(stack);
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  async function activeExecution() {
    const admitted = await fixture.admit('events-' + randomUUID());
    const claim = await claimDispatch(
      stack,
      String(admitted.item['dispatchId']),
      'claim-' + randomUUID(),
    );
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    // This suite exercises the HTTP/database event boundary. Release compatibility
    // remains covered by claim-materialization/Runtime integration suites.
    const active = {
      token: String(claim.body['token']),
      attemptId: String(claim.body['attemptId']),
      runId: String(claim.body['runId']),
      generation: Number(claim.body['generation']),
    };
    const execution = await stack.post(
      `/v1/worker/attempts/${active.attemptId}/executions`,
      { generation: active.generation },
      stack.workerAttempt(active.token, 'execute-' + randomUUID()),
    );
    expect(execution.status, JSON.stringify(execution.body)).toBe(201);
    return { ...admitted, active, executionId: String(execution.body['executionId']) };
  }

  it('replays one event after response loss and commits authority-derived work attribution', async () => {
    const work = await activeExecution();
    const path = `/v1/worker/executions/${work.executionId}/processing-events`;
    const body = {
      generation: work.active.generation,
      stageKey: 'invoice.extract',
      stageOrder: 1,
      status: 'completed',
      details: { pageCount: 2, attempt: 1 },
      evidence: work.body.inputAttachments,
    };
    const first = await stack.post(
      path,
      body,
      stack.workerAttempt(work.active.token, 'first-event'),
    );
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const replay = await stack.post(
      path,
      body,
      stack.workerAttempt(work.active.token, 'lost-response-replay'),
    );
    expect(replay.status, JSON.stringify(replay.body)).toBe(201);
    expect(replay.body).toEqual({ ...first.body, replayed: true });
    const changed = await stack.post(
      path,
      { ...body, details: { pageCount: 3 } },
      stack.workerAttempt(work.active.token, 'conflicting-event'),
    );
    expect(changed.status).toBe(409);
    const events = await stack.ownerQuery(
      `SELECT e.* FROM core.events e WHERE e.type_key='processing.stage'
      AND e.payload->>'executionId'=$1`,
      [work.executionId],
    );
    expect(events.rows).toHaveLength(1);
    expect(events.rows[0]['payload']).toMatchObject({
      executionId: work.executionId,
      attemptId: work.active.attemptId,
      runId: work.active.runId,
      installationId: stack.ids.installationA,
      processingId: work.item['processingId'],
      configurationSha256: 'a'.repeat(64),
      details: { pageCount: 2, attempt: 1 },
    });
    expect(events.rows[0]['actor_principal_id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.stringify(events.rows)).not.toContain('events-');
    await expect(
      stack.ownerQuery('DELETE FROM core.processing_stage_events WHERE execution_id=$1', [
        work.executionId,
      ]),
    ).rejects.toThrow();
  });

  it('rejects stale generation, another attempt and unrelated evidence without events', async () => {
    const work = await activeExecution();
    const other = await activeExecution();
    const path = `/v1/worker/executions/${work.executionId}/processing-events`;
    const body = {
      generation: work.active.generation,
      stageKey: 'invoice.match',
      stageOrder: 2,
      status: 'completed',
    };
    const stale = await stack.post(
      path,
      { ...body, generation: work.active.generation + 1 },
      stack.workerAttempt(work.active.token, 'stale-event'),
    );
    expect(stale.status).toBe(409);
    const forged = await stack.post(
      path,
      body,
      stack.workerAttempt(other.active.token, 'other-attempt'),
    );
    expect(forged.status).toBe(401);
    const unrelated = await finalizeArtifactViaApi(
      stack,
      'private-unrelated',
      'unrelated-' + randomUUID(),
    );
    const badEvidence = await stack.post(
      path,
      {
        ...body,
        evidence: [
          {
            artifactId: unrelated.artifactId,
            sha256: unrelated.sha256,
            byteLength: unrelated.byteLength,
            mediaType: unrelated.mediaType,
          },
        ],
      },
      stack.workerAttempt(work.active.token, 'unrelated-event'),
    );
    expect(badEvidence.status).toBe(404);
    const count = await stack.ownerQuery(
      "SELECT count(*)::int n FROM core.events WHERE type_key='processing.stage' AND payload->>'executionId'=$1",
      [work.executionId],
    );
    expect(count.rows[0]['n']).toBe(0);
  });

  it('retains failed repair and match/hold stages without granting financial success', async () => {
    const work = await activeExecution();
    const path = `/v1/worker/executions/${work.executionId}/processing-events`;
    const stages = [
      {
        stageKey: 'invoice.interpretation_attempt',
        stageOrder: 1,
        status: 'failed',
        reasonCode: 'malformed_output',
        details: { attempt: 1, failureCode: 'malformed_output' },
      },
      {
        stageKey: 'invoice.interpretation_attempt',
        stageOrder: 2,
        status: 'completed',
        details: { attempt: 2 },
      },
      {
        stageKey: 'outcome.classify',
        stageOrder: 3,
        status: 'completed',
        details: { outcome: 'unmatched', candidateCount: 0 },
      },
      {
        stageKey: 'outcome.classify',
        stageOrder: 4,
        status: 'completed',
        details: { outcome: 'ambiguous', candidateCount: 2, margin: '0' },
      },
      {
        stageKey: 'outcome.classify',
        stageOrder: 5,
        status: 'completed',
        details: { outcome: 'matched', candidateCount: 1, margin: '1' },
      },
    ];
    for (const stage of stages) {
      const result = await stack.post(
        path,
        { ...stage, generation: work.active.generation },
        stack.workerAttempt(work.active.token, 'decision-' + stage.stageOrder),
      );
      expect(result.status, JSON.stringify(result.body)).toBe(201);
    }
    const rows = await stack.ownerQuery(
      `SELECT payload FROM core.events WHERE type_key='processing.stage'
      AND payload->>'executionId'=$1 ORDER BY (payload->>'stageOrder')::integer`,
      [work.executionId],
    );
    expect(rows.rows.map((row) => row['payload']['status'])).toEqual([
      'failed',
      'completed',
      'completed',
      'completed',
      'completed',
    ]);
    expect(rows.rows.slice(2).map((row) => row['payload']['details']['outcome'])).toEqual([
      'unmatched',
      'ambiguous',
      'matched',
    ]);
    const processing = await stack.get(
      '/v1/processing-items/' + String(work.item['processingId']),
      stack.ada('decision-state'),
    );
    expect(processing.body['state']).toBe('processing');
    const actions = await stack.ownerQuery(
      'SELECT count(*)::int n FROM core.actions WHERE execution_id=$1',
      [work.executionId],
    );
    expect(actions.rows[0]['n']).toBe(0);
  });

  it('appends one classification event per checkpoint version and rolls back invalid writes', async () => {
    const key = 'mail-triage:' + randomUUID();
    const decision = {
      outcome: 'process',
      reason_code: 'invoice',
      policy_revision: 'b'.repeat(64),
      input_sha256: 'c'.repeat(64),
    };
    const body = {
      namespace: 'account',
      key,
      expectedVersion: 0,
      state: { decision, secretBody: 'CLASSIFICATION_PRIVATE_BODY' },
    };
    const first = await stack.post(
      '/v1/discovery-checkpoints',
      body,
      stack.ada('classification-first'),
    );
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const replay = await stack.post(
      '/v1/discovery-checkpoints',
      body,
      stack.ada('classification-first'),
    );
    expect(replay.body).toEqual(first.body);
    const stale = await stack.post(
      '/v1/discovery-checkpoints',
      body,
      stack.ada('classification-stale'),
    );
    expect(stale.status).toBe(409);
    const invalid = await stack.post(
      '/v1/discovery-checkpoints',
      {
        ...body,
        expectedVersion: 1,
        state: { decision: { ...decision, reason_code: 'raw text body' } },
      },
      stack.ada('classification-invalid'),
    );
    expect(invalid.status).toBe(400);
    const events = await stack.ownerQuery(
      "SELECT payload FROM core.events WHERE type_key='discovery.classification_recorded'",
    );
    expect(events.rows).toHaveLength(1);
    expect(events.rows[0]['payload']).toMatchObject({
      version: 1,
      previousVersion: 0,
      outcome: 'process',
      reasonCode: 'invoice',
      policyRevision: 'b'.repeat(64),
      inputSha256: 'c'.repeat(64),
    });
    expect(JSON.stringify(events.rows)).not.toContain('CLASSIFICATION_PRIVATE_BODY');
    const state = await stack.post(
      '/v1/discovery-checkpoints/lookup',
      { namespace: body.namespace, key },
      stack.ada('classification-read'),
    );
    expect(state.body['version']).toBe(1);
  });

  it('keeps checkpoint subjects distinct when namespaces and keys contain delimiters', async () => {
    const label = 'collision-' + randomUUID();
    const selectors = [
      { namespace: label + ':a:b', key: 'c' },
      { namespace: label + ':a', key: 'b:c' },
    ];
    const subjects: string[] = [];
    for (const [index, selector] of selectors.entries()) {
      for (let version = 1; version <= 2; version++) {
        const result = await stack.post(
          '/v1/discovery-checkpoints',
          {
            ...selector,
            expectedVersion: version - 1,
            state: { marker: label + ':' + index, version },
          },
          stack.ada(label + ':' + index + ':' + version),
        );
        expect(result.status, JSON.stringify(result.body)).toBe(200);
      }
      const commitment = await stack.ownerQuery(
        `SELECT substr(encode(sha256(convert_to(core.rfc8785_jsonb(
          jsonb_build_array($1::text,$2::text,$3::text)),'UTF8')),'hex'),1,32)::uuid id`,
        [stack.ids['tenantA'], selector.namespace, selector.key],
      );
      const subject = String(commitment.rows[0]['id']);
      subjects.push(subject);
      const timeline = await stack.get(
        '/v1/objects/' + subject + '/timeline',
        stack.scanner(label + ':read:' + index),
      );
      expect(timeline.status, JSON.stringify(timeline.body)).toBe(200);
      const events = await stack.ownerQuery(
        `SELECT payload FROM core.events WHERE type_key='discovery.checkpoint_changed'
          AND payload->>'checkpointId'=$1 ORDER BY (payload->>'version')::integer`,
        [subject],
      );
      expect(events.rows.map((row) => row['payload']['version'])).toEqual([1, 2]);
      expect(events.rows.map((row) => row['payload']['previousVersion'])).toEqual([0, 1]);
    }
    expect(subjects[0]).not.toBe(subjects[1]);
  });

  it('records mailbox registration, scan claim and settlement atomically without provider selectors', async () => {
    const source = 'gmail:' + createHash('sha256').update(randomUUID()).digest('hex');
    const registered = await stack.post(
      '/v1/mailbox-sources',
      {
        source,
        namespace: 'gmail:event-test',
        checkpointKey: 'events-cursor',
        scannerPrincipalId: stack.ids['a2-scanner'],
      },
      stack.mailboxAdmin('register-' + randomUUID()),
    );
    expect(registered.status, JSON.stringify(registered.body)).toBe(201);
    const sourceId = String(registered.body['sourceId']);
    const claimed = await stack.post(
      `/v1/mailbox-sources/${sourceId}/scan-claims`,
      {},
      stack.scanner('scan-claim-' + randomUUID()),
    );
    expect(claimed.status, JSON.stringify(claimed.body)).toBe(201);
    const completion = {
      jobId: claimed.body['jobId'],
      deliveryGeneration: claimed.body['deliveryGeneration'],
      expectedVersion: 0,
      state: { historyId: 'PRIVATE_PROVIDER_CURSOR' },
      attachments: [],
    };
    const completed = await stack.post(
      `/v1/mailbox-sources/${sourceId}/scan-completions`,
      completion,
      stack.scanner('scan-complete-' + randomUUID()),
    );
    expect(completed.status, JSON.stringify(completed.body)).toBe(200);
    const events = await stack.ownerQuery(
      `SELECT type_key,payload FROM core.events
      WHERE payload->>'sourceId'=$1 ORDER BY accepted_at,event_id`,
      [sourceId],
    );
    expect(events.rows.map((event) => event['type_key'])).toEqual([
      'mailbox.registered',
      'mailbox.scan_claimed',
      'mailbox.scan_settled',
    ]);
    expect(events.rows[2]['payload']).toMatchObject({
      checkpointVersion: 1,
      attachmentJobsQueued: 0,
    });
    expect(JSON.stringify(events.rows)).not.toContain('PRIVATE_PROVIDER_CURSOR');
    expect(JSON.stringify(events.rows)).not.toContain(source);
    const timeline = await stack.get(
      `/v1/objects/${sourceId}/timeline`,
      stack.scanner('scan-timeline'),
    );
    expect(timeline.status, JSON.stringify(timeline.body)).toBe(200);
    expect(
      (timeline.body['items'] as Array<Record<string, unknown>>).map((event) => event['typeKey']),
    ).toEqual(['mailbox.registered', 'mailbox.scan_claimed', 'mailbox.scan_settled']);
    const crossTenant = await stack.get(
      `/v1/objects/${sourceId}/timeline`,
      stack.bev('cross-tenant-mailbox'),
    );
    expect(crossTenant.status).toBe(404);
  });

  it('records fenced Gmail failures without acknowledging delivery or advancing its cursor', async () => {
    const namespace = 'gmail:failure-' + randomUUID();
    const registered = await stack.post(
      '/v1/mailbox-sources',
      {
        source: 'gmail:' + createHash('sha256').update(randomUUID()).digest('hex'),
        namespace,
        checkpointKey: 'unchanged-failure-cursor',
        scannerPrincipalId: stack.ids['a2-scanner'],
      },
      stack.mailboxAdmin('failure-register-' + randomUUID()),
    );
    expect(registered.status, JSON.stringify(registered.body)).toBe(201);
    const sourceId = String(registered.body['sourceId']);
    const claimed = await stack.post(
      `/v1/mailbox-sources/${sourceId}/scan-claims`,
      {},
      stack.scanner('failure-scan-claim-' + randomUUID()),
    );
    expect(claimed.status, JSON.stringify(claimed.body)).toBe(201);
    const state = {
      sourceId,
      jobId: String(claimed.body['jobId']),
      deliveryGeneration: Number(claimed.body['deliveryGeneration']),
      kind: 'scan',
      failureCode: 'transport_timeout',
      retryable: true,
    };
    const body = {
      namespace,
      key: `mailbox-failure:scan:${state.jobId}:${state.deliveryGeneration}`,
      expectedVersion: 0,
      state,
    };
    for (const [label, altered, identity, expected] of [
      ['namespace', { ...body, namespace: namespace + ':wrong' }, stack.scanner, 403],
      ['actor', body, stack.ada, 403],
      ['tenant', body, stack.bev, 403],
      ['source', { ...body, state: { ...state, sourceId: randomUUID() } }, stack.scanner, 403],
      [
        'generation',
        {
          ...body,
          key: `mailbox-failure:scan:${state.jobId}:${state.deliveryGeneration + 1}`,
          state: { ...state, deliveryGeneration: state.deliveryGeneration + 1 },
        },
        stack.scanner,
        409,
      ],
      [
        'code',
        { ...body, state: { ...state, failureCode: 'PRIVATE_PROVIDER_ERROR_TEXT' } },
        stack.scanner,
        400,
      ],
      [
        'extras',
        { ...body, state: { ...state, message: 'PRIVATE_PROVIDER_ERROR_TEXT' } },
        stack.scanner,
        400,
      ],
      ['key', { ...body, key: body.key + ':forged' }, stack.scanner, 400],
    ] as const) {
      const invalid = await stack.post(
        '/v1/discovery-checkpoints',
        altered,
        identity('failure-invalid-' + label + randomUUID()),
      );
      expect(invalid.status, JSON.stringify(invalid.body)).toBe(expected);
    }
    const requestKey = 'failure-observation-' + randomUUID();
    const first = await stack.post('/v1/discovery-checkpoints', body, stack.scanner(requestKey));
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const replay = await stack.post('/v1/discovery-checkpoints', body, stack.scanner(requestKey));
    expect(replay.body).toEqual(first.body);
    const job = await stack.ownerQuery('SELECT state FROM pgboss.job WHERE id=$1', [state.jobId]);
    expect(job.rows[0]['state']).toBe('active');
    const cursor = await stack.post(
      '/v1/discovery-checkpoints/lookup',
      { namespace, key: 'unchanged-failure-cursor' },
      stack.scanner('failure-cursor-read'),
    );
    expect(cursor.status).toBe(404);
    const failed = await stack.ownerQuery(
      `SELECT payload FROM core.events
      WHERE type_key='mailbox.scan_failed' AND payload->>'sourceId'=$1`,
      [sourceId],
    );
    expect(failed.rows).toHaveLength(1);
    expect(failed.rows[0]['payload']).toMatchObject({ ...state, version: 1, previousVersion: 0 });
    expect(JSON.stringify(failed.rows)).not.toContain('PRIVATE_PROVIDER_ERROR_TEXT');
    const complete = await stack.post(
      `/v1/mailbox-sources/${sourceId}/scan-completions`,
      {
        jobId: state.jobId,
        deliveryGeneration: state.deliveryGeneration,
        expectedVersion: 0,
        state: {},
        attachments: [
          {
            eventId: 'e'.repeat(64),
            messageId: 'PRIVATE_MESSAGE_ID',
            attachmentRef: 'PRIVATE_ATTACHMENT_REF',
          },
        ],
      },
      stack.scanner('failure-complete-scan-' + randomUUID()),
    );
    expect(complete.status, JSON.stringify(complete.body)).toBe(200);
    const stale = await stack.post(
      '/v1/discovery-checkpoints',
      { ...body, expectedVersion: 1 },
      stack.scanner('failure-stale-' + randomUUID()),
    );
    expect(stale.status, JSON.stringify(stale.body)).toBe(409);
    const attachment = await stack.post(
      `/v1/mailbox-sources/${sourceId}/attachment-claims`,
      {},
      stack.scanner('failure-attachment-claim-' + randomUUID()),
    );
    expect(attachment.status, JSON.stringify(attachment.body)).toBe(201);
    const attachmentState = {
      ...state,
      kind: 'attachment',
      jobId: String(attachment.body['jobId']),
      deliveryGeneration: Number(attachment.body['deliveryGeneration']),
      failureCode: 'unauthorized',
      retryable: false,
    };
    const observation = await stack.post(
      '/v1/discovery-checkpoints',
      {
        namespace,
        key: `mailbox-failure:attachment:${attachmentState.jobId}:${attachmentState.deliveryGeneration}`,
        expectedVersion: 0,
        state: attachmentState,
      },
      stack.scanner('failure-attachment-' + randomUUID()),
    );
    expect(observation.status, JSON.stringify(observation.body)).toBe(200);
    const attachmentJob = await stack.ownerQuery('SELECT state FROM pgboss.job WHERE id=$1', [
      attachmentState.jobId,
    ]);
    expect(attachmentJob.rows[0]['state']).toBe('active');
    const rows = await stack.ownerQuery(
      `SELECT type_key,payload FROM core.events
      WHERE payload->>'sourceId'=$1 ORDER BY accepted_at,event_id`,
      [sourceId],
    );
    expect(rows.rows.map((row) => row['type_key'])).toEqual([
      'mailbox.registered',
      'mailbox.scan_claimed',
      'mailbox.scan_failed',
      'mailbox.scan_settled',
      'mailbox.attachment_claimed',
      'mailbox.attachment_failed',
    ]);
    expect(JSON.stringify(rows.rows)).not.toMatch(/PRIVATE_MESSAGE_ID|PRIVATE_ATTACHMENT_REF/);
  });
});
