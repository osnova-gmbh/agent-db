import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { platformHeaders } from './publication-stack.helpers.ts';
import {
  acceptIntake,
  proposeCreate,
  resolveCreate,
  startWs2Stack,
  type Ws2Stack,
} from './ws2-intake-case-graph.helpers.ts';

async function atomicCounts(stack: Ws2Stack): Promise<Record<string, unknown>> {
  const result = await stack.ownerQuery(
    `SELECT
       (SELECT count(*)::int FROM core.runs) AS runs,
       (SELECT count(*)::int FROM core.work_items) AS work,
       (SELECT count(*)::int FROM core.queue_dispatches) AS dispatches,
       (SELECT count(*)::int FROM core.outbox_messages) AS outbox,
       (SELECT count(*)::int FROM core.cases) AS cases,
       (SELECT count(*)::int FROM core.tasks) AS tasks,
       (SELECT count(*)::int FROM core.objects) AS objects,
       (SELECT count(*)::int FROM core.event_streams) AS streams,
       (SELECT count(*)::int FROM core.run_access_grants) AS grants,
       (SELECT count(*)::int FROM core.artifact_links) AS artifact_links,
       (SELECT count(*)::int FROM core.case_participants) AS participants,
       (SELECT count(*)::int FROM core.case_resolution_decisions) AS decisions,
       (SELECT count(*)::int FROM core.events) AS events`,
  );
  return result.rows[0] ?? {};
}

