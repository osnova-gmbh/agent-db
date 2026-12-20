import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type pg from 'pg';
import { expect } from 'vitest';
import { applyModule } from '../../packages/deployment/src/index.ts';
import { parseModuleManifest } from '../../packages/module-kit/src/index.ts';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { financialFacts, financialResult } from './governance-settings.fixture.ts';
import {
  claimInvoiceDispatch,
  registerInvoiceProducer,
  configureInvoiceProducer,
  freezeInvoiceProducer,
  invoiceExecutionArtifact,
} from './invoice-producer.helpers.ts';

/** A valid tenant B worker remains unable to read or mutate tenant A's invoice lineage. */
export async function proveCrossTenantInvoiceFence(options: {
  stack: GovernanceStack;
  config: pg.ClientConfig;
  bundlePath: string;
  digest: string;
  schemaName: string;
}): Promise<void> {
  const { stack, config, bundlePath, digest, schemaName } = options;
  const tenant = stack.ids['tenantB']!;
  const schemaB = `tenant_t_${tenant.replaceAll('-', '')}`;
  const origin = await stack.ownerQuery(
    `SELECT to_jsonb(d) AS document,to_jsonb(m) AS booking FROM ${schemaName}.invoice_documents d JOIN ${schemaName}.invoice_matches m USING(tenant_id,invoice_id)`,
  );
  const document = origin.rows[0]?.['document'] as Record<string, unknown>;
  const manifest = parseModuleManifest(
    JSON.parse(await readFile(`${bundlePath}/manifest.json`, 'utf8')),
  );
  const { installationId } = await registerInvoiceProducer(stack, tenant);
  const refs = manifest.exports
    .filter((item) => ['documents.get', 'documents.lookup', 'documents.observe'].includes(item.key))
    .map((item) => ({
      kind: item.kind,
      key: item.key,
      export_version: item.version,
      contract_id: item.contractId,
    }));
  await applyModule(
    config,
    {
      tenantId: tenant,
      installationId,
      bundlePath,
      approvedArtifactSha256: digest,
      requirements: [
        {
          module_key: manifest.moduleKey,
          version: manifest.version,
          artifact_sha256: digest,
          exports: refs,
        },
      ],
    },
    [{ moduleKey: manifest.moduleKey, artifactSha256: digest }],
    { principalId: '11111111-1111-1111-1111-111111111111' },
  );
  const { values, configured } = await configureInvoiceProducer({
    stack,
    tenant,
    installationId,
    namespace: 'invoice:tenant-b-fenced',
    headers: stack.bev,
  });
  const { snapshot, specialization } = await freezeInvoiceProducer({
    stack,
    installationId,
    specializationKey: 'invoice.tenant-b',
    headers: stack.bev,
  });
  const tenantBArtifacts = { ...stack, ada: stack.bev };
  const source = await finalizeArtifactViaApi(
    tenantBArtifacts,
    'isolated-package-pdf',
    randomUUID(),
    { mediaType: 'application/pdf' },
  );
  const content = await stack.ownerQuery(
    `SELECT encode(content_sha256,'hex') AS sha256 FROM ${schemaName}.invoice_documents WHERE invoice_id=$1`,
    [document['invoice_id']],
  );
  expect(source.sha256).toBe(content.rows[0]?.['sha256']);
  expect(source.artifactId).not.toBe(document['source_artifact_id']);
  const envelope = await finalizeArtifactViaApi(
    tenantBArtifacts,
    JSON.stringify({ sourceArtifactId: source.artifactId }),
    randomUUID(),
  );
  const admitted = await stack.post(
    '/v1/processing-items/admit',
    {
      namespace: values.discovery.namespace,
      sourceArtifactId: source.artifactId,
      contentSha256: source.sha256,
      configurationSha256: configured.body['contentSha256'],
      installationId,
      governanceSnapshotId: snapshot.body['snapshotId'],
      inputAttachments: [
        {
          artifactId: source.artifactId,
          sha256: source.sha256,
          byteLength: source.byteLength,
          mediaType: source.mediaType,
        },
      ],
      intake: {
        source: 'test',
        externalEventId: randomUUID(),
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
    stack.bev(randomUUID()),
  );
  expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
  const active = (await claimInvoiceDispatch(stack, String(admitted.body['dispatchId']))).resource;
  expect(active.tenantId).toBe(tenant);
  const execution = await stack.post(
    `/v1/worker/attempts/${active.attemptId}/executions`,
    { generation: active.generation },
    stack.workerAttempt(active.token, randomUUID()),
  );
  expect(execution.status, JSON.stringify(execution.body)).toBe(201);
  const executionId = String(execution.body['executionId']);
  const request = {
    generation: active.generation,
    executionId,
    moduleVersion: manifest.version,
    artifactSha256: digest,
    exportVersion: '1.0.0',
  };
  const prefix = `/v1/worker/attempts/${active.attemptId}/modules/cogit.invoice`;
  async function lookup(processingId: unknown): ReturnType<GovernanceStack['post']> {
    return stack.post(
      `${prefix}/queries/documents.lookup`,
      { ...request, contractId: 'invoice.documents.lookup.v1', input: { processingId } },
      stack.workerAttempt(active.token, randomUUID()),
    );
  }
  const ownLookup = await lookup(admitted.body['processingId']);
  expect(ownLookup.status, JSON.stringify(ownLookup.body)).toBe(200);
  expect(ownLookup.body).toEqual({ invoice: null });
  expect((await lookup(document['processing_id'])).status).toBe(404);
  const foreignGet = await stack.post(
    `${prefix}/queries/documents.get`,
    {
      ...request,
      contractId: 'invoice.documents.get.v1',
      input: { objectId: document['invoice_id'] },
    },
    stack.workerAttempt(active.token, randomUUID()),
  );
  expect(foreignGet.status, JSON.stringify(foreignGet.body)).toBe(404);
  const artifact = (content: object): Promise<Record<string, unknown>> =>
    invoiceExecutionArtifact({ stack, active, executionId, content });
  const extraction = await artifact({ schema: 'tenant-b-extraction' });
  const result = await artifact(
    financialResult(source, {
      artifactId: extraction['artifactId'],
      sha256: extraction['sha256'],
      byteLength: extraction['byteLength'],
      mediaType: extraction['mediaType'],
    }),
  );
  const input = {
    processingId: admitted.body['processingId'],
    specializationVersionId: specialization.body['specializationVersionId'],
    expectedVersion: 0,
    resultArtifactId: result['artifactId'],
    resultSha256: result['sha256'],
    invoice: {
      supplier: 'Fixture Supplier',
      invoiceNumber: 'FIX-01',
      invoiceDate: '2026-10-01',
      grossAmount: financialFacts().source_amount,
      currency: financialFacts().source_currency,
    },
    status: 'matched',
    extensions: '{}',
  };
  const foreignObserve = await stack.post(
    `${prefix}/commands/documents.observe`,
    {
      ...request,
      contractId: 'invoice.documents.observe.v1',
      workerRequestId: randomUUID(),
      input: {
        ...input,
        processingId: document['processing_id'],
        expectedVersion: Number(document['version']),
      },
    },
    stack.workerAttempt(active.token, randomUUID()),
  );
  expect(foreignObserve.status, JSON.stringify(foreignObserve.body)).toBe(403);
  expect(foreignObserve.body).toMatchObject({ error: 'policy_denied' });
  const ownObserve = await stack.post(
    `${prefix}/commands/documents.observe`,
    {
      ...request,
      contractId: 'invoice.documents.observe.v1',
      workerRequestId: randomUUID(),
      input,
    },
    stack.workerAttempt(active.token, randomUUID()),
  );
  expect(ownObserve.status, JSON.stringify(ownObserve.body)).toBe(200);
  expect(ownObserve.body['invoiceId']).not.toBe(document['invoice_id']);
  expect(ownObserve.body).toMatchObject({
    contentSha256: source.sha256,
    status: 'matched',
    version: 1,
  });
  expect(
    (await stack.ownerQuery(`SELECT invoice_id FROM ${schemaB}.invoice_documents`)).rows,
  ).toEqual([{ invoice_id: ownObserve.body['invoiceId'] }]);
  expect(
    (
      await stack.ownerQuery(
        `SELECT to_jsonb(d) AS document,to_jsonb(m) AS booking FROM ${schemaName}.invoice_documents d JOIN ${schemaName}.invoice_matches m USING(tenant_id,invoice_id)`,
      )
    ).rows,
  ).toEqual(origin.rows);
  await stack.expireFixtureAttempt(active.attemptId);
}
