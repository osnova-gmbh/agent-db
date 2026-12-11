import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { platformHeaders } from './publication-stack.helpers.ts';
import {
  startGovernanceStack,
  migrateGovernanceFixture,
  installWorkerBindingFixtureStub,
  dropWorkerBindingFixtureStub,
  type GovernanceStack,
} from './governance-postgres.helpers.ts';
import {
  settingsValues,
  financialFacts,
  financialResult,
  financialManifest,
} from './governance-settings.fixture.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { claimHistorical199AndParse as claimAndParse } from './historical-claim.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';
import {
  installInvoicePackage,
  installUnrelatedPolicyPackage,
} from './invoice-package-install.helpers.ts';
let stack: GovernanceStack;
let original: Record<string, unknown>;
let snapshot: Record<string, unknown>;
let active: Awaited<ReturnType<typeof claimAndParse>>['resource'];
let executionId: string;
let manifest: Record<string, unknown>;
let evidence: Record<string, unknown>;
let processingSource: Awaited<ReturnType<typeof finalizeArtifactViaApi>>;
let extraction: Record<string, unknown>;
let admissionBody: Record<string, unknown> & {
  namespace: string;
  contentSha256: string;
  intake: Record<string, unknown>;
};
function artifactCommitment(item: Record<string, unknown>) {
  return {
    artifactId: item['artifactId'],
    sha256: item['sha256'],
    byteLength: item['byteLength'],
    mediaType: item['mediaType'],
  };
}
async function materials(facts = financialFacts()) {
  const result = await workerJson(
    financialResult(artifactCommitment(processingSource), artifactCommitment(extraction), facts),
  );
  const plan = await workerJson(
    financialManifest(
      stack.ids['tenantA']!,
      artifactCommitment(processingSource),
      artifactCommitment(extraction),
      artifactCommitment(result),
      facts,
    ),
  );
  return { result, plan };
}
const key = () => randomUUID();
async function settingsWrite(
  values: ReturnType<typeof settingsValues>,
  version: number,
  k = key(),
) {
  return stack.post(
    '/v1/agent-settings',
    {
      installationId: stack.ids['installationA'],
      settingsKey: 'invoice.processor',
      schemaKey: 'invoice.processor.v1',
      expectedVersion: version,
      values,
    },
    stack.mailboxAdmin(k),
  );
}
async function current() {
  const r = await stack.post(
    '/v1/agent-settings/lookup',
    { installationId: stack.ids['installationA'], settingsKey: 'invoice.processor' },
    stack.mailboxAdmin(key()),
  );
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
}
async function workerJson(content: object) {
  const r = await stack.post(
    `/v1/worker/executions/${executionId}/artifacts`,
    {
      generation: active.generation,
      mediaType: 'application/json',
      content: JSON.stringify(content),
    },
    stack.workerAttempt(active.token, key()),
  );
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
}
function evaluation(facts = financialFacts()) {
  return {
    generation: active.generation,
    enforcementPoint: 'financial.prepare',
    inputArtifactId: manifest['artifactId'],
    inputSha256: manifest['sha256'],
    evidenceArtifactId: evidence['artifactId'],
    evidenceSha256: evidence['sha256'],
    facts,
  };
}
describe('database-owned settings and deterministic policy governance', () => {
  beforeAll(async () => {
    // This suite repeatedly installs the immutable maxSchema199 invoice cohort.
    // Its final test separately proves the retained settings after forward upgrade.
    stack = await startGovernanceStack('settings', 18875, 199, {
      project: `invoice-governance-owned-${randomUUID().replaceAll('-', '')}`,
      port: await freeResourcePort(),
    });
    await installWorkerBindingFixtureStub(stack);
    await installInvoicePackage(stack);
    const r = await settingsWrite(settingsValues(stack), 0);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    original = r.body;
    const s = await stack.post(
      '/v1/governance/snapshots',
      {
        installationId: stack.ids['installationA'],
        settingsKey: 'invoice.processor',
        expectedSettingsVersion: 1,
      },
      stack.mailboxAdmin(key()),
    );
    expect(s.status, JSON.stringify(s.body)).toBe(201);
    snapshot = s.body;
    // Admit while the snapshot still matches current settings and policies. Later
    // revisions must not change this run's already pinned authority.
    processingSource = await finalizeArtifactViaApi(stack, 'PDF-policy-fixture', key(), {
      mediaType: 'application/pdf',
    });
    const envelope = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({ sourceArtifactId: processingSource.artifactId }),
      key(),
    );
    admissionBody = {
      namespace: 'invoice:test-account',
      sourceArtifactId: processingSource.artifactId,
      contentSha256: processingSource.sha256,
      configurationSha256: (snapshot['settings'] as Record<string, unknown>)['contentSha256'],
      installationId: stack.ids['installationA'],
      governanceSnapshotId: snapshot['snapshotId'],
      inputAttachments: [artifactCommitment(processingSource)],
      intake: {
        source: 'test',
        externalEventId: key(),
        artifactId: envelope.artifactId,
        artifact: {
          sha256: envelope.sha256,
          byteLength: envelope.byteLength,
          mediaType: envelope.mediaType,
          classification: envelope.classification,
        },
        sourceType: 'test.document',
      },
    };
    const admitted = await stack.post(
      '/v1/processing-items/admit',
      admissionBody,
      stack.mailboxAdmin(key()),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
  }, 180000);
  afterAll(async () => {
    await stack?.stop();
  }, 60000);
  it('stores typed settings and installs required deterministic policies', () => {
    expect(original['version']).toBe(1);
    const policies = snapshot['policies'] as Array<Record<string, unknown>>;
    expect(policies).toHaveLength(12);
    expect(
      policies.filter((item) =>
        ['intake.classify', 'invoice.match', 'financial.prepare'].includes(
          String(item['enforcementPoint']),
        ),
      ),
    ).toHaveLength(8);
    expect(String(original['contentSha256'])).toMatch(/^[a-f0-9]{64}$/);
  });
  it('prevents unauthorized changes and cross-tenant reads', async () => {
    const r = await stack.post(
      '/v1/agent-settings',
      {
        installationId: stack.ids['installationA'],
        settingsKey: 'invoice.processor',
        schemaKey: 'invoice.processor.v1',
        expectedVersion: 1,
        values: settingsValues(stack),
      },
      stack.ada(key()),
    );
    expect(r.status).toBe(403);
    const cross = await stack.get(
      `/v1/agent-settings/versions/${original['settingsVersionId']}`,
      stack.bev(key()),
    );
    expect(cross.status).toBe(404);
    await expect(
      stack.coordinatorQuery('UPDATE core.agent_settings SET version=999'),
    ).rejects.toThrow(/permission denied/);
  });
  it('scopes delegated settings authority to one installation within the same tenant', async () => {
    const row = await stack.ownerQuery(
      `SELECT d.publisher_id,encode(v.executable_sha256,'hex') executable_sha256,encode(v.manifest_sha256,'hex') manifest_sha256
      FROM core.agent_installations i JOIN core.agent_definitions d ON d.definition_id=i.definition_id JOIN core.agent_versions v ON v.version_id=i.version_id WHERE i.installation_id=$1`,
      [stack.ids['installationA']],
    );
    const def = await stack.post(
      '/v1/admin/agent-definitions',
      {
        publisherId: row.rows[0]['publisher_id'],
        stableKey: 'settings-isolated-agent',
        displayName: 'Second settings fixture',
      },
      platformHeaders(key()),
    );
    expect(def.status, JSON.stringify(def.body)).toBe(201);
    const version = await stack.post(
      `/v1/admin/agent-definitions/${def.body['definitionId']}/versions`,
      {
        versionLabel: '1.0.0',
        executableSha256: 'c'.repeat(64),
        manifestSha256: 'd'.repeat(64),
      },
      platformHeaders(key()),
    );
    expect(version.status, JSON.stringify(version.body)).toBe(201);
    const installation = await stack.post(
      '/v1/admin/installations',
      {
        tenantId: stack.ids['tenantA'],
        definitionId: def.body['definitionId'],
        versionId: version.body['versionId'],
        agentPrincipalId: stack.ids['agent'],
      },
      platformHeaders(key()),
    );
    expect(installation.status, JSON.stringify(installation.body)).toBe(201);
    await installUnrelatedPolicyPackage(stack, String(installation.body['installationId']));
    const unrelatedPolicy = {
      installationId: installation.body['installationId'],
      evaluatorKey: 'test.nonfinancial.v1',
      evaluatorVersion: 1,
      enforcementPoint: 'financial.prepare',
      parameters: {},
    };
    const ownPolicy = await stack.post(
      '/v1/policy-versions',
      { ...unrelatedPolicy, policyKey: 'test.nonfinancial.custom' },
      stack.mailboxAdmin(key()),
    );
    expect(ownPolicy.status, JSON.stringify(ownPolicy.body)).toBe(201);
    const crossInstallationPoison = await stack.post(
      '/v1/policy-versions',
      { ...unrelatedPolicy, policyKey: 'invoice.financial_limits.v1' },
      stack.mailboxAdmin(key()),
    );
    expect(crossInstallationPoison.status, JSON.stringify(crossInstallationPoison.body)).toBe(409);
    const historicalCrossPoison = await stack.ownerQuery(
      `INSERT INTO core.policy_versions(tenant_id,policy_id,version,evaluator_key,evaluator_version,enforcement_point,parameters,content_sha256,actor_principal_id,module_key,module_version,evaluator_export,evaluator_export_version)
       SELECT p.tenant_id,p.policy_id,(SELECT max(v.version)+1 FROM core.policy_versions v WHERE v.tenant_id=p.tenant_id AND v.policy_id=p.policy_id),
       'test.nonfinancial.v1',1,'financial.prepare','{}'::jsonb,decode(repeat('f',64),'hex'),$2,'cogit.governance-test','1.0.0','policy.evaluate','1.0.0'
       FROM core.policies p WHERE p.tenant_id=$1 AND p.policy_key='invoice.financial_limits.v1' RETURNING policy_version_id`,
      [stack.ids['tenantA'], stack.ids['a2-mailbox-admin']],
    );
    const crossInstallationBinding = await stack.post(
      '/v1/policy-bindings',
      {
        installationId: installation.body['installationId'],
        policyVersionId: historicalCrossPoison.rows[0]['policy_version_id'],
        expectedVersion: 0,
        required: true,
        active: true,
      },
      stack.mailboxAdmin(key()),
    );
    expect(crossInstallationBinding.status, JSON.stringify(crossInstallationBinding.body)).toBe(
      409,
    );
    await installInvoicePackage(stack, String(installation.body['installationId']));
    const values = settingsValues(stack);
    values.discovery.installation_id = String(installation.body['installationId']);
    const collision = await stack.post(
      '/v1/agent-settings',
      {
        installationId: installation.body['installationId'],
        settingsKey: 'invoice.processor',
        schemaKey: 'invoice.processor.v1',
        expectedVersion: 0,
        values,
      },
      stack.mailboxAdmin(key()),
    );
    expect(collision.status, JSON.stringify(collision.body)).toBe(400);
    values.discovery.namespace = 'invoice:second-agent';
    const created = await stack.post(
      '/v1/agent-settings',
      {
        installationId: installation.body['installationId'],
        settingsKey: 'invoice.processor',
        schemaKey: 'invoice.processor.v1',
        expectedVersion: 0,
        values,
      },
      stack.mailboxAdmin(key()),
    );
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
      SELECT $1,gen_random_uuid(),$2,x,jsonb_build_object('installationId',$3::text) FROM unnest(ARRAY['agent.settings.read','agent.settings.write']) x`,
      [stack.ids['tenantA'], stack.ids['a2-scanner'], stack.ids['installationA']],
    );
    const own = await stack.post(
      '/v1/agent-settings/lookup',
      { installationId: stack.ids['installationA'], settingsKey: 'invoice.processor' },
      stack.scanner(key()),
    );
    expect(own.status, JSON.stringify(own.body)).toBe(200);
    const other = await stack.post(
      '/v1/agent-settings/lookup',
      { installationId: installation.body['installationId'], settingsKey: 'invoice.processor' },
      stack.scanner(key()),
    );
    expect(other.status).toBe(403);
    const denied = await stack.post(
      '/v1/agent-settings',
      {
        installationId: installation.body['installationId'],
        settingsKey: 'invoice.processor',
        schemaKey: 'invoice.processor.v1',
        expectedVersion: 1,
        values,
      },
      stack.scanner(key()),
    );
    expect(denied.status).toBe(403);
  });
  it('distinguishes authorized legacy actions from missing and cross-tenant actions', async () => {
    const input = await finalizeArtifactViaApi(stack, '{"fixture":"legacy-action"}', key(), {
      mediaType: 'application/json',
    });
    const legacy = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'legacy-fixture',
        operation: 'succeed',
        idempotencyKey: key(),
        inputArtifactId: input.artifactId,
        inputSha256: input.sha256,
      },
      stack.ada(key()),
    );
    expect(legacy.status, JSON.stringify(legacy.body)).toBe(201);
    const path = `/v1/actions/${legacy.body['actionId']}/governance-snapshot`;
    const visible = await stack.get(path, stack.approver(key()));
    expect(visible.status, JSON.stringify(visible.body)).toBe(200);
    expect(visible.body).toEqual({ governed: false });
    const missing = await stack.get(
      `/v1/actions/${key()}/governance-snapshot`,
      stack.approver(key()),
    );
    expect(missing.status).toBe(404);
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
       VALUES($1,gen_random_uuid(),$2,'action.approve','{}'::jsonb)`,
      [stack.ids['tenantB'], stack.ids['bev']],
    );
    const crossTenant = await stack.get(path, stack.bev(key()));
    expect(crossTenant.status).toBe(404);
    const unauthorized = await stack.get(path, stack.ada(key()));
    expect(unauthorized.status).toBe(403);
  });
  it('replay emits one revision/event, stale writers fail, and historical revisions are immutable', async () => {
    const v = settingsValues(stack);
    v.discovery.poll_interval_seconds = 600;
    const k = key();
    const first = await settingsWrite(v, 1, k);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const replay = await settingsWrite(v, 1, k);
    expect(replay.body).toEqual(first.body);
    const stale = await settingsWrite(v, 1);
    expect(stale.status).toBe(409);
    const events = await stack.ownerQuery(
      "SELECT count(*)::int n FROM core.events WHERE type_key='agent.settings.changed' AND payload->>'settingsVersionId'=$1",
      [first.body['settingsVersionId']],
    );
    expect(events.rows[0]['n']).toBe(1);
    await expect(
      stack.ownerQuery(
        'UPDATE core.agent_settings_versions SET values=values WHERE settings_version_id=$1',
        [original['settingsVersionId']],
      ),
    ).rejects.toThrow(/invalid_transition/);
  });
  it('rejects invalid/null/oversized values without creating a version or event', async () => {
    const cur = await current();
    const values = settingsValues(stack);
    (values.discovery as unknown as Record<string, unknown>)['poll_interval_seconds'] = null;
    const r = await settingsWrite(values, Number(cur['version']));
    expect(r.status).toBe(400);
    expect((await current())['version']).toBe(cur['version']);
    const invalidWeights = settingsValues(stack);
    invalidWeights.matching.transactions.feature_weights.reference_purpose = '0.9';
    const w = await settingsWrite(invalidWeights, Number(cur['version']));
    expect(w.status).toBe(400);
    expect((await current())['version']).toBe(cur['version']);
    const direct = settingsValues(stack) as unknown as Record<string, Record<string, unknown>>;
    delete direct['discovery']!['poll_interval_seconds'];
    await expect(
      stack.tenantCommand(
        stack.ids['a2-mailbox-admin']!,
        stack.ids['tenantA']!,
        'agent.settings.put',
        {
          installationId: stack.ids['installationA'],
          settingsKey: 'invoice.processor',
          schemaKey: 'invoice.processor.v1',
          expectedVersion: cur['version'],
          values: direct,
        },
      ),
    ).rejects.toThrow(/validation_failed/);
    expect((await current())['version']).toBe(cur['version']);
  });
  it('pins old settings/policies while new snapshots use new revisions', async () => {
    const cur = await current();
    const v = settingsValues(stack);
    v.financial.max_invoice_amount = '155.00';
    const r = await settingsWrite(v, Number(cur['version']));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const old = await stack.get(
      `/v1/governance/snapshots/${snapshot['snapshotId']}`,
      stack.mailboxAdmin(key()),
    );
    expect(
      (
        (old.body['settings'] as Record<string, unknown>)['values'] as ReturnType<
          typeof settingsValues
        >
      ).financial.max_invoice_amount,
    ).toBe('160.00');
    const fresh = await stack.post(
      '/v1/governance/snapshots',
      {
        installationId: stack.ids['installationA'],
        settingsKey: 'invoice.processor',
        expectedSettingsVersion: r.body['version'],
      },
      stack.mailboxAdmin(key()),
    );
    expect(fresh.status).toBe(201);
    expect(
      (
        (fresh.body['settings'] as Record<string, unknown>)['values'] as ReturnType<
          typeof settingsValues
        >
      ).financial.max_invoice_amount,
    ).toBe('155.00');
  });
  it('rejects unknown evaluators and prevents disabling required safeguards', async () => {
    const unknown = await stack.post(
      '/v1/policy-versions',
      {
        installationId: stack.ids['installationA'],
        policyKey: 'test.unknown',
        evaluatorKey: 'execute.sql',
        evaluatorVersion: 1,
        enforcementPoint: 'financial.prepare',
        parameters: {},
      },
      stack.mailboxAdmin(key()),
    );
    expect(unknown.status).toBe(403);
    expect(unknown.body['code']).toBe('capability_not_installed');
    for (const poisonDefinition of [
      {
        evaluatorKey: 'governance.required_evidence.v1',
        enforcementPoint: 'financial.prepare',
        parameters: {},
      },
      {
        evaluatorKey: 'invoice.financial_limits.v1',
        enforcementPoint: 'financial.prepare',
        parameters: { operations: ['voucher_assignment'] },
      },
      {
        evaluatorKey: 'invoice.required_evidence.match.v1',
        enforcementPoint: 'invoice.match',
        parameters: {},
      },
    ]) {
      const poison = await stack.post(
        '/v1/policy-versions',
        {
          installationId: stack.ids['installationA'],
          policyKey: 'invoice.financial_limits.v1',
          evaluatorVersion: 1,
          ...poisonDefinition,
        },
        stack.mailboxAdmin(key()),
      );
      expect(poison.status, JSON.stringify(poison.body)).toBe(409);
    }
    const policy = (snapshot['policies'] as Array<Record<string, unknown>>).find(
      (item) => item['policyKey'] === 'invoice.financial_limits.v1',
    )!;
    const disable = await stack.post(
      '/v1/policy-bindings',
      {
        installationId: stack.ids['installationA'],
        policyVersionId: policy['policyVersionId'],
        expectedVersion: 1,
        required: false,
        active: false,
      },
      stack.mailboxAdmin(key()),
    );
    expect(disable.status).toBe(409);
    // Simulate a malformed version persisted before the guard was repaired.
    // Binding must independently reject it rather than trusting publication.
    const poisoned = await stack.ownerQuery(
      `INSERT INTO core.policy_versions(tenant_id,policy_id,version,evaluator_key,evaluator_version,enforcement_point,parameters,content_sha256,actor_principal_id,module_key,module_version,evaluator_export,evaluator_export_version)
       SELECT old.tenant_id,old.policy_id,(SELECT max(v.version)+1 FROM core.policy_versions v WHERE v.tenant_id=old.tenant_id AND v.policy_id=old.policy_id),
       'governance.required_evidence.v1',1,'financial.prepare','{}'::jsonb,decode(repeat('e',64),'hex'),old.actor_principal_id,old.module_key,old.module_version,old.evaluator_export,old.evaluator_export_version
       FROM core.policy_versions old WHERE old.tenant_id=$1 AND old.policy_version_id=$2 RETURNING policy_version_id`,
      [stack.ids['tenantA'], policy['policyVersionId']],
    );
    for (const enabled of [true, false]) {
      const rebinding = await stack.post(
        '/v1/policy-bindings',
        {
          installationId: stack.ids['installationA'],
          policyVersionId: poisoned.rows[0]['policy_version_id'],
          expectedVersion: 1,
          required: enabled,
          active: enabled,
        },
        stack.mailboxAdmin(key()),
      );
      expect(rebinding.status, JSON.stringify(rebinding.body)).toBe(409);
    }
    const modern = (snapshot['policies'] as Array<Record<string, unknown>>).find(
      (item) => item['policyKey'] === 'invoice.financial-limits',
    )!;
    const replaceModern = await stack.post(
      '/v1/policy-versions',
      {
        installationId: stack.ids['installationA'],
        policyKey: modern['policyKey'],
        evaluatorKey: 'governance.required_evidence.v1',
        evaluatorVersion: 1,
        enforcementPoint: 'financial.prepare',
        parameters: {},
      },
      stack.mailboxAdmin(key()),
    );
    expect(replaceModern.status, JSON.stringify(replaceModern.body)).toBe(409);
    const disableModern = await stack.post(
      '/v1/policy-bindings',
      {
        installationId: stack.ids['installationA'],
        policyVersionId: modern['policyVersionId'],
        expectedVersion: 1,
        required: false,
        active: false,
      },
      stack.mailboxAdmin(key()),
    );
    expect(disableModern.status, JSON.stringify(disableModern.body)).toBe(409);
    const retained = await stack.ownerQuery(
      'SELECT policy_version_id,version,required,active FROM core.policy_bindings WHERE tenant_id=$1 AND binding_id=$2',
      [stack.ids['tenantA'], policy['bindingId']],
    );
    expect(retained.rows).toEqual([
      {
        policy_version_id: policy['policyVersionId'],
        version: '1',
        required: true,
        active: true,
      },
    ]);
  });
  it('publishes and activates policies with immutable binding history and one replay-safe event', async () => {
    const publish = await stack.post(
      '/v1/policy-versions',
      {
        installationId: stack.ids['installationA'],
        policyKey: 'invoice.assignment.evidence',
        evaluatorKey: 'governance.required_evidence.v1',
        evaluatorVersion: 1,
        enforcementPoint: 'financial.prepare',
        parameters: { operations: ['voucher_assignment'] },
      },
      stack.mailboxAdmin(key()),
    );
    expect(publish.status, JSON.stringify(publish.body)).toBe(201);
    const body = {
      installationId: stack.ids['installationA'],
      policyVersionId: publish.body['policyVersionId'],
      expectedVersion: 0,
      required: true,
      active: true,
    };
    const k = key();
    const bound = await stack.post('/v1/policy-bindings', body, stack.mailboxAdmin(k));
    expect(bound.status, JSON.stringify(bound.body)).toBe(200);
    const replay = await stack.post('/v1/policy-bindings', body, stack.mailboxAdmin(k));
    expect(replay.body).toEqual(bound.body);
    const events = await stack.ownerQuery(
      "SELECT count(*)::int n FROM core.events WHERE type_key='policy.binding.changed' AND payload->>'bindingId'=$1",
      [bound.body['bindingId']],
    );
    expect(events.rows[0]['n']).toBe(1);
    const old = await stack.get(
      `/v1/governance/snapshots/${snapshot['snapshotId']}`,
      stack.mailboxAdmin(key()),
    );
    expect(old.body['policies']).toHaveLength(12);
    const fresh = await stack.post(
      '/v1/governance/snapshots',
      {
        installationId: stack.ids['installationA'],
        settingsKey: 'invoice.processor',
        expectedSettingsVersion: (await current())['version'],
      },
      stack.mailboxAdmin(key()),
    );
    expect(fresh.status, JSON.stringify(fresh.body)).toBe(201);
    expect(fresh.body['policies']).toHaveLength(13);
    await expect(
      stack.ownerQuery('UPDATE core.policy_binding_versions SET active=false WHERE binding_id=$1', [
        bound.body['bindingId'],
      ]),
    ).rejects.toThrow(/invalid_transition/);
  });
  it('activates database polling cadence and resets only paging after a drained boundary change', async () => {
    let cur = await current();
    const values = structuredClone(cur['values']) as ReturnType<typeof settingsValues>;
    values.discovery.poll_interval_seconds = 90;
    const write = await settingsWrite(values, Number(cur['version']));
    expect(write.status, JSON.stringify(write.body)).toBe(200);
    const source =
      'gmail:' +
      createHash('sha256')
        .update(
          JSON.stringify([
            stack.ids['tenantA'],
            values.discovery.connection_id,
            values.discovery.mailbox,
          ]),
        )
        .digest('hex');
    const checkpointKey = createHash('sha256')
      .update(JSON.stringify([source, values.discovery.mailbox_checkpoint_id]))
      .digest('hex');
    const registered = await stack.post(
      '/v1/mailbox-sources',
      {
        source,
        namespace: values.discovery.namespace,
        checkpointKey,
        scannerPrincipalId: stack.ids['a2-scanner'],
      },
      stack.mailboxAdmin(key()),
    );
    expect(registered.status, JSON.stringify(registered.body)).toBe(201);
    const sourceId = registered.body['sourceId'];
    const claimed = await stack.post(
      `/v1/mailbox-sources/${sourceId}/scan-claims`,
      {},
      stack.scanner(key()),
    );
    expect(claimed.status, JSON.stringify(claimed.body)).toBe(201);
    values.discovery.start_after_epoch_seconds += 3600;
    values.discovery.scan_generation += 1;
    const activeBoundary = await settingsWrite(values, Number(write.body['version']));
    expect(activeBoundary.status, JSON.stringify(activeBoundary.body)).toBe(409);
    const completion = await stack.post(
      `/v1/mailbox-sources/${sourceId}/scan-completions`,
      {
        jobId: claimed.body['jobId'],
        deliveryGeneration: claimed.body['deliveryGeneration'],
        expectedVersion: 0,
        state: { historyId: 'safe-test-cursor' },
        attachments: [],
      },
      stack.scanner(key()),
    );
    expect(completion.status, JSON.stringify(completion.body)).toBe(200);
    const delayed = await stack.ownerQuery(
      `SELECT extract(epoch FROM j.start_after-s.last_scan_completed_at) seconds,s.poll_interval_seconds
      FROM core.mailbox_queue_sources s JOIN pgboss.job j ON j.name=$2 WHERE s.source_id=$1 AND j.state='created' ORDER BY j.start_after DESC LIMIT 1`,
      [sourceId, registered.body['scanQueue']],
    );
    expect(Number(delayed.rows[0]['seconds'])).toBeGreaterThan(89);
    expect(Number(delayed.rows[0]['seconds'])).toBeLessThan(91);
    // The exclusive queue permits one pending delivery. Simulate an existing
    // recovery delivery becoming early relative to the activated cadence.
    const fakeCron = await stack.queueFixtureQuery(
      `UPDATE pgboss.job SET start_after=clock_timestamp() WHERE name=$1 AND state='created' RETURNING id`,
      [registered.body['scanQueue']],
    );
    const early = await stack.post(
      `/v1/mailbox-sources/${sourceId}/scan-claims`,
      {},
      stack.scanner(key()),
    );
    expect(early.status, JSON.stringify(early.body)).toBe(204);
    const acknowledged = await stack.ownerQuery('SELECT state FROM pgboss.job WHERE id=$1', [
      fakeCron.rows[0]['id'],
    ]);
    expect(acknowledged.rows[0]['state']).toBe('completed');
    const replacement = await stack.ownerQuery(
      `SELECT abs(extract(epoch FROM j.start_after-s.scan_not_before))<0.001 AS at_due,count(*) OVER()::int pending
       FROM pgboss.job j JOIN core.mailbox_queue_sources s ON s.source_id=$1
       WHERE j.name=$2 AND j.state='created'`,
      [sourceId, registered.body['scanQueue']],
    );
    expect(replacement.rows).toEqual([{ at_due: true, pending: 1 }]);
    cur = await current();
    values.discovery.poll_interval_seconds = 60;
    const changed = await settingsWrite(values, Number(cur['version']));
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    const activated = await stack.ownerQuery(
      `SELECT checkpoint_key,scan_generation,extract(epoch FROM scan_not_before-last_scan_completed_at) seconds FROM core.mailbox_queue_sources WHERE source_id=$1`,
      [sourceId],
    );
    expect(activated.rows[0]['checkpoint_key']).toBe(checkpointKey);
    expect(Number(activated.rows[0]['scan_generation'])).toBe(2);
    expect(Number(activated.rows[0]['seconds'])).toBe(60);
    const paging = await stack.ownerQuery(
      'SELECT state FROM core.discovery_checkpoints WHERE tenant_id=$1 AND namespace=$2 AND checkpoint_key=$3',
      [stack.ids['tenantA'], values.discovery.namespace, checkpointKey],
    );
    expect(paging.rows[0]['state']).toMatchObject({
      pending_messages: [],
      next_page_token: null,
      source_artifact: null,
    });
    expect(paging.rows[0]['state']).not.toHaveProperty('historyId');
  });
  it('admits with exact snapshot and worker reads only its canonical pinned revision', async () => {
    const body = admissionBody;
    const admitted = await stack.post(
      '/v1/processing-items/admit',
      body,
      stack.mailboxAdmin(key()),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    expect(admitted.body['governanceSnapshotId']).toBe(snapshot['snapshotId']);
    const lookup = await stack.post(
      '/v1/processing-items/lookup',
      { namespace: body.namespace, contentSha256: body.contentSha256 },
      stack.mailboxAdmin(key()),
    );
    expect(lookup.status, JSON.stringify(lookup.body)).toBe(200);
    expect(lookup.body['governanceSnapshotId']).toBe(snapshot['snapshotId']);
    const duplicate = await stack.post(
      '/v1/processing-items/admit',
      { ...body, intake: { ...body.intake, externalEventId: key() } },
      stack.mailboxAdmin(key()),
    );
    expect(duplicate.status, JSON.stringify(duplicate.body)).toBe(202);
    expect(duplicate.body['runId']).toBe(admitted.body['runId']);
    expect(duplicate.body['governanceSnapshotId']).toBe(snapshot['snapshotId']);
    const live = await current();
    const fresh = await stack.post(
      '/v1/governance/snapshots',
      {
        installationId: stack.ids['installationA'],
        settingsKey: 'invoice.processor',
        expectedSettingsVersion: live['version'],
      },
      stack.mailboxAdmin(key()),
    );
    expect(fresh.status).toBe(201);
    const replacement = await stack.post(
      '/v1/processing-items/admit',
      {
        ...body,
        configurationSha256: live['contentSha256'],
        governanceSnapshotId: fresh.body['snapshotId'],
        intake: { ...body.intake, externalEventId: key() },
      },
      stack.mailboxAdmin(key()),
    );
    expect(replacement.status, JSON.stringify(replacement.body)).toBe(409);

    active = (await claimAndParse(stack, String(admitted.body['dispatchId']), key())).resource;
    const started = await stack.post(
      `/v1/worker/attempts/${active.attemptId}/executions`,
      { generation: active.generation },
      stack.workerAttempt(active.token, key()),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    executionId = String(started.body['executionId']);
    const pinned = await stack.get(
      `/v1/worker/attempts/${active.attemptId}/governance-snapshot`,
      stack.workerAttempt(active.token, key()),
    );
    expect(pinned.status, JSON.stringify(pinned.body)).toBe(200);
    expect(pinned.body['snapshotId']).toBe(snapshot['snapshotId']);
    extraction = await workerJson({ schema: 'fixture-extraction' });
    const material = await materials();
    manifest = material.plan;
    evidence = material.result;
  });
  it('coverage reports missing requirements then server evaluations cover each pinned policy once', async () => {
    const coverageBody = {
      generation: active.generation,
      enforcementPoint: 'financial.prepare',
      inputSha256: manifest['sha256'],
    };
    const before = await stack.post(
      `/v1/worker/executions/${executionId}/governance/coverage`,
      coverageBody,
      stack.workerAttempt(active.token, key()),
    );
    expect(before.status, JSON.stringify(before.body)).toBe(200);
    expect(before.body['allowed']).toBe(false);
    expect(before.body['missingBindingIds']).toHaveLength(4);
    const k = key();
    const result = await stack.post(
      `/v1/worker/executions/${executionId}/governance/evaluations`,
      evaluation(),
      stack.workerAttempt(active.token, k),
    );
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    expect(
      (result.body['evaluations'] as Array<Record<string, unknown>>).map((x) => x['outcome']),
    ).toEqual(['allowed', 'allowed', 'allowed', 'allowed']);
    const replay = await stack.post(
      `/v1/worker/executions/${executionId}/governance/evaluations`,
      evaluation(),
      stack.workerAttempt(active.token, k),
    );
    expect(replay.body).toEqual(result.body);
    const after = await stack.post(
      `/v1/worker/executions/${executionId}/governance/coverage`,
      coverageBody,
      stack.workerAttempt(active.token, key()),
    );
    expect(after.body['allowed']).toBe(true);
    const events = await stack.ownerQuery(
      "SELECT count(*)::int n FROM core.events WHERE type_key='policy.evaluated' AND payload->>'inputSha256'=$1",
      [manifest['sha256']],
    );
    expect(events.rows[0]['n']).toBe(4);
  });
  it('requires the exact interchangeable decision code and rejects impossible margins', async () => {
    for (const scenario of [
      {
        reason: 'not_interchangeable_transactions',
        margin: '0',
        canonical: 'unique_candidate',
        outcome: 'denied',
      },
      {
        reason: 'interchangeable_transactions',
        margin: '0',
        canonical: 'interchangeable_transactions',
        outcome: 'allowed',
      },
      { reason: 'matched_unique', margin: '1.5', canonical: 'unique_candidate', outcome: 'denied' },
    ]) {
      const facts = {
        ...financialFacts(),
        match_margin: scenario.margin,
        match_reason: scenario.canonical,
      };
      const resultJson = financialResult(
        artifactCommitment(processingSource),
        artifactCommitment(extraction),
        facts,
      );
      resultJson.transaction_decision.reason_codes = [scenario.reason];
      const result = await workerJson(resultJson);
      const plan = await workerJson(
        financialManifest(
          stack.ids['tenantA']!,
          artifactCommitment(processingSource),
          artifactCommitment(extraction),
          artifactCommitment(result),
          facts,
        ),
      );
      const response = await stack.post(
        `/v1/worker/executions/${executionId}/governance/evaluations`,
        {
          ...evaluation(facts),
          inputArtifactId: plan['artifactId'],
          inputSha256: plan['sha256'],
          evidenceArtifactId: result['artifactId'],
          evidenceSha256: result['sha256'],
        },
        stack.workerAttempt(active.token, key()),
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const matched = (response.body['evaluations'] as Array<Record<string, unknown>>).find(
        (item) => item['evaluatorKey'] === 'invoice.match.v1',
      );
      expect(matched?.['outcome']).toBe(scenario.outcome);
    }
  });
  it('records denial and rejects changed facts or invalid evidence against an existing commitment', async () => {
    const altered = evaluation({ ...financialFacts(), bookkeeping_amount: '151.00' });
    const conflict = await stack.post(
      `/v1/worker/executions/${executionId}/governance/evaluations`,
      altered,
      stack.workerAttempt(active.token, key()),
    );
    expect(conflict.status).toBe(400);
    const deniedMaterial = await materials({ ...financialFacts(), bookkeeping_amount: '151.00' });
    const deniedManifest = deniedMaterial.plan;
    const deny = await stack.post(
      `/v1/worker/executions/${executionId}/governance/evaluations`,
      {
        ...altered,
        inputArtifactId: deniedManifest['artifactId'],
        inputSha256: deniedManifest['sha256'],
        evidenceArtifactId: deniedMaterial.result['artifactId'],
        evidenceSha256: deniedMaterial.result['sha256'],
      },
      stack.workerAttempt(active.token, key()),
    );
    expect(deny.status, JSON.stringify(deny.body)).toBe(200);
    expect(
      (deny.body['evaluations'] as Array<Record<string, unknown>>).some(
        (x) => x['outcome'] === 'denied',
      ),
    ).toBe(true);
    const bad = await stack.post(
      `/v1/worker/executions/${executionId}/governance/evaluations`,
      { ...evaluation(), evidenceSha256: '0'.repeat(64) },
      stack.workerAttempt(active.token, key()),
    );
    expect(bad.status).toBe(400);
  });

  it('enforces the pinned policy set inside action preparation and supplies the same revision to the approver', async () => {
    await stack.ownerQuery(`INSERT INTO core.provider_operations(provider,operation,idempotent,has_status_lookup,requires_approval,risk_class)
      VALUES('lexware','voucher_ingestion',true,true,true,'high') ON CONFLICT DO NOTHING`);
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
      SELECT tenant_id,gen_random_uuid(),worker_principal_id,'action.execute','{}'::jsonb FROM core.work_attempts WHERE attempt_id=$1`,
      [active.attemptId],
    );
    const plain = {
      generation: active.generation,
      provider: 'lexware',
      credentialAccount: financialFacts().credential_account,
      operation: 'voucher_ingestion',
      idempotencyKey: key(),
      inputSha256: manifest['sha256'],
      inputArtifactId: manifest['artifactId'],
      inputAttachments: [
        artifactCommitment(processingSource),
        artifactCommitment(extraction),
        artifactCommitment(evidence),
      ],
    };
    const bypass = await stack.post(
      `/v1/worker/executions/${executionId}/actions`,
      plain,
      stack.workerAttempt(active.token, key()),
    );
    expect(bypass.status, JSON.stringify(bypass.body)).toBe(403);
    const stageFacts = {
      ...financialFacts(),
      operation: 'read_only',
      bookkeeping_amount: '0',
      bookkeeping_currency: 'XXX',
    };
    for (const point of ['intake.classify', 'invoice.match']) {
      const covered = await stack.post(
        `/v1/worker/executions/${executionId}/governance/evaluations`,
        {
          generation: active.generation,
          enforcementPoint: point,
          inputArtifactId: evidence['artifactId'],
          inputSha256: evidence['sha256'],
          evidenceArtifactId: evidence['artifactId'],
          evidenceSha256: evidence['sha256'],
          facts: stageFacts,
        },
        stack.workerAttempt(active.token, key()),
      );
      expect(covered.status, JSON.stringify(covered.body)).toBe(200);
      const decisions = covered.body['evaluations'] as Array<Record<string, unknown>>;
      expect(decisions).toHaveLength(2);
      expect(decisions.every((item) => item['outcome'] === 'allowed')).toBe(true);
    }
    const approved = await stack.post(
      `/v1/worker/executions/${executionId}/actions`,
      {
        ...plain,
        governanceSnapshotId: snapshot['snapshotId'],
        governanceFacts: financialFacts(),
        evidenceArtifactId: evidence['artifactId'],
        evidenceSha256: evidence['sha256'],
      },
      stack.workerAttempt(active.token, key()),
    );
    expect(approved.status, JSON.stringify(approved.body)).toBe(201);
    const pinned = await stack.get(
      `/v1/actions/${approved.body['actionId']}/governance-snapshot`,
      stack.approver(key()),
    );
    expect(pinned.status, JSON.stringify(pinned.body)).toBe(200);
    expect(pinned.body['governed']).toBe(true);
    expect(pinned.body['snapshotId']).toBe(snapshot['snapshotId']);
    const values = (pinned.body['settings'] as Record<string, unknown>)['values'] as ReturnType<
      typeof settingsValues
    >;
    expect(values.financial.max_invoice_amount).toBe('160.00');
    const deniedMaterial = await materials({ ...financialFacts(), bookkeeping_amount: '151.00' });
    const deniedManifest = deniedMaterial.plan;
    const denied = await stack.post(
      `/v1/worker/executions/${executionId}/actions`,
      {
        ...plain,
        idempotencyKey: key(),
        inputArtifactId: deniedManifest['artifactId'],
        inputSha256: deniedManifest['sha256'],
        inputAttachments: [
          artifactCommitment(processingSource),
          artifactCommitment(extraction),
          artifactCommitment(deniedMaterial.result),
        ],
        governanceSnapshotId: snapshot['snapshotId'],
        governanceFacts: { ...financialFacts(), bookkeeping_amount: '151.00' },
        evidenceArtifactId: deniedMaterial.result['artifactId'],
        evidenceSha256: deniedMaterial.result['sha256'],
      },
      stack.workerAttempt(active.token, key()),
    );
    expect(denied.status, JSON.stringify(denied.body)).toBe(403);
    const count = await stack.ownerQuery(
      "SELECT count(*)::int n FROM core.actions WHERE provider='lexware' AND input_sha256=decode($1,'hex')",
      [deniedManifest['sha256']],
    );
    expect(count.rows[0]['n']).toBe(0);
  });
  it('requires earlier policy coverage and persists operation-based nonapplicability', async () => {
    const policy = await stack.post(
      '/v1/policy-versions',
      {
        installationId: stack.ids['installationA'],
        policyKey: 'invoice.match.evidence',
        evaluatorKey: 'invoice.required_evidence.match.v1',
        evaluatorVersion: 1,
        enforcementPoint: 'invoice.match',
        parameters: {},
      },
      stack.mailboxAdmin(key()),
    );
    expect(policy.status, JSON.stringify(policy.body)).toBe(201);
    const binding = await stack.post(
      '/v1/policy-bindings',
      {
        installationId: stack.ids['installationA'],
        policyVersionId: policy.body['policyVersionId'],
        expectedVersion: 0,
        required: true,
        active: true,
      },
      stack.mailboxAdmin(key()),
    );
    expect(binding.status).toBe(200);
    const cur = await current();
    const pinned = await stack.post(
      '/v1/governance/snapshots',
      {
        installationId: stack.ids['installationA'],
        settingsKey: 'invoice.processor',
        expectedSettingsVersion: cur['version'],
      },
      stack.mailboxAdmin(key()),
    );
    expect(pinned.status).toBe(201);
    processingSource = await finalizeArtifactViaApi(stack, 'PDF-second-policy-run', key(), {
      mediaType: 'application/pdf',
    });
    const envelope = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({ sourceArtifactId: processingSource.artifactId }),
      key(),
    );
    const admitted = await stack.post(
      '/v1/processing-items/admit',
      {
        namespace: 'invoice:test-account',
        sourceArtifactId: processingSource.artifactId,
        contentSha256: processingSource.sha256,
        configurationSha256: cur['contentSha256'],
        installationId: stack.ids['installationA'],
        governanceSnapshotId: pinned.body['snapshotId'],
        inputAttachments: [artifactCommitment(processingSource)],
        intake: {
          source: 'test',
          externalEventId: key(),
          artifactId: envelope.artifactId,
          artifact: {
            sha256: envelope.sha256,
            byteLength: envelope.byteLength,
            mediaType: envelope.mediaType,
            classification: envelope.classification,
          },
          sourceType: 'test.document',
        },
      },
      stack.mailboxAdmin(key()),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    active = (await claimAndParse(stack, String(admitted.body['dispatchId']), key())).resource;
    const started = await stack.post(
      `/v1/worker/attempts/${active.attemptId}/executions`,
      { generation: active.generation },
      stack.workerAttempt(active.token, key()),
    );
    expect(started.status).toBe(201);
    executionId = String(started.body['executionId']);
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) SELECT tenant_id,gen_random_uuid(),worker_principal_id,'action.execute','{}'::jsonb FROM core.work_attempts WHERE attempt_id=$1`,
      [active.attemptId],
    );
    extraction = await workerJson({ schema: 'second-fixture-extraction' });
    const facts = { ...financialFacts(), source_amount: '150.00' };
    const committed = await materials(facts);
    manifest = committed.plan;
    evidence = committed.result;
    const body = {
      generation: active.generation,
      provider: 'lexware',
      credentialAccount: facts.credential_account,
      operation: 'voucher_ingestion',
      idempotencyKey: key(),
      inputArtifactId: manifest['artifactId'],
      inputSha256: manifest['sha256'],
      inputAttachments: [
        artifactCommitment(processingSource),
        artifactCommitment(extraction),
        artifactCommitment(evidence),
      ],
      governanceSnapshotId: pinned.body['snapshotId'],
      governanceFacts: facts,
      evidenceArtifactId: evidence['artifactId'],
      evidenceSha256: evidence['sha256'],
    };
    const missing = await stack.post(
      `/v1/worker/executions/${executionId}/actions`,
      body,
      stack.workerAttempt(active.token, key()),
    );
    expect(missing.status, JSON.stringify(missing.body)).toBe(403);
    const readFacts = {
      ...facts,
      operation: 'read_only',
      bookkeeping_amount: '0',
      bookkeeping_currency: 'XXX',
    };
    const evaluated = await stack.post(
      `/v1/worker/executions/${executionId}/governance/evaluations`,
      {
        generation: active.generation,
        enforcementPoint: 'invoice.match',
        inputArtifactId: evidence['artifactId'],
        inputSha256: evidence['sha256'],
        evidenceArtifactId: evidence['artifactId'],
        evidenceSha256: evidence['sha256'],
        facts: readFacts,
      },
      stack.workerAttempt(active.token, key()),
    );
    expect(evaluated.status, JSON.stringify(evaluated.body)).toBe(200);
    expect(evaluated.body['evaluations']).toHaveLength(3);
    const stillMissingIntake = await stack.post(
      `/v1/worker/executions/${executionId}/actions`,
      { ...body, idempotencyKey: key() },
      stack.workerAttempt(active.token, key()),
    );
    expect(stillMissingIntake.status, JSON.stringify(stillMissingIntake.body)).toBe(403);
    const intakeCovered = await stack.post(
      `/v1/worker/executions/${executionId}/governance/evaluations`,
      {
        generation: active.generation,
        enforcementPoint: 'intake.classify',
        inputArtifactId: evidence['artifactId'],
        inputSha256: evidence['sha256'],
        evidenceArtifactId: evidence['artifactId'],
        evidenceSha256: evidence['sha256'],
        facts: readFacts,
      },
      stack.workerAttempt(active.token, key()),
    );
    expect(intakeCovered.status, JSON.stringify(intakeCovered.body)).toBe(200);
    expect(intakeCovered.body['evaluations']).toHaveLength(2);
    const complete = await stack.post(
      `/v1/worker/executions/${executionId}/actions`,
      body,
      stack.workerAttempt(active.token, key()),
    );
    expect(complete.status, JSON.stringify(complete.body)).toBe(201);
    const results = await stack.ownerQuery(
      "SELECT outcome FROM core.policy_evaluations WHERE run_id=$1 AND evaluator_key='governance.required_evidence.v1' AND enforcement_point='financial.prepare'",
      [active.runId],
    );
    expect(results.rows).toHaveLength(2);
    expect(results.rows.map((row: Record<string, unknown>) => row['outcome']).sort()).toEqual([
      'allowed',
      'not_applicable',
    ]);
  });
  it('rejects governance access once its canonical worker attempt is stale', async () => {
    await stack.expireFixtureAttempt(active.attemptId);
    const result = await stack.get(
      `/v1/worker/attempts/${active.attemptId}/governance-snapshot`,
      stack.workerAttempt(active.token, key()),
    );
    expect([401, 409]).toContain(result.status);
  });
  it('uses the active installation for a retained cohort mailbox source', async () => {
    const tenantId = stack.ids['tenantA']!;
    const oldInstallationId = stack.ids['installationA']!;
    const currentSettings = await current();
    const values = structuredClone(currentSettings['values']) as ReturnType<typeof settingsValues>;
    const oldRoute = await stack.ownerQuery(
      `SELECT i.definition_id,i.agent_principal_id,encode(i.executable_sha256,'hex') executable_sha256,
              encode(i.manifest_sha256,'hex') manifest_sha256,d.deployment_id,d.pool_id
         FROM core.agent_installations i JOIN core.agent_deployments d
           ON d.tenant_id=i.tenant_id AND d.installation_id=i.installation_id
        WHERE i.tenant_id=$1 AND i.installation_id=$2 AND i.status='active'`,
      [tenantId, oldInstallationId],
    );
    expect(oldRoute.rows).toHaveLength(1);
    const route = oldRoute.rows[0]!;
    const sourceBefore = await stack.ownerQuery(
      `SELECT source_id,source,namespace,checkpoint_key,scan_generation
         FROM core.mailbox_queue_sources WHERE tenant_id=$1 AND namespace=$2`,
      [tenantId, values.discovery.namespace],
    );
    expect(sourceBefore.rows).toHaveLength(1);
    const source = sourceBefore.rows[0]!;
    const pagingBefore = await stack.ownerQuery(
      `SELECT version,state FROM core.discovery_checkpoints
        WHERE tenant_id=$1 AND namespace=$2 AND checkpoint_key=$3`,
      [tenantId, source['namespace'], source['checkpoint_key']],
    );

    await stack.ownerQuery(
      'UPDATE core.pool_workers SET status=$1 WHERE pool_id=$2 AND principal_id=$3',
      ['disabled', route['pool_id'], stack.ids.worker2],
    );
    const retained = await stack.ownerQuery(
      'SELECT core.retain_agent_cohort($1::uuid,$2::uuid,$3::uuid) result',
      [tenantId, oldInstallationId, route['deployment_id']],
    );
    expect(retained.rows[0]?.['result']).toMatchObject({ status: 'retained' });
    const published = await stack.post(
      `/v1/admin/agent-definitions/${route['definition_id']}/versions`,
      {
        versionLabel: '2.0.0',
        executableSha256: 'e'.repeat(64),
        manifestSha256: 'f'.repeat(64),
      },
      platformHeaders(key()),
    );
    expect(published.status, JSON.stringify(published.body)).toBe(201);
    const pool = await stack.post(
      '/v1/admin/pools',
      {
        definitionId: route['definition_id'],
        versionId: published.body['versionId'],
        name: 'mailbox-retained-cutover',
      },
      platformHeaders(key()),
    );
    expect(pool.status, JSON.stringify(pool.body)).toBe(201);
    const poolWorker = await stack.post(
      `/v1/admin/pools/${pool.body['poolId']}/workers`,
      { principalId: stack.ids.worker2 },
      platformHeaders(key()),
    );
    expect(poolWorker.status, JSON.stringify(poolWorker.body)).toBe(201);
    const installation = await stack.post(
      '/v1/admin/installations',
      {
        tenantId,
        definitionId: route['definition_id'],
        versionId: published.body['versionId'],
        agentPrincipalId: route['agent_principal_id'],
      },
      platformHeaders(key()),
    );
    expect(installation.status, JSON.stringify(installation.body)).toBe(201);
    const newInstallationId = String(installation.body['installationId']);
    const deployment = await stack.post(
      '/v1/admin/deployments',
      { tenantId, installationId: newInstallationId, poolId: pool.body['poolId'] },
      platformHeaders(key()),
    );
    expect(deployment.status, JSON.stringify(deployment.body)).toBe(201);
    await installInvoicePackage(stack, newInstallationId);
    values.discovery.installation_id = newInstallationId;
    // The immutable test-only invoice bundle still rejects a retained cohort's
    // namespace. Model the state after the invoice validator's matching fix;
    // the route under test remains the normal mailbox scan-claim API.
    const nextVersion = await stack.ownerQuery(
      `INSERT INTO core.agent_settings_versions
        (tenant_id,installation_id,settings_key,version,schema_key,values,content_sha256,actor_principal_id)
       VALUES ($1,$2,'invoice.processor',1,'invoice.processor.v1',$3::jsonb,
        sha256(convert_to(core.rfc8785_jsonb($3::jsonb),'UTF8')),$4)
       RETURNING settings_version_id`,
      [tenantId, newInstallationId, JSON.stringify(values), stack.ids['a2-mailbox-admin']],
    );
    await stack.ownerQuery(
      'ALTER TABLE core.agent_settings DISABLE TRIGGER agent_settings_mailbox_activation',
    );
    await stack.ownerQuery(
      `INSERT INTO core.agent_settings
        (tenant_id,installation_id,settings_key,settings_version_id,version)
       VALUES ($1,$2,'invoice.processor',$3,1)`,
      [tenantId, newInstallationId, nextVersion.rows[0]!['settings_version_id']],
    );
    await stack.ownerQuery(
      'ALTER TABLE core.agent_settings ENABLE TRIGGER agent_settings_mailbox_activation',
    );

    const scan = await stack.post(
      `/v1/mailbox-sources/${source['source_id']}/scan-claims`,
      {},
      stack.scanner(key()),
    );
    expect([201, 204], JSON.stringify(scan.body)).toContain(scan.status);
    const sourceAfter = await stack.ownerQuery(
      `SELECT source_id,source,namespace,checkpoint_key,scan_generation
         FROM core.mailbox_queue_sources WHERE tenant_id=$1 AND source_id=$2`,
      [tenantId, source['source_id']],
    );
    expect(sourceAfter.rows).toEqual(sourceBefore.rows);
    const pagingAfter = await stack.ownerQuery(
      `SELECT version,state FROM core.discovery_checkpoints
        WHERE tenant_id=$1 AND namespace=$2 AND checkpoint_key=$3`,
      [tenantId, source['namespace'], source['checkpoint_key']],
    );
    expect(pagingAfter.rows).toEqual(pagingBefore.rows);
    const installations = await stack.ownerQuery(
      `SELECT i.installation_id,i.status,st.settings_version_id
         FROM core.agent_installations i JOIN core.agent_settings st
           ON st.tenant_id=i.tenant_id AND st.installation_id=i.installation_id
        WHERE i.tenant_id=$1 AND i.installation_id IN ($2,$3)
          AND st.settings_key='invoice.processor' ORDER BY i.status`,
      [tenantId, oldInstallationId, newInstallationId],
    );
    expect(installations.rows).toHaveLength(2);
    expect(installations.rows.map((row: Record<string, unknown>) => row['status']).sort()).toEqual([
      'active',
      'retained',
    ]);
  });
  it('retains saved governance settings through the real forward migration to physical schema228', async () => {
    const active = await stack.ownerQuery(
      "SELECT s.installation_id FROM core.agent_settings s JOIN core.agent_installations i USING(tenant_id,installation_id) WHERE s.tenant_id=$1 AND i.status='active' AND s.settings_key='invoice.processor' ORDER BY s.installation_id LIMIT 1",
      [stack.ids['tenantA']],
    );
    expect(active.rows).toHaveLength(1);
    const read = () =>
      stack.post(
        '/v1/agent-settings/lookup',
        {
          installationId: active.rows[0]?.['installation_id'],
          settingsKey: 'invoice.processor',
        },
        stack.mailboxAdmin(key()),
      );
    const before = await read();
    expect(before.status, JSON.stringify(before.body)).toBe(200);
    const saved = await stack.ownerQuery(
      'SELECT to_jsonb(v) AS version FROM core.agent_settings_versions v ORDER BY tenant_id,settings_version_id',
    );
    await dropWorkerBindingFixtureStub(stack);
    await migrateGovernanceFixture(stack);
    expect(
      Number(
        (await stack.ownerQuery('SELECT max(sequence) AS head FROM core.schema_migrations'))
          .rows[0]?.['head'],
      ),
    ).toBe(340);
    expect(await read()).toEqual(before);
    expect(
      (
        await stack.ownerQuery(
          'SELECT to_jsonb(v) AS version FROM core.agent_settings_versions v ORDER BY tenant_id,settings_version_id',
        )
      ).rows,
    ).toEqual(saved.rows);
  });
});