describe('WS2 intake, resolution, templates, and graph (Gate 2)', () => {
  let stack: Ws2Stack;

  beforeAll(async () => {
    stack = await startWs2Stack();
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('accepts, deduplicates, rejects, and quarantines without creating cases', async () => {
    const casesBefore = await stack.ownerQuery('SELECT count(*)::int AS n FROM core.cases');
    const accepted = await acceptIntake(stack, 'ws2-intake');
    const replay = await stack.post(
      '/v1/case-intakes',
      accepted.request,
      stack.ada('ws2-intake-accept'),
    );
    expect(replay.status).toBe(201);
    expect(replay.body['intakeId']).toBe(accepted.response.body['intakeId']);

    const racedRequest = {
      ...accepted.request,
      externalEventId: `race-${randomUUID()}`,
    };
    const raced = await Promise.all([
      stack.post('/v1/case-intakes', racedRequest, stack.ada('ws2-intake-race-a')),
      stack.post('/v1/case-intakes', racedRequest, stack.ada('ws2-intake-race-b')),
    ]);
    expect(raced.map((response) => response.status)).toEqual([201, 201]);
    expect(raced[0]?.body['intakeId']).toBe(raced[1]?.body['intakeId']);
    const racedRows = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.case_intakes
        WHERE tenant_id = $1::uuid AND source = $2 AND external_event_id = $3`,
      [stack.ids.tenantA, racedRequest.source, racedRequest.externalEventId],
    );
    expect(racedRows.rows[0]?.['n']).toBe(1);

    const quarantined = await stack.post(
      `/v1/case-intakes/${String(accepted.response.body['intakeId'])}/quarantine`,
      { expectedVersion: 1, reasonCode: 'ambiguous_source' },
      stack.ada('ws2-intake-quarantine'),
    );
    expect(quarantined.status).toBe(200);
    expect(quarantined.body['quarantineStatus']).toBe('quarantined');

    const rejectable = await acceptIntake(stack, 'ws2-reject');
    const rejected = await stack.post(
      `/v1/case-intakes/${String(rejectable.response.body['intakeId'])}/reject`,
      { expectedVersion: 1, reasonCode: 'unsupported' },
      stack.ada('ws2-reject-command'),
    );
    expect(rejected.status).toBe(200);
    expect(rejected.body['lifecycle']).toBe('rejected');

    const intakesBeforeMismatch = await stack.ownerQuery(
      'SELECT count(*)::int AS n FROM core.case_intakes',
    );
    const badRequest = structuredClone(accepted.request);
    const badArtifact = badRequest['artifact'] as Record<string, unknown>;
    badRequest['externalEventId'] = `bad-${randomUUID()}`;
    badArtifact['byteLength'] = Number(badArtifact['byteLength']) + 1;
    const mismatch = await stack.post(
      '/v1/case-intakes',
      badRequest,
      stack.ada('ws2-intake-mismatch'),
    );
    expect([400, 404]).toContain(mismatch.status);
    const intakesAfterMismatch = await stack.ownerQuery(
      'SELECT count(*)::int AS n FROM core.case_intakes',
    );
    expect(intakesAfterMismatch.rows[0]?.['n']).toBe(intakesBeforeMismatch.rows[0]?.['n']);
    const casesAfter = await stack.ownerQuery('SELECT count(*)::int AS n FROM core.cases');
    expect(casesAfter.rows[0]?.['n']).toBe(casesBefore.rows[0]?.['n']);
  });

  it('admits case-less triage atomically and materializes its intake claim', async () => {
    const accepted = await acceptIntake(stack, 'ws2-triage');
    const intakeId = String(accepted.response.body['intakeId']);
    const triage = await stack.post(
      `/v1/case-intakes/${intakeId}/triage`,
      { installationId: stack.ids.installationA },
      stack.ada('ws2-triage-admit'),
    );
    expect(triage.status).toBe(202);
    expect(triage.body).toMatchObject({ intakeId, parentShape: 'run' });
    await stack.publishPending();
    const claim = await stack.withOnlyFixtureDispatch(String(triage.body['dispatchId']), () =>
      stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'ws2-triage-claim')),
    );
    expect(claim.status).toBe(201);
    expect(claim.body['parents']).toMatchObject({
      parentShape: 'run',
      intakeId,
      runId: triage.body['runId'],
    });
    expect(claim.body['input']).toMatchObject({
      artifactId: accepted.request['artifactId'],
    });
    const replay = await stack.post(
      `/v1/case-intakes/${intakeId}/triage`,
      { installationId: stack.ids.installationA },
      stack.ada('ws2-triage-admit'),
    );
    const duplicate = await stack.post(
      `/v1/case-intakes/${intakeId}/triage`,
      { installationId: stack.ids.installationA },
      stack.ada('ws2-triage-admit-duplicate'),
    );
    expect(replay.body).toEqual(triage.body);
    expect(duplicate.body).toEqual(triage.body);

    const rollbackIntake = await acceptIntake(stack, 'ws2-triage-rollback');
    const rollbackId = String(rollbackIntake.response.body['intakeId']);
    const before = await atomicCounts(stack);
    process.env['AGENTDB_FAILPOINT'] = 'after_triage_dispatch_insert';
    try {
      const failed = await stack.post(
        `/v1/case-intakes/${rollbackId}/triage`,
        { installationId: stack.ids.installationA },
        stack.ada('ws2-triage-rollback-admit'),
      );
      expect(failed.status).toBeGreaterThanOrEqual(400);
    } finally {
      delete process.env['AGENTDB_FAILPOINT'];
    }
    expect(await atomicCounts(stack)).toEqual(before);
    const retry = await stack.post(
      `/v1/case-intakes/${rollbackId}/triage`,
      { installationId: stack.ids.installationA },
      stack.ada('ws2-triage-rollback-admit'),
    );
    expect(retry.status).toBe(202);

    const sharedRequest = {
      ...rollbackIntake.request,
      externalEventId: `shared-${randomUUID()}`,
    };
    const shared = await stack.post(
      '/v1/case-intakes',
      sharedRequest,
      stack.ada('ws2-triage-shared-accept'),
    );
    expect(shared.status).toBe(201);
    const sharedId = String(shared.body['intakeId']);
    const sharedTriage = await stack.post(
      `/v1/case-intakes/${sharedId}/triage`,
      { installationId: stack.ids.installationA },
      stack.ada('ws2-triage-shared-admit'),
    );
    expect(sharedTriage.status).toBe(202);
    const resolvedCandidate = await proposeCreate(
      stack,
      rollbackId,
      2,
      'ws2-triage-resolve-before-claim',
    );
    const resolvedBeforeClaim = await resolveCreate(
      stack,
      rollbackId,
      String(resolvedCandidate.body['candidateId']),
      3,
      'ws2-triage-resolve-before-claim',
    );
    expect(resolvedBeforeClaim.status).toBe(200);
    await stack.publishPending();
    const resolvedClaim = await stack.withOnlyFixtureDispatch(
      String(retry.body['dispatchId']),
      () =>
        stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'ws2-triage-resolved-claim')),
    );
    expect(resolvedClaim.status).toBe(201);
    expect(resolvedClaim.body['parents']).toMatchObject({
      intakeId: rollbackId,
      runId: retry.body['runId'],
    });
    const sharedClaim = await stack.withOnlyFixtureDispatch(
      String(sharedTriage.body['dispatchId']),
      () =>
        stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'ws2-triage-shared-claim')),
    );
    expect(sharedClaim.status).toBe(201);
    expect(sharedClaim.body['parents']).toMatchObject({
      intakeId: sharedId,
      runId: sharedTriage.body['runId'],
    });
  });

  it('preserves immutable candidates and marks ambiguous resolution for attention', async () => {
    const accepted = await acceptIntake(stack, 'ws2-candidate');
    const intakeId = String(accepted.response.body['intakeId']);
    const first = await proposeCreate(stack, intakeId, 1, 'ws2-candidate-first');
    const second = await stack.post(
      `/v1/case-intakes/${intakeId}/resolution-candidates`,
      {
        expectedVersion: 2,
        disposition: 'create',
        resolverVersion: 'ws2-test.v2',
        confidence: 0.2,
        evidenceRefs: ['artifact:low-confidence'],
      },
      stack.ada('ws2-candidate-second'),
    );
    expect(second.status).toBe(201);
    expect(second.body['requiresAttention']).toBe(true);
    const conflicting = await stack.post(
      `/v1/case-intakes/${intakeId}/resolution-candidates`,
      {
        expectedVersion: 2,
        disposition: 'reject',
        resolverVersion: 'ws2-test.v3',
        confidence: 0.9,
        evidenceRefs: ['artifact:conflict'],
      },
      stack.ada('ws2-candidate-conflict'),
    );
    expect(conflicting.status).toBe(201);
    expect(conflicting.body['requiresAttention']).toBe(true);
    const rows = await stack.ownerQuery(
      `SELECT candidate_id FROM core.case_resolution_candidates
        WHERE tenant_id = $1::uuid AND intake_id = $2::uuid ORDER BY sequence_no`,
      [stack.ids.tenantA, intakeId],
    );
    expect(rows.rowCount).toBe(3);
    await expect(
      stack.ownerQuery(
        `UPDATE core.case_resolution_candidates SET confidence = 1
          WHERE candidate_id = $1::uuid`,
        [first.body['candidateId']],
      ),
    ).rejects.toThrow();
    const casesBeforeConflict = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.cases WHERE tenant_id = $1::uuid`,
      [stack.ids.tenantA],
    );
    const blockedEarlierCandidate = await resolveCreate(
      stack,
      intakeId,
      String(first.body['candidateId']),
      2,
      'ws2-candidate-conflict',
    );
    expect(blockedEarlierCandidate.status).toBe(403);
    const casesAfterConflict = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.cases WHERE tenant_id = $1::uuid`,
      [stack.ids.tenantA],
    );
    expect(casesAfterConflict.rows[0]?.['n']).toBe(casesBeforeConflict.rows[0]?.['n']);

    const rejectable = await acceptIntake(stack, 'ws2-candidate-reject');
    const rejectableId = String(rejectable.response.body['intakeId']);
    const rejectedCandidate = await stack.post(
      `/v1/case-intakes/${rejectableId}/resolution-candidates`,
      {
        expectedVersion: 1,
        disposition: 'reject',
        resolverVersion: 'ws2-test.v1',
        confidence: 0.9,
        evidenceRefs: ['artifact:unsupported'],
      },
      stack.ada('ws2-candidate-reject-proposal'),
    );
    expect(rejectedCandidate.status).toBe(201);
    const rejectedDecision = await stack.post(
      `/v1/case-intakes/${rejectableId}/resolve`,
      {
        expectedVersion: 2,
        candidateId: rejectedCandidate.body['candidateId'],
        disposition: 'reject',
      },
      stack.ada('ws2-candidate-reject-decision'),
    );
    expect(rejectedDecision.status, JSON.stringify(rejectedDecision.body)).toBe(200);
    expect(rejectedDecision.body['intake']).toMatchObject({ lifecycle: 'rejected' });
    expect(rejectedDecision.body).not.toHaveProperty('case');
    const decision = await stack.ownerQuery(
      `SELECT disposition, resolved_case_id FROM core.case_resolution_decisions
        WHERE tenant_id = $1::uuid AND decision_id = $2::uuid`,
      [stack.ids.tenantA, rejectedDecision.body['decisionId']],
    );
    expect(decision.rows[0]).toMatchObject({
      disposition: 'reject',
      resolved_case_id: null,
    });

    const unresolvedIntake = await acceptIntake(stack, 'ws2-candidate-unresolved');
    const unresolvedId = String(unresolvedIntake.response.body['intakeId']);
    const unresolvedCandidate = await stack.post(
      `/v1/case-intakes/${unresolvedId}/resolution-candidates`,
      {
        expectedVersion: 1,
        disposition: 'unresolved',
        resolverVersion: 'ws2-test.v1',
        confidence: 0.9,
        evidenceRefs: ['artifact:no-match'],
      },
      stack.ada('ws2-candidate-unresolved-proposal'),
    );
    expect(unresolvedCandidate.status).toBe(201);
    const unresolvedDecision = await stack.post(
      `/v1/case-intakes/${unresolvedId}/resolve`,
      {
        expectedVersion: 2,
        candidateId: unresolvedCandidate.body['candidateId'],
        disposition: 'unresolved',
      },
      stack.ada('ws2-candidate-unresolved-decision'),
    );
    expect(unresolvedDecision.status).toBe(200);
    expect(unresolvedDecision.body['intake']).toMatchObject({
      lifecycle: 'unresolved',
    });

    const hiddenCase = await stack.post(
      '/v1/cases',
      { title: 'Candidate-only hidden case' },
      stack.ada('ws2-candidate-hidden-case'),
    );
    const hiddenCaseId = String(hiddenCase.body['caseId']);
    await stack.ownerQuery(
      `UPDATE core.case_participants
          SET removed_at = clock_timestamp()
        WHERE tenant_id = $1::uuid AND case_id = $2::uuid AND principal_id = $3::uuid`,
      [stack.ids.tenantA, hiddenCaseId, stack.ids.ada],
    );
    const hiddenIntake = await acceptIntake(stack, 'ws2-candidate-hidden');
    const hiddenIntakeId = String(hiddenIntake.response.body['intakeId']);
    const hiddenCandidate = await stack.post(
      `/v1/case-intakes/${hiddenIntakeId}/resolution-candidates`,
      {
        expectedVersion: 1,
        candidateCaseId: hiddenCaseId,
        disposition: 'attach',
        resolverVersion: 'ws2-test.v1',
        confidence: 0.9,
        evidenceRefs: ['artifact:candidate-only'],
      },
      stack.ada('ws2-candidate-hidden-proposal'),
    );
    expect(hiddenCandidate.status).toBe(404);
    const hiddenRead = await stack.get(
      `/v1/cases/${hiddenCaseId}`,
      stack.ada('ws2-candidate-hidden-read'),
    );
    expect(hiddenRead.status).toBe(404);
    const hiddenSideEffects = await stack.ownerQuery(
      `SELECT
         (SELECT count(*)::int FROM core.case_resolution_candidates
           WHERE tenant_id = $1::uuid AND intake_id = $2::uuid) AS candidates,
         (SELECT count(*)::int
            FROM core.events event
            JOIN core.event_objects event_object
              ON event_object.tenant_id = event.tenant_id
             AND event_object.event_id = event.event_id
           WHERE event.tenant_id = $1::uuid
             AND event.type_key = 'intake.resolution.proposed'
             AND event_object.object_id = $2::uuid) AS events,
         (SELECT count(*)::int FROM core.artifact_links
           WHERE tenant_id = $1::uuid AND object_id = $3::uuid
             AND artifact_id = $4::uuid) AS links`,
      [stack.ids.tenantA, hiddenIntakeId, hiddenCaseId, hiddenIntake.request['artifactId']],
    );
    expect(hiddenSideEffects.rows[0]).toMatchObject({ candidates: 0, events: 0, links: 0 });
  });

  it('blocks every attach candidate when target cases conflict', async () => {
    const firstCase = await stack.post(
      '/v1/cases',
      { title: 'First attach target' },
      stack.ada('ws2-attach-conflict-first-case'),
    );
    const secondCase = await stack.post(
      '/v1/cases',
      { title: 'Second attach target' },
      stack.ada('ws2-attach-conflict-second-case'),
    );
    const accepted = await acceptIntake(stack, 'ws2-attach-target-conflict');
    const intakeId = String(accepted.response.body['intakeId']);
    const first = await stack.post(
      `/v1/case-intakes/${intakeId}/resolution-candidates`,
      {
        expectedVersion: 1,
        candidateCaseId: firstCase.body['caseId'],
        disposition: 'attach',
        resolverVersion: 'ws2-test.v1',
        confidence: 0.9,
        evidenceRefs: [],
      },
      stack.ada('ws2-attach-conflict-first'),
    );
    expect(first.status).toBe(201);
    const second = await stack.post(
      `/v1/case-intakes/${intakeId}/resolution-candidates`,
      {
        expectedVersion: 2,
        candidateCaseId: secondCase.body['caseId'],
        disposition: 'attach',
        resolverVersion: 'ws2-test.v2',
        confidence: 0.9,
        evidenceRefs: [],
      },
      stack.ada('ws2-attach-conflict-second'),
    );
    expect(second.status).toBe(201);
    expect(second.body['requiresAttention']).toBe(true);
    const blocked = await stack.post(
      `/v1/case-intakes/${intakeId}/resolve`,
      {
        expectedVersion: 2,
        candidateId: first.body['candidateId'],
        disposition: 'attach',
        caseId: firstCase.body['caseId'],
      },
      stack.ada('ws2-attach-conflict-resolve'),
    );
    expect(blocked.status).toBe(403);
    const decisions = await stack.ownerQuery(
      `SELECT count(*)::int AS n
         FROM core.case_resolution_decisions
        WHERE tenant_id = $1::uuid AND intake_id = $2::uuid`,
      [stack.ids.tenantA, intakeId],
    );
    expect(decisions.rows[0]?.['n']).toBe(0);
  });

  it('attaches atomically with one multi-attributed event and no tenant leak', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Existing resolution case' },
      stack.ada('ws2-attach-case'),
    );
    const caseId = String(opened.body['caseId']);
    const accepted = await acceptIntake(stack, 'ws2-attach');
    const intakeId = String(accepted.response.body['intakeId']);
    const candidate = await stack.post(
      `/v1/case-intakes/${intakeId}/resolution-candidates`,
      {
        expectedVersion: 1,
        candidateCaseId: caseId,
        disposition: 'attach',
        resolverVersion: 'ws2-test.v1',
        confidence: 0.99,
        evidenceRefs: [],
      },
      stack.ada('ws2-attach-candidate'),
    );
    expect(candidate.status).toBe(201);
    const templateOnAttach = await stack.post(
      `/v1/case-intakes/${intakeId}/resolve`,
      {
        expectedVersion: 2,
        candidateId: candidate.body['candidateId'],
        disposition: 'attach',
        caseId,
        startTemplateKey: 'triage.start',
        startTemplateVersion: 1,
      },
      stack.ada('ws2-attach-template-denied'),
    );
    expect(templateOnAttach.status).toBe(400);
    const resolved = await stack.post(
      `/v1/case-intakes/${intakeId}/resolve`,
      {
        expectedVersion: 2,
        candidateId: candidate.body['candidateId'],
        disposition: 'attach',
        caseId,
      },
      stack.ada('ws2-attach-resolve'),
    );
    expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
    expect(resolved.body['intake']).toMatchObject({
      lifecycle: 'attached',
      resolvedCaseId: caseId,
    });
    const links = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.event_objects WHERE event_id = $1::uuid`,
      [resolved.body['resolutionEventId']],
    );
    expect(links.rows[0]?.['n']).toBe(3);
    const resolutionEvents = await stack.ownerQuery(
      `SELECT count(*)::int AS n
         FROM core.events event
         JOIN core.event_objects event_object
           ON event_object.tenant_id = event.tenant_id
          AND event_object.event_id = event.event_id
        WHERE event.tenant_id = $1::uuid
          AND event.type_key = 'intake.resolved'
          AND event_object.object_id = $2::uuid`,
      [stack.ids.tenantA, intakeId],
    );
    expect(resolutionEvents.rows[0]?.['n']).toBe(1);
    await expect(
      stack.ownerQuery(
        `UPDATE core.case_resolution_decisions SET disposition = 'create'
          WHERE decision_id = $1::uuid`,
        [resolved.body['decisionId']],
      ),
    ).rejects.toThrow();
    const denied = await stack.get(`/v1/cases/${caseId}/graph`, stack.bev('ws2-attach-deny'));
    expect(denied.status).toBe(404);
    expect(JSON.stringify(denied.body)).not.toContain(caseId);
  });

  it('converges concurrent create resolution on one case or an explicit conflict', async () => {
    const rollback = await acceptIntake(stack, 'ws2-resolution-rollback');
    const rollbackId = String(rollback.response.body['intakeId']);
    const rollbackCandidate = await proposeCreate(stack, rollbackId, 1, 'ws2-resolution-rollback');
    const beforeRollback = await atomicCounts(stack);
    process.env['AGENTDB_FAILPOINT'] = 'after_resolution_case_link';
    try {
      const interrupted = await resolveCreate(
        stack,
        rollbackId,
        String(rollbackCandidate.body['candidateId']),
        2,
        'ws2-resolution-rollback',
      );
      expect(interrupted.status).toBeGreaterThanOrEqual(400);
    } finally {
      delete process.env['AGENTDB_FAILPOINT'];
    }
    expect(await atomicCounts(stack)).toEqual(beforeRollback);
    const unresolved = await stack.ownerQuery(
      `SELECT lifecycle, resolved_case_id, current_decision_id
         FROM core.case_intakes
        WHERE tenant_id = $1::uuid AND intake_id = $2::uuid`,
      [stack.ids.tenantA, rollbackId],
    );
    expect(unresolved.rows[0]).toMatchObject({
      lifecycle: 'resolving',
      resolved_case_id: null,
      current_decision_id: null,
    });
    const retried = await resolveCreate(
      stack,
      rollbackId,
      String(rollbackCandidate.body['candidateId']),
      2,
      'ws2-resolution-rollback',
    );
    expect(retried.status).toBe(200);

    const accepted = await acceptIntake(stack, 'ws2-resolution-race');
    const intakeId = String(accepted.response.body['intakeId']);
    const candidate = await proposeCreate(stack, intakeId, 1, 'ws2-resolution-race');
    const before = await stack.ownerQuery('SELECT count(*)::int AS n FROM core.cases');
    const request = {
      expectedVersion: 2,
      candidateId: candidate.body['candidateId'],
      disposition: 'create',
      caseTitle: 'Concurrent resolution',
    };
    const attempts = await Promise.all([
      stack.post(
        `/v1/case-intakes/${intakeId}/resolve`,
        request,
        stack.ada('ws2-resolution-race-a'),
      ),
      stack.post(
        `/v1/case-intakes/${intakeId}/resolve`,
        request,
        stack.ada('ws2-resolution-race-b'),
      ),
    ]);
    const success = attempts.find((response) => response.status === 200);
    const conflict = attempts.find((response) => response.status !== 200);
    expect(success).toBeDefined();
    expect(conflict?.status).toBe(409);
    expect(conflict?.body['code']).toBe('version_conflict');
    const after = await stack.ownerQuery('SELECT count(*)::int AS n FROM core.cases');
    expect(Number(after.rows[0]?.['n'])).toBe(Number(before.rows[0]?.['n']) + 1);
    const decisions = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.case_resolution_decisions
        WHERE tenant_id = $1::uuid AND intake_id = $2::uuid`,
      [stack.ids.tenantA, intakeId],
    );
    expect(decisions.rows[0]?.['n']).toBe(1);
  });

  it('starts optional template work atomically and rolls malformed templates back', async () => {
    const provisioned = await stack.post(
      '/v1/case-start-templates',
      {
        templateKey: 'triage.start',
        templateVersion: 1,
        installationId: stack.ids.installationA,
        tasks: [{ title: 'Review intake' }, { title: 'Prepare response', required: false }],
      },
      stack.ada('ws2-template-provision'),
    );
    expect(provisioned.status).toBe(201);
    expect(provisioned.body['tasks']).toEqual([
      { title: 'Review intake', required: true },
      { title: 'Prepare response', required: false },
    ]);
    const provisionedReplay = await stack.post(
      '/v1/case-start-templates',
      {
        templateKey: 'triage.start',
        templateVersion: 1,
        installationId: stack.ids.installationA,
        tasks: [{ title: 'Review intake' }, { title: 'Prepare response', required: false }],
      },
      stack.ada('ws2-template-provision'),
    );
    expect(provisionedReplay.body).toEqual(provisioned.body);
    await stack.ownerQuery(
      `INSERT INTO core.case_start_templates (
         tenant_id, template_key, template_version, installation_id, tasks
       ) VALUES ($1::uuid, 'triage.invalid', 1, $2::uuid,
        '[{"title":"First task"},{"required":true}]'::jsonb)`,
      [stack.ids.tenantA, stack.ids.installationA],
    );
    const accepted = await acceptIntake(stack, 'ws2-template');
    const intakeId = String(accepted.response.body['intakeId']);
    const candidate = await proposeCreate(stack, intakeId, 1, 'ws2-template');
    const resolved = await resolveCreate(
      stack,
      intakeId,
      String(candidate.body['candidateId']),
      2,
      'ws2-template',
      { key: 'triage.start', version: 1 },
    );
    expect(resolved.status).toBe(200);
    expect(resolved.body['startedWork']).toHaveLength(2);
    const replay = await resolveCreate(
      stack,
      intakeId,
      String(candidate.body['candidateId']),
      2,
      'ws2-template',
      { key: 'triage.start', version: 1 },
    );
    expect(replay.body).toEqual(resolved.body);
    await stack.publishPending();
    const resolvedCaseId = String((resolved.body['case'] as Record<string, unknown>)['caseId']);
    for (const [index, item] of (
      resolved.body['startedWork'] as Array<Record<string, unknown>>
    ).entries()) {
      const claim = await stack.withOnlyFixtureDispatch(String(item['dispatchId']), () =>
        stack.post(
          '/v1/worker/claims',
          {},
          stack.worker('worker-1', `ws2-template-claim-${index}`),
        ),
      );
      expect(claim.status).toBe(201);
      expect(claim.body['parents']).toMatchObject({
        parentShape: 'run_plus_task',
        runId: item['runId'],
        caseId: resolvedCaseId,
        taskId: item['taskId'],
      });
      expect(claim.body['input']).toMatchObject({
        artifactId: accepted.request['artifactId'],
      });
    }

    const invalid = await acceptIntake(stack, 'ws2-template-invalid');
    const invalidId = String(invalid.response.body['intakeId']);
    const invalidCandidate = await proposeCreate(stack, invalidId, 1, 'ws2-template-invalid');
    const before = await atomicCounts(stack);
    const failed = await resolveCreate(
      stack,
      invalidId,
      String(invalidCandidate.body['candidateId']),
      2,
      'ws2-template-invalid',
      { key: 'triage.invalid', version: 1 },
    );
    expect(failed.status).toBe(400);
    expect(await atomicCounts(stack)).toEqual(before);
    const unresolved = await stack.ownerQuery(
      `SELECT lifecycle, resolved_case_id, current_decision_id
         FROM core.case_intakes
        WHERE tenant_id = $1::uuid AND intake_id = $2::uuid`,
      [stack.ids.tenantA, invalidId],
    );
    expect(unresolved.rows[0]).toMatchObject({
      lifecycle: 'resolving',
      resolved_case_id: null,
      current_decision_id: null,
    });

    const crash = await acceptIntake(stack, 'ws2-template-crash');
    const crashId = String(crash.response.body['intakeId']);
    const crashCandidate = await proposeCreate(stack, crashId, 1, 'ws2-template-crash');
    const beforeCrash = await atomicCounts(stack);
    process.env['AGENTDB_FAILPOINT'] = 'after_template_task_insert';
    try {
      const interrupted = await resolveCreate(
        stack,
        crashId,
        String(crashCandidate.body['candidateId']),
        2,
        'ws2-template-crash',
        { key: 'triage.start', version: 1 },
      );
      expect(interrupted.status).toBeGreaterThanOrEqual(400);
    } finally {
      delete process.env['AGENTDB_FAILPOINT'];
    }
    expect(await atomicCounts(stack)).toEqual(beforeCrash);
    const retried = await resolveCreate(
      stack,
      crashId,
      String(crashCandidate.body['candidateId']),
      2,
      'ws2-template-crash',
      { key: 'triage.start', version: 1 },
    );
    expect(retried.status).toBe(200);
    expect(retried.body['startedWork']).toHaveLength(2);
  });

  it('paginates arbitrary case granularity without graph-derived authority', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Long lived case' },
      stack.ada('ws2-granularity-case'),
    );
    const caseId = String(opened.body['caseId']);
    const taskIds: string[] = [];
    for (let index = 0; index < 12; index += 1) {
      const task = await stack.post(
        `/v1/cases/${caseId}/tasks`,
        { title: `Granular task ${index}` },
        stack.ada(`ws2-granularity-task-${index}`),
      );
      expect(task.status).toBe(201);
      taskIds.push(String(task.body['taskId']));
    }
    const linkedArtifact = await acceptIntake(stack, 'ws2-graph-linked-artifact');
    const artifactId = String(linkedArtifact.request['artifactId']);
    await stack.ownerQuery(
      `INSERT INTO core.artifact_links (
         tenant_id, link_id, artifact_id, object_id, rel
       ) VALUES
       ($1::uuid, gen_random_uuid(), $2::uuid, $3::uuid, 'case_evidence'),
       ($1::uuid, gen_random_uuid(), $2::uuid, $4::uuid, 'task_evidence')`,
      [stack.ids.tenantA, artifactId, caseId, taskIds[0]],
    );
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants (
         tenant_id, grant_id, principal_id, capability, scope
       ) VALUES (
         $1::uuid, gen_random_uuid(), $3::uuid, 'object.read',
         jsonb_build_object(
           'objectId', $2::text,
           'maxClassification', 'internal'
         )
       )`,
      [stack.ids.tenantA, artifactId, stack.ids.ada],
    );
    const extraCases = await Promise.all(
      [0, 1].map((index) =>
        stack.post(
          '/v1/cases',
          { title: `Sibling case ${index}` },
          stack.ada(`ws2-sibling-${index}`),
        ),
      ),
    );
    const parentId = randomUUID();
    const hiddenCaseId = randomUUID();
    const workspace = await stack.ownerQuery(
      `SELECT workspace_id FROM core.workspaces
        WHERE tenant_id = $1::uuid AND is_default`,
      [stack.ids.tenantA],
    );
    await stack.ownerQuery(
      `INSERT INTO core.object_types (type_key, display_name)
       VALUES ('business_object', 'Business object') ON CONFLICT DO NOTHING`,
    );
    await stack.ownerQuery(
      `INSERT INTO core.object_type_versions (type_key, type_version, contract)
       VALUES ('business_object', 1, '{"version":1}'::jsonb) ON CONFLICT DO NOTHING`,
    );
    await stack.ownerQuery(
      `INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
       VALUES ($1::uuid, $2::uuid, 'business_object', 1, $3::uuid),
              ($1::uuid, $4::uuid, 'case', 1, $3::uuid)`,
      [stack.ids.tenantA, parentId, workspace.rows[0]?.['workspace_id'], hiddenCaseId],
    );
    await stack.ownerQuery(
      `INSERT INTO core.cases (tenant_id, case_id, workspace_id, title, lifecycle)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'Hidden nested case', 'open')`,
      [stack.ids.tenantA, hiddenCaseId, workspace.rows[0]?.['workspace_id']],
    );
    await stack.ownerQuery(
      `INSERT INTO core.case_participants (
         tenant_id, participant_id, case_id, principal_id, role
       ) VALUES ($1::uuid, gen_random_uuid(), $2::uuid, $3::uuid, 'owner')`,
      [stack.ids.tenantA, hiddenCaseId, stack.ids.agent],
    );
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants (
         tenant_id, grant_id, principal_id, capability, scope
       ) VALUES (
         $1::uuid, gen_random_uuid(), $3::uuid, 'object.read',
         jsonb_build_object('objectId', $2::text, 'maxClassification', 'restricted')
       )`,
      [stack.ids.tenantA, parentId, stack.ids.ada],
    );
    const relatedCases = [caseId, ...extraCases.map((row) => String(row.body['caseId']))];
    for (const relatedCaseId of relatedCases) {
      await stack.ownerQuery(
        `INSERT INTO core.object_relationships (
           tenant_id, relationship_id, from_object_id, to_object_id, relationship_type
         ) VALUES ($1::uuid, gen_random_uuid(), $2::uuid, $3::uuid, 'belongs_to')`,
        [stack.ids.tenantA, relatedCaseId, parentId],
      );
    }
    await stack.ownerQuery(
      `INSERT INTO core.object_relationships (
         tenant_id, relationship_id, from_object_id, to_object_id, relationship_type
       ) VALUES ($1::uuid, gen_random_uuid(), $2::uuid, $3::uuid, 'contains')`,
      [stack.ids.tenantA, parentId, hiddenCaseId],
    );

    const seen = new Set<string>();
    const returnedIds: string[] = [];
    const returnedEdges: Array<Record<string, unknown>> = [];
    const returnedEdgeIds = new Set<string>();
    const graphBodies: string[] = [];
    const cursorPairs = new Set<string>();
    let pageIndex = 0;
    let after: string | undefined;
    let edgeAfter: string | undefined;
    do {
      const params = new URLSearchParams({ limit: '5', edgeLimit: '5' });
      if (after) params.set('after', after);
      if (edgeAfter) params.set('edgeAfter', edgeAfter);
      const page = await stack.get(
        `/v1/cases/${caseId}/graph?${params}`,
        stack.ada(`ws2-graph-${pageIndex}`),
      );
      expect(page.status).toBe(200);
      graphBodies.push(JSON.stringify(page.body));
      const nodes = page.body['nodes'] as Array<Record<string, unknown>>;
      expect(nodes.length).toBeLessThanOrEqual(5);
      if (pageIndex === 0) {
        expect(nodes).toHaveLength(5);
        expect(page.body['after']).toEqual(expect.any(String));
      }
      for (const node of nodes) {
        const nodeId = String(node['nodeId']);
        expect(seen.has(nodeId)).toBe(false);
        returnedIds.push(nodeId);
        seen.add(nodeId);
      }
      const edges = page.body['edges'] as Array<Record<string, unknown>>;
      expect(edges.length).toBeLessThanOrEqual(5);
      for (const edge of edges) {
        const edgeId = String(edge['edgeId']);
        expect(returnedEdgeIds.has(edgeId)).toBe(false);
        returnedEdgeIds.add(edgeId);
        returnedEdges.push(edge);
      }
      after = typeof page.body['after'] === 'string' ? page.body['after'] : undefined;
      edgeAfter = typeof page.body['edgeAfter'] === 'string' ? page.body['edgeAfter'] : undefined;
      if (after || edgeAfter) {
        const cursorPair = `${after ?? ''}|${edgeAfter ?? ''}`;
        expect(cursorPairs.has(cursorPair)).toBe(false);
        cursorPairs.add(cursorPair);
      }
      pageIndex += 1;
    } while (after || edgeAfter);
    expect(pageIndex).toBeGreaterThan(1);
    expect([...seen].filter((id) => id.startsWith('task:'))).toHaveLength(12);
    expect(seen.has(`object:${parentId}`)).toBe(true);
    expect(new Set(returnedIds).size).toBe(returnedIds.length);
    expect(returnedEdges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fromNodeId: `case:${caseId}`,
          toNodeId: `artifact:${artifactId}`,
          kind: 'case_evidence',
        }),
        expect.objectContaining({
          fromNodeId: `task:${taskIds[0]}`,
          toNodeId: `artifact:${artifactId}`,
          kind: 'task_evidence',
        }),
      ]),
    );
    expect(graphBodies.join('')).not.toContain(hiddenCaseId);
    const hidden = await stack.get(
      `/v1/cases/${hiddenCaseId}`,
      stack.ada('ws2-hidden-nested-case'),
    );
    expect(hidden.status).toBe(404);

    await stack.ownerQuery(
      `INSERT INTO core.artifact_links (
         tenant_id, link_id, artifact_id, object_id, rel
       )
       SELECT $1::uuid, gen_random_uuid(), $2::uuid, $3::uuid, 'fanout_evidence'
         FROM generate_series(1, 4100)`,
      [stack.ids.tenantA, artifactId, caseId],
    );
    const fanoutEdgeIds = new Set<string>();
    let fanoutAfter: string | undefined;
    do {
      const params = new URLSearchParams({
        limit: '5',
        after: 'end',
        edgeLimit: '1000',
      });
      if (fanoutAfter) params.set('edgeAfter', fanoutAfter);
      const page = await stack.get(
        `/v1/cases/${caseId}/graph?${params}`,
        stack.ada(`ws2-graph-fanout-${fanoutEdgeIds.size}`),
      );
      expect(page.status).toBe(200);
      expect(page.body['nodes']).toEqual([]);
      const edges = page.body['edges'] as Array<Record<string, unknown>>;
      expect(edges.length).toBeLessThanOrEqual(1000);
      for (const edge of edges) {
        if (edge['kind'] === 'fanout_evidence') {
          fanoutEdgeIds.add(String(edge['edgeId']));
        }
      }
      fanoutAfter = typeof page.body['edgeAfter'] === 'string' ? page.body['edgeAfter'] : undefined;
    } while (fanoutAfter);
    expect(fanoutEdgeIds.size).toBe(4100);
  });

  it('redacts intake and artifact graph nodes above caller clearance', async () => {
    const accepted = await acceptIntake(stack, 'ws2-restricted-graph', {
      classification: 'restricted',
    });
    const intakeId = String(accepted.response.body['intakeId']);
    const candidate = await proposeCreate(stack, intakeId, 1, 'ws2-restricted-graph');
    const resolved = await resolveCreate(
      stack,
      intakeId,
      String(candidate.body['candidateId']),
      2,
      'ws2-restricted-graph',
    );
    expect(resolved.status).toBe(200);
    const caseId = String((resolved.body['case'] as Record<string, unknown>)['caseId']);
    const graph = await stack.get(
      `/v1/cases/${caseId}/graph`,
      stack.ada('ws2-restricted-graph-read'),
    );
    expect(graph.status).toBe(200);
    expect(JSON.stringify(graph.body)).not.toContain(intakeId);
    expect(JSON.stringify(graph.body)).not.toContain(String(accepted.request['artifactId']));
  });

  it('proves intake through triage, resolution, graph, and timeline end to end', async () => {
    const accepted = await acceptIntake(stack, 'ws2-e2e');
    const intakeId = String(accepted.response.body['intakeId']);
    const triage = await stack.post(
      `/v1/case-intakes/${intakeId}/triage`,
      { installationId: stack.ids.installationA },
      stack.ada('ws2-e2e-triage'),
    );
    expect(triage.status).toBe(202);
    const candidate = await proposeCreate(stack, intakeId, 2, 'ws2-e2e');
    const resolved = await resolveCreate(
      stack,
      intakeId,
      String(candidate.body['candidateId']),
      3,
      'ws2-e2e',
    );
    expect(resolved.status).toBe(200);
    const caseId = String((resolved.body['case'] as Record<string, unknown>)['caseId']);
    const graph = await stack.get(`/v1/cases/${caseId}/graph`, stack.ada('ws2-e2e-graph'));
    expect(graph.status).toBe(200);
    expect(graph.body['nodes']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'intake', refId: intakeId }),
        expect.objectContaining({ kind: 'run', refId: triage.body['runId'] }),
      ]),
    );
    expect(graph.body['edges']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fromNodeId: `intake:${intakeId}`,
          toNodeId: `run:${String(triage.body['runId'])}`,
          kind: 'triage_run',
        }),
      ]),
    );
    const timeline = await stack.get(`/v1/cases/${caseId}/timeline`, stack.ada('ws2-e2e-timeline'));
    expect(timeline.status).toBe(200);
    expect(timeline.body['items']).toEqual(
      expect.arrayContaining([expect.objectContaining({ typeKey: 'intake.resolved' })]),
    );
    const rebuiltTriageRun = await stack.ownerQuery(
      `SELECT core.projection_candidate_v1(
         'run.lifecycle', $1::uuid, $2::uuid
       ) AS candidate`,
      [stack.ids.tenantA, triage.body['runId']],
    );
    expect(rebuiltTriageRun.rows[0]?.['candidate']).toMatchObject({
      projectionKey: 'run.lifecycle',
      scopeId: triage.body['runId'],
      sourcePosition: 1,
      state: { lifecycle: 'queued', version: 1 },
    });
    const rebuildCompatibility = await stack.ownerQuery(
      `SELECT bool_and(core.projection_reducer_accepts_event_v1(projection_key, type_key)) AS ok
         FROM (VALUES
           ('run.lifecycle', 'intake.triage.admitted'),
           ('case.lifecycle', 'intake.resolution.proposed'),
           ('case.lifecycle', 'intake.resolved')
         ) AS expected(projection_key, type_key)`,
    );
    expect(rebuildCompatibility.rows[0]?.['ok']).toBe(true);
  });

  it('rejects intake transitions after tenant suspension', async () => {
    const rejectable = await acceptIntake(stack, 'ws2-suspended-reject');
    const quarantinable = await acceptIntake(stack, 'ws2-suspended-quarantine');
    const suspension = await stack.post(
      `/v1/admin/tenants/${stack.ids.tenantA}/suspend`,
      { expectedVersion: 2 },
      platformHeaders('ws2-suspend-tenant'),
    );
    expect(suspension.status, JSON.stringify(suspension.body)).toBe(200);
    const rejected = await stack.post(
      `/v1/case-intakes/${String(rejectable.response.body['intakeId'])}/reject`,
      { expectedVersion: 1, reasonCode: 'suspended' },
      stack.ada('ws2-suspended-reject-command'),
    );
    const quarantined = await stack.post(
      `/v1/case-intakes/${String(quarantinable.response.body['intakeId'])}/quarantine`,
      { expectedVersion: 1, reasonCode: 'suspended' },
      stack.ada('ws2-suspended-quarantine-command'),
    );
    expect([400, 403]).toContain(rejected.status);
    expect([400, 403]).toContain(quarantined.status);
  });
});
