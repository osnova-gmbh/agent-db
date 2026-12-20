import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyModule, initializeApplication } from '../../packages/deployment/src/index.ts';
import {
  loadModuleBundle,
  manifestDigest,
  parseModuleManifest,
  type ModuleBundle,
} from '../../packages/module-kit/src/index.ts';
import {
  migrateGovernanceFixture,
  startGovernanceStack,
  type GovernanceStack,
} from './governance-postgres.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';
import {
  rejectMalformedStoredSeed,
  rejectUnapprovedFirstArtifacts,
} from './invoice-release-negative.helpers.ts';

// Exact 1.1.0 manifest from library commit a2657d3c53b81e7cd20394423f794165b0d604bc.
const previousDigest = '83c91c381ddce172851c08d55bd125c2fd559c2141c42789289d2c1c37dbbe6b';
type ApprovedBundle = { path: string; bundle: ModuleBundle };
const receipts: Record<string, unknown> = {};
let current: ApprovedBundle;
let previous: ApprovedBundle;
let evaluation: ApprovedBundle;

async function approved(variable: string, version: string): Promise<ApprovedBundle> {
  const path = process.env[variable];
  if (!path) throw new Error(`Set ${variable} to the exact approved module bundle`);
  const manifest = parseModuleManifest(
    JSON.parse(await readFile(join(path, 'manifest.json'), 'utf8')),
  );
  expect(manifest.version).toBe(version);
  const bundle = await loadModuleBundle(path, manifestDigest(manifest));
  return { path, bundle };
}

beforeAll(async () => {
  current = await approved('AGENTDB_INVOICE_CURRENT_BUNDLE', '1.1.1');
  previous = await approved('AGENTDB_INVOICE_PREVIOUS_BUNDLE', '1.1.0');
  evaluation = await approved('AGENTDB_INVOICE_QUEUE_BUNDLE', '1.2.1');
  expect(previous.bundle.artifactSha256).toBe(previousDigest);
  receipts.bundles = [previous, current, evaluation].map(({ bundle }) => ({
    moduleKey: bundle.manifest.moduleKey,
    version: bundle.manifest.version,
    artifactSha256: bundle.artifactSha256,
    migrations: bundle.manifest.migrations,
  }));
});
afterAll(async () => {
  await mkdir('artifacts/queue-performance', { recursive: true });
  await writeFile(
    'artifacts/queue-performance/invoice-current-release.json',
    JSON.stringify(receipts, null, 2),
  );
});

async function attach(stack: GovernanceStack): Promise<void> {
  await initializeApplication(
    { ...stack.apiConnection, user: 'agentdb_migrator' },
    {
      applicationKey: 'test.release-' + randomUUID(),
      mode: 'attach',
      tenantId: stack.ids.tenantA,
      operatorPrincipalId: stack.ids['a2-mailbox-admin'],
    },
    { principalId: '11111111-1111-1111-1111-111111111111' },
  );
}

async function install(
  stack: GovernanceStack,
  approved: ApprovedBundle,
  bind: boolean,
): Promise<Awaited<ReturnType<typeof applyModule>>> {
  const { manifest, artifactSha256 } = approved.bundle;
  const exports = manifest.exports
    .filter((entry) => !entry.internal && entry.callerKinds.includes('fenced_worker'))
    .map((entry) => ({
      kind: entry.kind,
      key: entry.key,
      export_version: entry.version,
      contract_id: entry.contractId,
    }));
  return applyModule(
    { ...stack.apiConnection, user: 'agentdb_migrator' },
    {
      tenantId: stack.ids.tenantA,
      bundlePath: approved.path,
      approvedArtifactSha256: artifactSha256,
      ...(bind
        ? {
            installationId: stack.ids.installationA,
            requirements: [
              {
                module_key: manifest.moduleKey,
                version: manifest.version,
                artifact_sha256: artifactSha256,
                exports,
              },
            ],
          }
        : {}),
    },
    [
      {
        moduleKey: manifest.moduleKey,
        artifactSha256,
        // Published eval consolidation requires its explicit, bounded maintenance approval.
        ...(manifest.moduleKey === 'cogit.invoice.eval'
          ? {
              maintenance: {
                migrationIds: ['000005__invoice_eval_consolidation'],
                replaceFunctions: [],
              },
            }
          : {}),
      },
    ],
    { principalId: '11111111-1111-1111-1111-111111111111' },
  );
}

async function schemaHead(stack: GovernanceStack): Promise<number> {
  return Number(
    (await stack.ownerQuery('SELECT max(sequence) AS head FROM core.schema_migrations')).rows[0]
      ?.head,
  );
}

