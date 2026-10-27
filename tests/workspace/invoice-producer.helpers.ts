import { createHash, randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
import { claimHistorical199AndParse as claimAndParse } from './historical-claim.helpers.ts';
import { platformHeaders } from './publication-stack.helpers.ts';
import { settingsValues } from './governance-settings.fixture.ts';

type Response = Awaited<ReturnType<GovernanceStack['post']>>;

export async function claimInvoiceDispatch(
  stack: GovernanceStack,
  dispatchId: string,
): ReturnType<typeof claimAndParse> {
  // This helper is exclusive to the schema-199 invoice-package fixture below.
  // Each invoice producer has its own pool. The retained claim helper isolates
  // only one queue, so also defer older fixture jobs in the other producer queues.
  const database = await stack.ownerQuery('SELECT current_database() AS name');
  expect(database.rows[0]?.['name']).toMatch(/^invoice_governance_invoice_package_[0-9a-f]{28}$/);
  expect(database.rows[0]?.['name']).toBe(String(stack.apiConnection.database).slice(0, 63));
  const deferred = await stack.ownerQuery(
    `WITH other_jobs AS (
       SELECT id,name,start_after FROM pgboss.job
        WHERE name<>(SELECT queue_name FROM core.queue_dispatches WHERE dispatch_id=$1)
          AND state IN ('created','retry') FOR UPDATE
     ) UPDATE pgboss.job j SET start_after=clock_timestamp()+interval '1 day'
        FROM other_jobs o WHERE j.id=o.id AND j.name=o.name
      RETURNING o.id,o.name,o.start_after::text AS start_after`,
    [dispatchId],
  );
  try {
    return await claimAndParse(stack, dispatchId, randomUUID());
  } finally {
    for (const job of deferred.rows) {
      await stack.ownerQuery(
        `UPDATE pgboss.job SET start_after=$3::timestamptz
          WHERE id=$1 AND name=$2 AND state IN ('created','retry')`,
        [job['id'], job['name'], job['start_after']],
      );
    }
  }
}

export async function registerInvoiceProducer(
  stack: GovernanceStack,
  tenant: string,
): Promise<{ principalId: string; installationId: string }> {
  const route = await stack.ownerQuery(
    "SELECT d.publisher_id FROM core.agent_installations i JOIN core.agent_definitions d USING(definition_id) WHERE i.tenant_id=$1 AND i.installation_id=$2 AND i.status='active'",
    [stack.ids['tenantA'], stack.ids['installationA']],
  );
  const principal = await stack.post(
    '/v1/admin/principals/resolve',
    {
      issuer: 'https://idp.example',
      subject: `invoice-producer-${randomUUID()}`,
      kind: 'agent',
      displayName: 'Independent invoice fixture producer',
    },
    platformHeaders(randomUUID()),
  );
  expect(principal.status, JSON.stringify(principal.body)).toBe(200);
  const principalId = String(principal.body['principalId']);
  const definition = await stack.post(
    '/v1/admin/agent-definitions',
    {
      publisherId: route.rows[0]?.['publisher_id'],
      stableKey: `invoice-producer-${randomUUID().slice(0, 8)}`,
      displayName: 'Independent invoice producer',
    },
    platformHeaders(randomUUID()),
  );
  expect(definition.status, JSON.stringify(definition.body)).toBe(201);
  const version = await stack.post(
    `/v1/admin/agent-definitions/${String(definition.body['definitionId'])}/versions`,
    {
      versionLabel: '1.0.0',
      executableSha256: createHash('sha256')
        .update(`invoice-fixture-executable-${randomUUID()}`)
        .digest('hex'),
      manifestSha256: createHash('sha256')
        .update(`invoice-fixture-manifest-${randomUUID()}`)
        .digest('hex'),
    },
    platformHeaders(randomUUID()),
  );
  expect(version.status, JSON.stringify(version.body)).toBe(201);
  const installation = await stack.post(
    '/v1/admin/installations',
    {
      tenantId: tenant,
      definitionId: definition.body['definitionId'],
      versionId: version.body['versionId'],
      agentPrincipalId: principalId,
    },
    platformHeaders(randomUUID()),
  );
  expect(installation.status, JSON.stringify(installation.body)).toBe(201);
  const installationId = String(installation.body['installationId']);
  const pool = await stack.post(
    '/v1/admin/pools',
    {
      definitionId: definition.body['definitionId'],
      versionId: version.body['versionId'],
      name: 'invoice-proof',
    },
    platformHeaders(randomUUID()),
  );
  expect(pool.status, JSON.stringify(pool.body)).toBe(201);
  const worker = await stack.post(
    `/v1/admin/pools/${String(pool.body['poolId'])}/workers`,
    { principalId: stack.ids['worker1'] },
    platformHeaders(randomUUID()),
  );
  expect(worker.status, JSON.stringify(worker.body)).toBe(201);
  const deployment = await stack.post(
    '/v1/admin/deployments',
    { tenantId: tenant, installationId, poolId: pool.body['poolId'] },
    platformHeaders(randomUUID()),
  );
  expect(deployment.status, JSON.stringify(deployment.body)).toBe(201);
  return { principalId, installationId };
}

export async function configureInvoiceProducer(options: {
  stack: GovernanceStack;
  tenant: string;
  installationId: string;
  namespace: string;
  headers: (key: string) => Record<string, string>;
}): Promise<{ values: ReturnType<typeof settingsValues>; configured: Response }> {
  const { stack, tenant, installationId, namespace, headers } = options;
  const values = settingsValues(stack);
  values.discovery.tenant_id = tenant;
  values.discovery.installation_id = installationId;
  values.discovery.namespace = namespace;
  values.financial.approval.tenant_id = tenant;
  const configured = await stack.post(
    '/v1/agent-settings',
    {
      installationId,
      settingsKey: 'invoice.processor',
      schemaKey: 'invoice.processor.v1',
      expectedVersion: 0,
      values,
    },
    headers(randomUUID()),
  );
  expect(configured.status, JSON.stringify(configured.body)).toBe(200);
  return { values, configured };
}

export async function freezeInvoiceProducer(options: {
  stack: GovernanceStack;
  installationId: string;
  specializationKey: string;
  headers: (key: string) => Record<string, string>;
}): Promise<{ snapshot: Response; specialization: Response }> {
  const { stack, installationId, specializationKey, headers } = options;
  const snapshot = await stack.post(
    '/v1/governance/snapshots',
    { installationId, settingsKey: 'invoice.processor', expectedSettingsVersion: 1 },
    headers(randomUUID()),
  );
  expect(snapshot.status, JSON.stringify(snapshot.body)).toBe(201);
  const specialization = await stack.post(
    '/v1/agent-specializations',
    {
      installationId,
      specializationKey,
      moduleKey: 'cogit.invoice.v1',
      expectedVersion: 0,
      extensionFields: [],
    },
    headers(randomUUID()),
  );
  expect(specialization.status, JSON.stringify(specialization.body)).toBe(201);
  return { snapshot, specialization };
}

export async function invoiceExecutionArtifact(options: {
  stack: GovernanceStack;
  active: Awaited<ReturnType<typeof claimAndParse>>['resource'];
  executionId: string;
  content: object;
}): Promise<Record<string, unknown>> {
  const { stack, active, executionId, content } = options;
  const uploaded = await stack.post(
    `/v1/worker/executions/${executionId}/artifacts`,
    {
      generation: active.generation,
      mediaType: 'application/json',
      content: JSON.stringify(content),
    },
    stack.workerAttempt(active.token, randomUUID()),
  );
  expect(uploaded.status, JSON.stringify(uploaded.body)).toBe(201);
  return uploaded.body;
}
