import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyModule, initializeApplication } from '../../packages/deployment/src/index.ts';
import {
  loadModuleBundle,
  manifestDigest,
  parseModuleManifest,
} from '../../packages/module-kit/src/index.ts';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';

/** Test-only minimal observation storage; query bytes and export are the actual library bundle.
 * Exercises dispatch/grants/RLS on current real AgentDB without installing unrelated old modules.
 */
export async function installQueueFixture(stack: GovernanceStack, source: string) {
  const original = parseModuleManifest(
    JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8')),
  );
  const bundle = await loadModuleBundle(source, manifestDigest(original));
  const entry = original.exports.find((entry) => entry.key === 'queue.page');
  const migration = original.migrations.find((entry) => entry.id.endsWith('__invoice_queue_page'));
  if (!entry || !migration) throw new Error('queue export/migration missing');
  const root = await mkdtemp(join(tmpdir(), 'invoice-queue-sql-test-'));
  await mkdir(join(root, 'migrations'));
  const sql = `CREATE TABLE {{tenantSchema}}.invoice_eval_observations (
    tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),object_id uuid NOT NULL,processing_id uuid NOT NULL,pdf_sha256 bytea NOT NULL,
    evidence_sha256 bytea NOT NULL,evidence jsonb NOT NULL,captured_at timestamptz NOT NULL,
    PRIMARY KEY(tenant_id,object_id),UNIQUE(tenant_id,processing_id,evidence_sha256));
    ALTER TABLE {{tenantSchema}}.invoice_eval_observations OWNER TO agentdb_owner;
    ALTER TABLE {{tenantSchema}}.invoice_eval_observations ENABLE ROW LEVEL SECURITY;
    ALTER TABLE {{tenantSchema}}.invoice_eval_observations FORCE ROW LEVEL SECURITY;
    CREATE POLICY tenant_scope ON {{tenantSchema}}.invoice_eval_observations
    USING(tenant_id=core.current_tenant_id()) WITH CHECK(tenant_id=core.current_tenant_id());
    REVOKE ALL ON {{tenantSchema}}.invoice_eval_observations FROM PUBLIC;
    ${new TextDecoder().decode(bundle.files.get(migration.path))}`;
  await writeFile(join(root, 'migrations/000001__queue_fixture.sql'), sql);
  const manifest = parseModuleManifest({
    formatVersion: 1,
    moduleKey: original.moduleKey,
    version: '0.0.1',
    platform: { minSchema: 200, maxSchema: 351 },
    upgradeFrom: [],
    retention: 'preserve',
    migrations: [
      {
        id: '000001__queue_fixture',
        path: 'migrations/000001__queue_fixture.sql',
        sha256: createHash('sha256').update(sql).digest('hex'),
      },
    ],
    files: [],
    exports: [entry],
    resources: [],
    policies: [],
    evidence: [],
  });
  await writeFile(join(root, 'manifest.json'), JSON.stringify(manifest));
  const config = { ...stack.apiConnection, user: 'agentdb_migrator' };
  await initializeApplication(
    config,
    {
      applicationKey: 'test.queue-' + randomUUID(),
      mode: 'attach',
      tenantId: stack.ids.tenantA,
      operatorPrincipalId: stack.ids.ada,
    },
    { principalId: '11111111-1111-1111-1111-111111111111' },
  );
  const digest = manifestDigest(manifest);
  await applyModule(
    config,
    { tenantId: stack.ids.tenantA, bundlePath: root, approvedArtifactSha256: digest },
    [{ moduleKey: manifest.moduleKey, artifactSha256: digest }],
    { principalId: '11111111-1111-1111-1111-111111111111' },
  );
  await stack.ownerQuery(
    `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
    VALUES($1,gen_random_uuid(),$2,'invoice.eval.read',$3),($1,gen_random_uuid(),$4,'invoice.eval.read',$3) ON CONFLICT DO NOTHING`,
    [stack.ids.tenantA, stack.ids.cam, { moduleKey: manifest.moduleKey }, stack.ids.ada],
  );
  return { root, schema: 'tenant_t_' + stack.ids.tenantA!.replaceAll('-', ''), digest };
}

export async function seedQueueSource(stack: GovernanceStack, schema: string, index: number) {
  const key = 'queue-' + index + '-' + randomUUID();
  const body = await processingFixture(stack).admission(key);
  const event = createHash('sha256').update(key).digest('hex');
  const result = await stack.post(
    '/v1/processing-items/admit',
    {
      ...body,
      intake: { ...body.intake, sourceType: 'gmail.invoice', externalEventId: event },
    },
    stack.ada(key),
  );
  if (result.status !== 202) throw new Error('queue admission fixture failed: ' + result.status);
  const item = result.body;
  const source = randomUUID();
  const evidence = {
    processingId: item.processingId,
    sourceArtifactId: item.sourceArtifactId,
    namespace: item.namespace,
    processingVersion: item.version,
    state: item.state,
    attempts: item.attempts,
    pdfSha256: item.contentSha256,
    observedFields: { supplier: 'Synthetic supplier ' + index },
    runId: item.runId,
    configurationSha256: item.configurationSha256,
  };
  // Use a valid tenant context for the forced-RLS observation insert, in one transaction.
  const pg = await import('pg');
  const client = new pg.default.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE agentdb_owner');
    await client.query('SELECT core.begin_request($1,$2,$3,$4,$5,NULL)', [
      'tenant',
      stack.ids.tenantA,
      stack.ids.ada,
      randomUUID(),
      randomUUID(),
    ]);
    await client.query(
      `INSERT INTO core.mailbox_queue_sources(tenant_id,source_id,source,namespace,checkpoint_key,scanner_principal_id)
      VALUES($1,$2,$3,$4,'fixture',$5)`,
      [stack.ids.tenantA, source, key, body.namespace, stack.ids.ada],
    );
    await client.query(
      `INSERT INTO core.mailbox_attachment_jobs(tenant_id,source_id,event_id,message_id,attachment_ref,job_id)
      VALUES($1,$2,$3,'synthetic-message','synthetic-pdf',gen_random_uuid())`,
      [stack.ids.tenantA, source, event],
    );
    await client.query(
      `INSERT INTO "${schema}".invoice_eval_observations VALUES($1,$2,$3,decode($4,'hex'),decode($5,'hex'),$6,clock_timestamp())`,
      [
        stack.ids.tenantA,
        randomUUID(),
        item.processingId,
        item.contentSha256,
        createHash('sha256').update(JSON.stringify(evidence)).digest('hex'),
        evidence,
      ],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
  return item;
}

/** Mutates synthetic observation fixtures through the same tenant/RLS context. */
export async function updateQueueEvidence(
  stack: GovernanceStack,
  schema: string,
  processingId: unknown,
  fields: Record<string, unknown>,
  mismatchPdf = false,
) {
  const pg = await import('pg');
  const client = new pg.default.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE agentdb_owner');
    await client.query('SELECT core.begin_request($1,$2,$3,$4,$5,NULL)', [
      'tenant',
      stack.ids.tenantA,
      stack.ids.ada,
      randomUUID(),
      randomUUID(),
    ]);
    await client.query(
      `UPDATE "${schema}".invoice_eval_observations
      SET evidence=evidence||$2::jsonb,
          pdf_sha256=CASE WHEN $3 THEN decode(repeat('00',32),'hex') ELSE pdf_sha256 END
      WHERE processing_id=$1`,
      [processingId, fields, mismatchPdf],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}