// This exact approved artifact cohort declares maxSchema200. Retained installations
// are separately tested on the current platform by invoice-package/governance suites.
describe('actual current invoice and evaluation bundles at schema200', () => {
  let stack: GovernanceStack;
  beforeAll(async () => {
    stack = await startGovernanceStack('rel_fresh', 18889, 200);
    await attach(stack);
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('requires explicit approval and rejects altered artifacts, unknown first versions and wrong resources', async () => {
    await rejectUnapprovedFirstArtifacts(stack, current);
    receipts.firstArtifactGuards = { passed: true, cases: 4 };
  });

  it('installs invoice1.1.1 and eval1.2.1 directly into a fresh database with exact approvals', async () => {
    expect(await schemaHead(stack)).toBe(200);
    const invoice = await install(stack, current, true);
    expect(invoice.status).toBe('installed');
    expect(invoice.artifactSha256).toBe(current.bundle.artifactSha256);
    expect(invoice.ledger).toHaveLength(current.bundle.manifest.migrations.length);
    const evalResult = await install(stack, evaluation, false);
    expect(evalResult.status).toBe('installed');
    expect(evalResult.artifactSha256).toBe(evaluation.bundle.artifactSha256);
    expect(evalResult.ledger).toHaveLength(evaluation.bundle.manifest.migrations.length);
    const page = await stack.post(
      `/v1/tenants/${stack.ids.tenantA}/modules/cogit.invoice.eval/queries/queue.page`,
      {
        exportVersion: '1.0.0',
        contractId: 'invoice.eval.queue.page.v1',
        input: { namespace: 'invoice:test-account', limit: 25 },
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(page.status, JSON.stringify(page.body)).toBe(200);
    expect(page.body).toMatchObject({ contractVersion: 1, items: [], hasMore: false });
    receipts.fresh = {
      passed: true,
      schema: 200,
      invoice,
      evaluation: evalResult,
      evaluationMaintenance: {
        migrationIds: ['000005__invoice_eval_consolidation'],
        replaceFunctions: [],
      },
    };
  });

  it('rejects a malformed trusted seed without changing the installed current release', async () => {
    await rejectMalformedStoredSeed(stack, current);
    receipts.malformedSeed = { passed: true };
  });
});

describe('actual invoice1.1.0 to1.1.1 retained installation', () => {
  let stack: GovernanceStack;
  let item: Record<string, unknown>;
  beforeAll(async () => {
    stack = await startGovernanceStack('rel_upgrade', 18890, 199);
    const processing = processingFixture(stack);
    item = (await processing.admit('release-' + randomUUID())).item;
    await processing.outcome(item, 'completed', 'release-complete-' + randomUUID());
    const completed = await stack.get(
      '/v1/processing-items/' + item.processingId,
      stack.ada(randomUUID()),
    );
    expect(completed.body.state).toBe('completed');
    // Exact published1.1.0 installs directly at its supported schema199 boundary.
    await attach(stack);
    expect((await install(stack, previous, true)).status).toBe('installed');
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('preserves existing invoice rows, migration ledger and installation bindings after the core upgrade', async () => {
    expect(await schemaHead(stack)).toBe(199);
    const specialization = await stack.post(
      '/v1/agent-specializations',
      {
        installationId: stack.ids.installationA,
        specializationKey: 'invoice.release-fixture',
        moduleKey: 'cogit.invoice.v1',
        expectedVersion: 0,
        extensionFields: [],
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(specialization.status, JSON.stringify(specialization.body)).toBe(201);
    const invoiceId = randomUUID();
    const schema = 'tenant_t_' + stack.ids.tenantA!.replaceAll('-', '');
    // Synthetic stored document tests retention, without any provider/financial action.
    await stack.ownerQuery(
      "INSERT INTO core.objects(tenant_id,object_id,type_key,type_version) VALUES($1,$2,'invoice_document',1)",
      [stack.ids.tenantA, invoiceId],
    );
    await stack.ownerQuery(
      `INSERT INTO ${schema}.invoice_documents(
      tenant_id,invoice_id,installation_id,specialization_version_id,processing_id,source_artifact_id,
      content_sha256,result_artifact_id,result_sha256,supplier,invoice_number,invoice_date,gross_amount,currency,status,extensions,version)
      VALUES($1,$2,$3,$4,$5,$6,decode($7,'hex'),$6,decode($7,'hex'),'Synthetic retained supplier','RETAIN-1','2026-10-22',125,'EUR','interpreted','{}',1)`,
      [
        stack.ids.tenantA,
        invoiceId,
        stack.ids.installationA,
        specialization.body.specializationVersionId,
        item.processingId,
        item.sourceArtifactId,
        item.contentSha256,
      ],
    );
    const documents = async () =>
      (
        await stack.ownerQuery(
          `SELECT to_jsonb(d) AS document FROM ${schema}.invoice_documents d ORDER BY invoice_id`,
        )
      ).rows;
    const ledger = async () =>
      (
        await stack.ownerQuery(
          "SELECT to_jsonb(m) AS migration FROM core.module_migrations m WHERE tenant_id=$1 AND module_key='cogit.invoice' ORDER BY migration_id",
          [stack.ids.tenantA],
        )
      ).rows;
    const bindings = async () =>
      (
        await stack.ownerQuery(
          "SELECT installation_id,module_key,version,artifact_sha256,exports FROM core.agent_installation_modules WHERE tenant_id=$1 AND module_key='cogit.invoice' ORDER BY installation_id",
          [stack.ids.tenantA],
        )
      ).rows;
    const before = {
      documents: await documents(),
      ledger: await ledger(),
      bindings: await bindings(),
    };
    expect(before.documents).toHaveLength(1);
    expect(before.bindings).toHaveLength(1);
    expect(before.bindings[0]).toMatchObject({ version: '1.1.0', artifact_sha256: previousDigest });
    await migrateGovernanceFixture(stack, 200);
    expect(await schemaHead(stack)).toBe(200);
    const upgraded = await install(stack, current, true);
    expect(upgraded.status).toBe('installed');
    expect(await documents()).toEqual(before.documents);
    expect(await ledger()).toEqual(before.ledger);
    expect(await bindings()).toEqual(
      before.bindings.map((row) => ({
        ...row,
        version: '1.1.1',
        artifact_sha256: current.bundle.artifactSha256,
      })),
    );
    receipts.upgrade = {
      passed: true,
      fromSchema: 199,
      toSchema: 200,
      retainedDocuments: before.documents.length,
      retainedMigrations: before.ledger.length,
      retainedInstallations: before.bindings.length,
      sourceProcessingState:
        'completed through authenticated worker outcome before installing the module',
      result: upgraded,
    };
  });
});
