import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { applyModule, initializeApplication } from '../../packages/deployment/src/index.ts';
import {
  manifestDigest,
  parseModuleManifest,
  type ModuleManifest,
} from '../../packages/module-kit/src/index.ts';
import type { GovernanceStack } from './governance-postgres.helpers.ts';

function migrationConfig(stack: GovernanceStack, database: string): pg.ClientConfig {
  if (
    database !== stack.apiConnection.database ||
    !/^(?:invoice_governance_[a-z0-9_]+|agentdb_pilot_[a-f0-9]{12}_[a-f0-9]{12})$/.test(database)
  )
    throw new Error('Invoice fixture database boundary');
  return { ...stack.apiConnection, database, user: 'agentdb_migrator' };
}

/** Installs the approved, immutable test-only bundle in this suite's random database. */
export async function installInvoicePackage(
  stack: GovernanceStack,
  installationId = stack.ids['installationA']!,
  fixture: 'invoice-package' | 'invoice-package-format2' = 'invoice-package',
): Promise<{ manifest: ModuleManifest; artifactSha256: string }> {
  const bundlePath = fileURLToPath(new URL(`./fixtures/${fixture}/bundle`, import.meta.url));
  const manifest = parseModuleManifest(
    JSON.parse(await readFile(`${bundlePath}/manifest.json`, 'utf8')),
  );
  const artifactSha256 = manifestDigest(manifest);
  const provenance = JSON.parse(
    await readFile(new URL(`./fixtures/${fixture}/provenance.json`, import.meta.url), 'utf8'),
  ) as { artifactSha256: string };
  if (artifactSha256 !== provenance.artifactSha256) throw new Error('Invoice fixture digest drift');
  const database = await stack.ownerQuery('SELECT current_database() AS name');
  const config = migrationConfig(stack, String(database.rows[0]?.['name']));
  await initializeApplication(
    config,
    {
      applicationKey: `test.governance-${stack.ids['tenantA']}`,
      mode: 'attach',
      tenantId: stack.ids['tenantA'],
      operatorPrincipalId: stack.ids['a2-mailbox-admin'],
    },
    { principalId: '11111111-1111-1111-1111-111111111111' },
  );
  const exports = manifest.exports
    .filter(
      (item) =>
        (item.kind === 'query' || item.kind === 'command') &&
        item.callerKinds.includes('fenced_worker') &&
        !item.internal,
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
      tenantId: stack.ids['tenantA'],
      installationId,
      bundlePath,
      approvedArtifactSha256: artifactSha256,
      requirements: [
        {
          module_key: manifest.moduleKey,
          version: manifest.version,
          artifact_sha256: artifactSha256,
          exports,
        },
      ],
    },
    [{ moduleKey: manifest.moduleKey, artifactSha256 }],
    { principalId: '11111111-1111-1111-1111-111111111111' },
  );
  return { manifest, artifactSha256 };
}

/** Real approved package with an unrelated evaluator, used to probe shared policy names. */
export async function installUnrelatedPolicyPackage(
  stack: GovernanceStack,
  installationId: string,
): Promise<void> {
  const source = parseModuleManifest(
    JSON.parse(
      await readFile(
        new URL('./fixtures/invoice-package/bundle/manifest.json', import.meta.url),
        'utf8',
      ),
    ),
  );
  const evaluator = source.exports.find((item) => item.key === 'policy.legacy')!;
  const moduleKey = 'cogit.governance-test';
  const sql = `CREATE FUNCTION {{tenantSchema}}.governance_test_evaluator(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_module_context(ctx,'${moduleKey}','test.policy',ARRAY['fenced_worker']);
 RETURN jsonb_build_object('outcome','allowed','reasonCode','unrelated_test_policy');
END; $$;
REVOKE ALL ON FUNCTION {{tenantSchema}}.governance_test_evaluator(jsonb,jsonb) FROM PUBLIC;\n`;
  const manifest: ModuleManifest = {
    formatVersion: 1,
    moduleKey,
    version: '1.0.0',
    platform: { minSchema: 178, maxSchema: 200 },
    upgradeFrom: [],
    retention: 'preserve',
    migrations: [
      {
        id: '000001__unrelated_policy',
        path: 'migrations/policy.sql',
        sha256: createHash('sha256').update(sql).digest('hex'),
      },
    ],
    files: [],
    exports: [
      {
        ...evaluator,
        key: 'policy.evaluate',
        functionName: 'governance_test_evaluator',
        capability: 'test.policy',
        contractId: 'test.policy.evaluate.v1',
      },
    ],
    resources: [],
    policies: [],
    evidence: [],
    hooks: {
      legacyPolicies: [
        {
          evaluatorKey: 'test.nonfinancial.v1',
          evaluatorVersion: 1,
          enforcementPoint: 'financial.prepare',
          evaluate: 'policy.evaluate',
        },
      ],
    },
  };
  const artifactSha256 = manifestDigest(manifest);
  const bundlePath = await mkdtemp(join(tmpdir(), 'agentdb-unrelated-policy-'));
  await mkdir(join(bundlePath, 'migrations'));
  await writeFile(join(bundlePath, 'migrations/policy.sql'), sql, 'utf8');
  await writeFile(join(bundlePath, 'manifest.json'), JSON.stringify(manifest), 'utf8');
  const database = await stack.ownerQuery('SELECT current_database() AS name');
  const databaseName = String(database.rows[0]?.['name']);
  await applyModule(
    migrationConfig(stack, databaseName),
    {
      tenantId: stack.ids['tenantA'],
      installationId,
      bundlePath,
      approvedArtifactSha256: artifactSha256,
      requirements: [
        {
          module_key: moduleKey,
          version: manifest.version,
          artifact_sha256: artifactSha256,
          exports: [],
        },
      ],
    },
    [{ moduleKey, artifactSha256 }],
    { principalId: '11111111-1111-1111-1111-111111111111' },
  );
}
