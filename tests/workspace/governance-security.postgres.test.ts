import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  startGovernanceStack,
  migrateGovernanceFixture,
  type GovernanceStack,
} from './governance-postgres.helpers.ts';
import {
  settingsValues,
  financialFacts,
  financialResult,
  financialManifest,
} from './governance-settings.fixture.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { claimAndParse } from './claim-materialization.helpers.ts';
import { installInvoicePackage } from './invoice-package-install.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

function commitment(item: Record<string, unknown>) {
  return {
    artifactId: item['artifactId'],
    sha256: item['sha256'],
    byteLength: item['byteLength'],
    mediaType: item['mediaType'],
  };
}

describe('independent financial policy security regressions', () => {
  let stack: GovernanceStack;
  beforeAll(async () => {
    // Install the immutable approved artifact within its declared schema range,
    // then run every security assertion against the current migrated platform.
    stack = await startGovernanceStack('audit', 18876, 199, {
      project: `invoice-governance-owned-${randomUUID().replaceAll('-', '')}`,
      port: await freeResourcePort(),
    });
    await installInvoicePackage(stack);
    await migrateGovernanceFixture(stack);
    expect(
      (await stack.ownerQuery('SELECT max(sequence) AS head FROM core.schema_migrations')).rows,
    ).toEqual([{ head: 230 }]);
  }, 180000);
  afterAll(async () => {
    await stack?.stop();
  }, 60000);
  it('denies an amount ratio outside the saved approval bounds', async () => {
    const settings = settingsValues(stack);
    const facts = { ...financialFacts(), bookkeeping_amount: '1.00' };
    const policy = {
      evaluatorKey: 'invoice.financial_limits.v1',
      evaluatorVersion: 1,
      enforcementPoint: 'financial.prepare',
      parameters: {},
    };
    const result = await stack.ownerQuery(
      `SELECT "tenant_t_${stack.ids['tenantA']!.replaceAll('-', '')}".invoice_policy_private($1::jsonb,$2::jsonb,$3::jsonb) AS decision`,
      [JSON.stringify(policy), JSON.stringify(settings), JSON.stringify(facts)],
    );
    expect(result.rows[0]['decision']['outcome']).toBe('denied');
  });
  it('binds public evaluations and action preparation to the committed invoice material', async () => {
    const key = () => randomUUID();
    const saved = await stack.post(
      '/v1/agent-settings',
      {
        installationId: stack.ids['installationA'],
        settingsKey: 'invoice.processor',
        schemaKey: 'invoice.processor.v1',
        expectedVersion: 0,
        values: settingsValues(stack),
      },
      stack.mailboxAdmin(key()),
    );
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const snapshot = await stack.post(
      '/v1/governance/snapshots',
      {
        installationId: stack.ids['installationA'],
        settingsKey: 'invoice.processor',
        expectedSettingsVersion: 1,
      },
      stack.mailboxAdmin(key()),
    );
    expect(snapshot.status, JSON.stringify(snapshot.body)).toBe(201);
    const source = await finalizeArtifactViaApi(stack, 'isolated-audit-pdf', key(), {
      mediaType: 'application/pdf',
    });
    const envelope = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({ sourceArtifactId: source.artifactId }),
      key(),
    );
    const admitted = await stack.post(
      '/v1/processing-items/admit',
      {
        namespace: 'invoice:test-account',
        sourceArtifactId: source.artifactId,
        contentSha256: source.sha256,
        configurationSha256: saved.body['contentSha256'],
        installationId: stack.ids['installationA'],
        governanceSnapshotId: snapshot.body['snapshotId'],
        inputAttachments: [commitment(source)],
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
    const active = (await claimAndParse(stack, String(admitted.body['dispatchId']), key()))
      .resource;
    const started = await stack.post(
      `/v1/worker/attempts/${active.attemptId}/executions`,
      { generation: active.generation },
      stack.workerAttempt(active.token, key()),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    const executionId = String(started.body['executionId']);
    async function artifact(content: object) {
      const response = await stack.post(
        `/v1/worker/executions/${executionId}/artifacts`,
        {
          generation: active.generation,
          mediaType: 'application/json',
          content: JSON.stringify(content),
        },
        stack.workerAttempt(active.token, key()),
      );
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      return commitment(response.body);
    }
    const extraction = await artifact({ schema: 'independent-audit-extraction' });
    const facts = financialFacts();
    const evidence = await artifact(financialResult(commitment(source), extraction, facts));
    const manifest = await artifact(
      financialManifest(stack.ids['tenantA']!, commitment(source), extraction, evidence, facts),
    );
    const evaluation = {
      generation: active.generation,
      enforcementPoint: 'financial.prepare',
      inputArtifactId: manifest.artifactId,
      inputSha256: manifest.sha256,
      evidenceArtifactId: evidence.artifactId,
      evidenceSha256: evidence.sha256,
      facts,
    };
    const action = {
      generation: active.generation,
      provider: 'lexware',
      operation: 'voucher_ingestion',
      credentialAccount: facts.credential_account,
      idempotencyKey: key(),
      inputArtifactId: manifest.artifactId,
      inputSha256: manifest.sha256,
      inputAttachments: [commitment(source), extraction, evidence],
      governanceSnapshotId: snapshot.body['snapshotId'],
      governanceFacts: facts,
      evidenceArtifactId: evidence.artifactId,
      evidenceSha256: evidence.sha256,
    };
    const forged = [
      { ...facts, source_amount: '1.00' },
      { ...facts, bookkeeping_amount: '1.00' },
      { ...facts, source_currency: 'EUR' },
      { ...facts, bookkeeping_currency: 'USD' },
      { ...facts, organization_id: randomUUID() },
      { ...facts, match_score: '1.00' },
      { ...facts, match_margin: '1.00' },
    ];
    for (const altered of forged) {
      const evaluated = await stack.post(
        `/v1/worker/executions/${executionId}/governance/evaluations`,
        { ...evaluation, facts: altered },
        stack.workerAttempt(active.token, key()),
      );
      expect(evaluated.status, JSON.stringify(evaluated.body)).toBe(400);
      const prepared = await stack.post(
        `/v1/worker/executions/${executionId}/actions`,
        { ...action, idempotencyKey: key(), governanceFacts: altered },
        stack.workerAttempt(active.token, key()),
      );
      expect(prepared.status, JSON.stringify(prepared.body)).toBe(400);
    }
    const overlay = await stack.post(
      `/v1/worker/executions/${executionId}/governance/evaluations`,
      { ...evaluation, manifestJson: '{}', evidenceJson: '{}' },
      stack.workerAttempt(active.token, key()),
    );
    expect(overlay.status).toBe(400);
    const actionOverlay = await stack.post(
      `/v1/worker/executions/${executionId}/actions`,
      { ...action, manifestJson: '{}', evidenceJson: '{}' },
      stack.workerAttempt(active.token, key()),
    );
    expect(actionOverlay.status).toBe(400);
    const deniedEffects = await stack.ownerQuery(
      `SELECT (SELECT count(*) FROM core.policy_evaluations WHERE execution_id=$1)::int evaluations,
      (SELECT count(*) FROM core.actions WHERE execution_id=$1)::int actions`,
      [executionId],
    );
    expect(deniedEffects.rows[0]).toEqual({ evaluations: 0, actions: 0 });
    const valid = await stack.post(
      `/v1/worker/executions/${executionId}/governance/evaluations`,
      evaluation,
      stack.workerAttempt(active.token, key()),
    );
    expect(valid.status, JSON.stringify(valid.body)).toBe(200);
    expect(
      (valid.body['evaluations'] as Array<Record<string, unknown>>).every(
        (item) => item['outcome'] === 'allowed',
      ),
    ).toBe(true);
  }, 60000);
});
