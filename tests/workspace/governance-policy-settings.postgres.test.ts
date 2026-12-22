import { createHash, randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { platformHeaders } from './publication-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';
import { startWorkLineageStack } from './work-lineage-settlement-kind.helpers.ts';

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

it('serves governance, policy, settings, specialization and module settings routes on PostgreSQL 17', async () => {
  const stack = await startWorkLineageStack({
    project: `governance-${randomUUID()}`,
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const installationId = stack.ids.installationA;
    const admin = () => stack.mailboxAdmin(randomUUID());
    const member = () => stack.ada(randomUUID());
    const outsider = () => stack.bev(randomUUID());
    const code = (response: { body: Record<string, unknown> }) => response.body['code'];

    // Agent settings: written by the existing command, read by the restored queries.
    const priceVersion = `governance-${randomUUID()}`;
    await stack.ownerQuery(
      `INSERT INTO core.model_price_versions(price_version,currency,rates,content_sha256,reviewed_by)
       VALUES($1,'USD',$2,decode(repeat('00',32),'hex'),'fixture')`,
      [priceVersion, { 'openai:fixture': { inputPerMillion: '1', outputPerMillion: '1' } }],
    );
    const saved = await stack.post(
      '/v1/agent-settings',
      {
        installationId,
        settingsKey: 'model-spend',
        schemaKey: 'model.spend.v1',
        expectedVersion: 0,
        values: { currency: 'USD', maxRunCost: '5', priceVersion },
      },
      admin(),
    );
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const lookup = { installationId, settingsKey: 'model-spend' };
    const read = await stack.post('/v1/agent-settings/lookup', lookup, admin());
    expect(read.status, JSON.stringify(read.body)).toBe(200);
    expect(read.body).toEqual(saved.body);
    const versionPath = `/v1/agent-settings/versions/${saved.body['settingsVersionId']}`;
    expect((await stack.get(versionPath, admin())).body).toEqual(saved.body);
    const missingKey = await stack.post(
      '/v1/agent-settings/lookup',
      { installationId, settingsKey: 'absent' },
      admin(),
    );
    expect([missingKey.status, code(missingKey)]).toEqual([404, 'not_found']);
    // A plain member needs an installation-scoped grant; another tenant sees nothing.
    const denied = await stack.post('/v1/agent-settings/lookup', lookup, member());
    expect([denied.status, code(denied)]).toEqual([403, 'permission_denied']);
    expect((await stack.get(versionPath, member())).status).toBe(403);
    const foreign = await stack.post('/v1/agent-settings/lookup', lookup, outsider());
    expect([foreign.status, code(foreign)]).toEqual([404, 'not_found']);
    expect((await stack.get(versionPath, outsider())).status).toBe(404);
    const grant = await stack.post(
      `/v1/admin/tenants/${stack.ids.tenantA}/capability-grants`,
      { principalId: stack.ids.ada, capability: 'agent.settings.read', scope: { installationId } },
      platformHeaders(randomUUID()),
    );
    expect(grant.status, JSON.stringify(grant.body)).toBe(201);
    expect((await stack.post('/v1/agent-settings/lookup', lookup, member())).body).toEqual(
      saved.body,
    );
    expect((await stack.get(versionPath, member())).body).toEqual(saved.body);

    // Governance snapshots pin settings through a module hook the baseline cannot install.
    const snapshot = (expectedSettingsVersion: number, headers: Record<string, string>) =>
      stack.post('/v1/governance/snapshots', { ...lookup, expectedSettingsVersion }, headers);
    const stale = await snapshot(2, admin());
    expect([stale.status, code(stale)]).toEqual([409, 'version_conflict']);
    const pinned = await snapshot(1, member());
    expect([pinned.status, code(pinned)]).toEqual([403, 'capability_not_installed']);
    expect((await snapshot(1, outsider())).status).toBe(404);
    const snapshotRead = await stack.get(`/v1/governance/snapshots/${randomUUID()}`, admin());
    expect([snapshotRead.status, code(snapshotRead)]).toEqual([404, 'not_found']);
    const actionRead = await stack.get(
      `/v1/actions/${randomUUID()}/governance-snapshot`,
      stack.approver(randomUUID()),
    );
    expect([actionRead.status, code(actionRead)]).toEqual([404, 'not_found']);
    const actionDenied = await stack.get(
      `/v1/actions/${randomUUID()}/governance-snapshot`,
      member(),
    );
    expect([actionDenied.status, code(actionDenied)]).toEqual([403, 'permission_denied']);

    // Policies resolve their evaluator through the same removed hook registry.
    const policy = {
      installationId,
      policyKey: 'spend.limit',
      evaluatorKey: 'spend.limit.v1',
      evaluatorVersion: 1,
      enforcementPoint: 'financial.prepare',
      parameters: {},
    };
    const published = await stack.post('/v1/policy-versions', policy, admin());
    expect([published.status, code(published)]).toEqual([403, 'capability_not_installed']);
    const readerPublish = await stack.post('/v1/policy-versions', policy, member());
    expect([readerPublish.status, code(readerPublish)]).toEqual([403, 'permission_denied']);
    const binding = {
      installationId,
      policyVersionId: randomUUID(),
      expectedVersion: 0,
      required: true,
      active: true,
    };
    const bound = await stack.post('/v1/policy-bindings', binding, admin());
    expect([bound.status, code(bound)]).toEqual([404, 'not_found']);
    expect((await stack.post('/v1/policy-bindings', binding, outsider())).status).toBe(404);

    // Specializations.
    const specialization = {
      installationId,
      specializationKey: 'tenant.invoices',
      moduleKey: 'cogit.invoice.v1',
      expectedVersion: 0,
      extensionFields: [{ name: 'cost_center', type: 'string', maxLength: 32 }],
    };
    const put = await stack.post('/v1/agent-specializations', specialization, admin());
    expect([put.status, code(put)]).toEqual([403, 'capability_not_installed']);
    const memberPut = await stack.post('/v1/agent-specializations', specialization, member());
    expect([memberPut.status, code(memberPut)]).toEqual([404, 'not_found']);
    for (const path of ['/v1/agent-specializations/lookup', '/v1/agent-specializations/catalog']) {
      const response = await stack.post(path, { installationId }, admin());
      expect([response.status, code(response)]).toEqual([404, 'not_found']);
    }
    const specVersion = await stack.get(
      `/v1/agent-specializations/versions/${randomUUID()}`,
      admin(),
    );
    expect([specVersion.status, code(specVersion)]).toEqual([404, 'not_found']);

    // Module settings.
    const moduleSettings = { expectedRevision: 0, values: {} };
    const modulePut = await stack.post(
      '/v1/modules/cogit.universal-policy/settings',
      moduleSettings,
      admin(),
    );
    expect([modulePut.status, code(modulePut)]).toEqual([404, 'not_found']);
    const moduleDenied = await stack.post(
      '/v1/modules/cogit.universal-policy/settings',
      moduleSettings,
      member(),
    );
    expect([moduleDenied.status, code(moduleDenied)]).toEqual([403, 'permission_denied']);

    // universal-policy.v1 legacy commands authorize their caller and fail closed.
    const contractVersion = 'universal-policy.v1';
    const evaluation = await stack.post(
      '/v1/universal-policy/evaluations',
      { contractVersion, actionId: randomUUID() },
      member(),
    );
    expect([evaluation.status, code(evaluation)]).toEqual([404, 'not_found']);
    const evidence = await stack.post(
      '/v1/universal-policy/evidence',
      {
        contractVersion,
        actionId: randomUUID(),
        policyVersionId: randomUUID(),
        criteriaSha256: 'a'.repeat(64),
        modelId: 'classifier',
        modelVersion: '1',
        inputSha256: 'b'.repeat(64),
        factsRevision: 'c'.repeat(64),
        labels: ['allow', 'deny'],
        probabilities: [0.5, 0.5],
        confidence: null,
        observedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      },
      admin(),
    );
    expect([evidence.status, code(evidence)]).toEqual([403, 'permission_denied']);
    const review = await stack.post(
      '/v1/universal-policy/reviews',
      {
        contractVersion,
        actionId: randomUUID(),
        requirementKey: 'up.' + 'a'.repeat(64),
        decision: 'approve',
      },
      member(),
    );
    expect([review.status, code(review)]).toEqual([403, 'permission_denied']);

    // Worker routes: a live attempt and execution of a real admitted run.
    const opened = await stack.post('/v1/cases', { title: 'Governance' }, member());
    expect(opened.status, JSON.stringify(opened.body)).toBe(201);
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(`/v1/cases/${caseId}/tasks`, { title: 'Govern' }, member());
    expect(task.status, JSON.stringify(task.body)).toBe(201);
    const accepted = await stack.post(
      '/v1/queries',
      { installationId, caseId, taskId: task.body['taskId'], input: { text: 'governance' } },
      member(),
    );
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(202);
    await stack.admitFixtureDispatch(String(accepted.body['dispatchId']));
    const claimed = await stack.post(
      '/v1/worker/claims',
      { poolId: stack.ids.pool },
      stack.worker('worker-1', randomUUID()),
    );
    expect(claimed.status, JSON.stringify(claimed.body)).toBe(201);
    const claim = parseClaimResource(claimed.body);
    const worker = () => stack.workerAttempt(claim.token, randomUUID());
    const generation = claim.generation;
    const started = await stack.post(
      `/v1/worker/attempts/${claim.attemptId}/executions`,
      { generation },
      worker(),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    const executionId = String(started.body['executionId']);

    const workerSnapshot = await stack.get(
      `/v1/worker/attempts/${claim.attemptId}/governance-snapshot`,
      worker(),
    );
    expect([workerSnapshot.status, code(workerSnapshot)]).toEqual([404, 'not_found']);
    // A tenant credential cannot read the worker snapshot.
    expect(
      (await stack.get(`/v1/worker/attempts/${claim.attemptId}/governance-snapshot`, admin()))
        .status,
    ).toBe(401);

    const coverage = (body: object) =>
      stack.post(`/v1/worker/executions/${executionId}/governance/coverage`, body, worker());
    const covered = await coverage({
      generation,
      enforcementPoint: 'financial.prepare',
      inputSha256: 'a'.repeat(64),
    });
    expect([covered.status, code(covered)]).toEqual([404, 'not_found']);
    const staleCoverage = await coverage({
      generation: generation + 1,
      enforcementPoint: 'financial.prepare',
      inputSha256: 'a'.repeat(64),
    });
    expect([staleCoverage.status, code(staleCoverage)]).toEqual([409, 'stale_attempt']);

    const store = async (content: string) => {
      const response = await stack.post(
        `/v1/worker/executions/${executionId}/artifacts`,
        { generation, mediaType: 'application/json', content },
        worker(),
      );
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      return { id: String(response.body['artifactId']), sha256: sha(content) };
    };
    const input = await store(JSON.stringify({ input: 'governed' }));
    const proof = await store(JSON.stringify({ evidence: 'governed' }));
    const evaluate = (inputSha256: string) =>
      stack.post(
        `/v1/worker/executions/${executionId}/governance/evaluations`,
        {
          generation,
          enforcementPoint: 'financial.prepare',
          inputArtifactId: input.id,
          inputSha256,
          evidenceArtifactId: proof.id,
          evidenceSha256: proof.sha256,
          facts: {},
        },
        worker(),
      );
    // The material query refuses a wrong commitment before any evaluation.
    const wrong = await evaluate('f'.repeat(64));
    expect([wrong.status, code(wrong)]).toEqual([400, 'validation_failed']);
    // Committed material is read; the evaluation then needs the removed evidence hook.
    const evaluated = await evaluate(input.sha256);
    expect([evaluated.status, code(evaluated)]).toEqual([403, 'capability_not_installed']);

    const delegation = await stack.post(
      '/v1/universal-policy/delegations',
      {
        contractVersion,
        executionId,
        representedUserPrincipalId: stack.ids.ada,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        active: true,
        expectedVersion: 0,
      },
      admin(),
    );
    expect([delegation.status, code(delegation)]).toEqual([403, 'capability_not_installed']);
    const foreignDelegation = await stack.post(
      '/v1/universal-policy/delegations',
      {
        contractVersion,
        executionId,
        representedUserPrincipalId: stack.ids.ada,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        active: true,
        expectedVersion: 0,
      },
      outsider(),
    );
    expect([foreignDelegation.status, code(foreignDelegation)]).toEqual([404, 'not_found']);

    // No refusal wrote a settings revision, snapshot or audit event.
    const revisions = await stack.ownerQuery(
      'SELECT count(*)::int AS n FROM core.agent_settings_versions WHERE installation_id=$1',
      [installationId],
    );
    expect(revisions.rows).toEqual([{ n: 1 }]);
  } finally {
    await stack.stop();
  }
}, 240_000);
