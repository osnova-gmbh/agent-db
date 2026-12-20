import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type pg from 'pg';
import { expect } from 'vitest';
import { applyModule } from '../../packages/deployment/src/index.ts';
import { parseModuleManifest } from '../../packages/module-kit/src/index.ts';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
import { claimAndParse } from './claim-materialization.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { financialFacts, financialResult } from './governance-settings.fixture.ts';
import {
  claimInvoiceDispatch,
  registerInvoiceProducer,
  configureInvoiceProducer,
  freezeInvoiceProducer,
  invoiceExecutionArtifact,
} from './invoice-producer.helpers.ts';

/** A second independent producer uses the original booked document, never a copied projection. */
export async function proveSharedInvoiceIdentity(options: {
  stack: GovernanceStack;
  config: pg.ClientConfig;
  bundlePath: string;
  digest: string;
  schemaName: string;
  source: Awaited<ReturnType<typeof finalizeArtifactViaApi>>;
  invoiceId: string;
  originalAttempt: Awaited<ReturnType<typeof claimAndParse>>['resource'];
  originalLookup: Record<string, unknown>;
}): Promise<void> {
  const { stack, config, bundlePath, digest, schemaName, source, invoiceId, originalAttempt } =
    options;
  const tenant = stack.ids['tenantA']!;
  const origin = await stack.ownerQuery(
    `SELECT to_jsonb(d) AS document,to_jsonb(m) AS booking FROM ${schemaName}.invoice_documents d JOIN ${schemaName}.invoice_matches m USING(tenant_id,invoice_id) WHERE d.invoice_id=$1`,
    [invoiceId],
  );
  const { principalId, installationId } = await registerInvoiceProducer(stack, tenant);
  const manifest = parseModuleManifest(
    JSON.parse(await readFile(`${bundlePath}/manifest.json`, 'utf8')),
  );
  const refs = manifest.exports
    .filter((item) =>
      ['settings.snapshot', 'documents.lookup', 'documents.observe', 'booking.verify'].includes(
        item.key,
      ),
    )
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
  const { values: settings, configured } = await configureInvoiceProducer({
    stack,
    tenant,
    installationId,
    namespace: 'invoice:independent-producer',
    headers: stack.mailboxAdmin,
  });
  const { snapshot: frozen, specialization } = await freezeInvoiceProducer({
    stack,
    installationId,
    specializationKey: 'invoice.independent',
    headers: stack.mailboxAdmin,
  });
  const envelope = await finalizeArtifactViaApi(
    stack,
    JSON.stringify({ sourceArtifactId: source.artifactId }),
    randomUUID(),
  );
  const admitted = await stack.post(
    '/v1/processing-items/admit',
    {
      namespace: settings.discovery.namespace,
      sourceArtifactId: source.artifactId,
      contentSha256: source.sha256,
      configurationSha256: configured.body['contentSha256'],
      installationId,
      governanceSnapshotId: frozen.body['snapshotId'],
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
    stack.mailboxAdmin(randomUUID()),
  );
  expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
  expect(admitted.body['processingId']).not.toBe(
    (origin.rows[0]?.['document'] as Record<string, unknown>)['processing_id'],
  );
  const active = (await claimInvoiceDispatch(stack, String(admitted.body['dispatchId']))).resource;
  expect(active.attemptId).not.toBe(originalAttempt.attemptId);
  expect(active.runId).not.toBe(originalAttempt.runId);
  const started = await stack.post(
    `/v1/worker/attempts/${active.attemptId}/executions`,
    { generation: active.generation },
    stack.workerAttempt(active.token, randomUUID()),
  );
  expect(started.status, JSON.stringify(started.body)).toBe(201);
  const executionId = String(started.body['executionId']);
  const request = {
    generation: active.generation,
    executionId,
    moduleVersion: manifest.version,
    artifactSha256: digest,
    exportVersion: '1.0.0',
    contractId: 'invoice.documents.lookup.v1',
    input: { processingId: admitted.body['processingId'] },
  };
  const lookupPath = `/v1/worker/attempts/${active.attemptId}/modules/cogit.invoice/queries/documents.lookup`;
  async function lookup(): ReturnType<GovernanceStack['post']> {
    return stack.post(lookupPath, request, stack.workerAttempt(active.token, randomUUID()));
  }
  const initial = await lookup();
  expect(initial.status, JSON.stringify(initial.body)).toBe(200);
  expect(initial.body['invoice']).toMatchObject({ invoiceId, status: 'booked' });
  const artifact = (content: object): Promise<Record<string, unknown>> =>
    invoiceExecutionArtifact({ stack, active, executionId, content });
  const sourceRef = {
    artifactId: source.artifactId,
    sha256: source.sha256,
    byteLength: source.byteLength,
    mediaType: source.mediaType,
  };
  const extraction = await artifact({ schema: 'independent-producer-extraction' });
  const result = await artifact(
    financialResult(sourceRef, {
      artifactId: extraction['artifactId'],
      sha256: extraction['sha256'],
      byteLength: extraction['byteLength'],
      mediaType: extraction['mediaType'],
    }),
  );
  const observePath = `/v1/worker/attempts/${active.attemptId}/modules/cogit.invoice/commands/documents.observe`;
  const observation = {
    ...request,
    contractId: 'invoice.documents.observe.v1',
    workerRequestId: randomUUID(),
    input: {
      processingId: admitted.body['processingId'],
      specializationVersionId: specialization.body['specializationVersionId'],
      expectedVersion: Number((initial.body['invoice'] as Record<string, unknown>)['version']),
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
    },
  };
  const observed = await stack.post(
    observePath,
    observation,
    stack.workerAttempt(active.token, randomUUID()),
  );
  expect(observed.status, JSON.stringify(observed.body)).toBe(200);
  expect(observed.body).toMatchObject({
    invoiceId,
    status: 'booked',
    sourceArtifactId: source.artifactId,
    contentSha256: source.sha256,
  });
  expect(observed.body['provenance']).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        installationId: stack.ids['installationA'],
        attemptId: originalAttempt.attemptId,
      }),
      expect.objectContaining({
        installationId,
        processingId: admitted.body['processingId'],
        attemptId: active.attemptId,
        resultArtifactId: result['artifactId'],
        resultSha256: result['sha256'],
      }),
    ]),
  );
  expect(observed.body['provenance']).toHaveLength(2);
  expect(
    (
      await stack.ownerQuery(
        `SELECT invoice_id FROM ${schemaName}.invoice_documents WHERE content_sha256=decode($1,'hex')`,
        [source.sha256],
      )
    ).rows,
  ).toEqual([{ invoice_id: invoiceId }]);
  const grants = await stack.ownerQuery(
    "UPDATE core.capability_grants SET revoked_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND principal_id=$2 AND capability='invoice.write' AND revoked_at IS NULL RETURNING grant_id",
    [tenant, principalId],
  );
  expect(grants.rows.length).toBeGreaterThan(0);
  expect((await lookup()).status).toBe(404);
  expect(
    (
      await stack.post(
        observePath,
        { ...observation, workerRequestId: randomUUID() },
        stack.workerAttempt(active.token, randomUUID()),
      )
    ).status,
  ).toBe(404);
  // Operator grant lifecycle is the existing administrative mechanism. Workers have no table DML.
  await stack.ownerQuery(
    'UPDATE core.capability_grants SET revoked_at=NULL,version=version+1 WHERE tenant_id=$1 AND grant_id=ANY($2::uuid[])',
    [tenant, grants.rows.map((row) => row['grant_id'])],
  );
  const originalGrants = await stack.ownerQuery(
    "UPDATE core.capability_grants SET revoked_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND principal_id=(SELECT agent_principal_id FROM core.agent_installations WHERE tenant_id=$1 AND installation_id=$2) AND capability='invoice.write' AND revoked_at IS NULL RETURNING grant_id",
    [tenant, stack.ids['installationA']],
  );
  expect(originalGrants.rows.length).toBeGreaterThan(0);
  const revoked = await stack.post(
    `/v1/worker/attempts/${originalAttempt.attemptId}/modules/cogit.invoice/queries/documents.lookup`,
    options.originalLookup,
    stack.workerAttempt(originalAttempt.token, randomUUID()),
  );
  expect(revoked.status, JSON.stringify(revoked.body)).toBe(404);
  const surviving = await lookup();
  expect(surviving.status, JSON.stringify(surviving.body)).toBe(200);
  expect(surviving.body['invoice']).toMatchObject({ invoiceId, status: 'booked' });
  const freshResult = await artifact({
    ...financialResult(sourceRef, {
      artifactId: extraction['artifactId'],
      sha256: extraction['sha256'],
      byteLength: extraction['byteLength'],
      mediaType: extraction['mediaType'],
    }),
    warnings: ['second producer remains authorized'],
  });
  const updated = await stack.post(
    observePath,
    {
      ...observation,
      workerRequestId: randomUUID(),
      input: {
        ...observation.input,
        resultArtifactId: freshResult['artifactId'],
        resultSha256: freshResult['sha256'],
      },
    },
    stack.workerAttempt(active.token, randomUUID()),
  );
  expect(updated.status, JSON.stringify(updated.body)).toBe(200);
  expect(updated.body['provenance']).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ installationId, resultArtifactId: freshResult['artifactId'] }),
    ]),
  );
  expect(
    (
      await stack.ownerQuery(
        `SELECT to_jsonb(d) AS document,to_jsonb(m) AS booking FROM ${schemaName}.invoice_documents d JOIN ${schemaName}.invoice_matches m USING(tenant_id,invoice_id) WHERE d.invoice_id=$1`,
        [invoiceId],
      )
    ).rows,
  ).toEqual(origin.rows);
  await stack.expireFixtureAttempt(active.attemptId);
}
