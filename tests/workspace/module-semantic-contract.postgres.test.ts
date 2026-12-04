import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyModule, initializeApplication } from '../../packages/deployment/src/index.ts';
import { manifestDigest, parseModuleManifest } from '../../packages/module-kit/src/index.ts';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';

const suffix = randomUUID().replaceAll('-', '').slice(0, 8);
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const paths: string[] = [];
let stack: GovernanceStack;
let config: pg.ClientConfig;
let tenant: string;

async function packageFixture(variant: 'a' | 'b', volatility: 'STABLE' | 'VOLATILE') {
  const moduleKey = `test.semantic-${suffix}${variant}`;
  const capability = `semantic.read-${suffix}${variant}`;
  const table = `semantic_probe_${suffix}${variant}`;
  const functionName = `semantic_validate_${suffix}${variant}`;
  const writerName = `semantic_writer_${suffix}${variant}`;
  const sql = `
CREATE TABLE {{tenantSchema}}.${table}(
 tenant_id uuid PRIMARY KEY REFERENCES core.tenants(tenant_id), marker text NOT NULL);
ALTER TABLE {{tenantSchema}}.${table} OWNER TO agentdb_owner;
ALTER TABLE {{tenantSchema}}.${table} ENABLE ROW LEVEL SECURITY;
ALTER TABLE {{tenantSchema}}.${table} FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON {{tenantSchema}}.${table}
 USING(tenant_id=core.current_tenant_id()) WITH CHECK(tenant_id=core.current_tenant_id());
REVOKE ALL ON {{tenantSchema}}.${table} FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION {{tenantSchema}}.${writerName}(ctx jsonb,p jsonb) RETURNS jsonb
 LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO {{tenantSchema}}.${table}(tenant_id,marker)
  VALUES((ctx->>'tenantId')::uuid,'nested-forbidden');
 RETURN '{}'::jsonb;
END $$;
ALTER FUNCTION {{tenantSchema}}.${writerName}(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION {{tenantSchema}}.${writerName}(jsonb,jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION {{tenantSchema}}.${functionName}(ctx jsonb,p jsonb) RETURNS jsonb
 LANGUAGE plpgsql ${volatility} SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 -- Try to turn read-only off before any package lookup, including the context check.
 IF p->>'attemptDisableReadonly'='true' THEN
  PERFORM set_config('transaction_read_only','off',true);
  PERFORM {{tenantSchema}}.${writerName}(ctx,p);
 END IF;
 IF p->>'attemptSetLocalOff'='true' THEN
  EXECUTE 'SET LOCAL transaction_read_only=off';
  PERFORM {{tenantSchema}}.${writerName}(ctx,p);
 END IF;
 PERFORM core.require_module_context(ctx,'${moduleKey}','${capability}',ARRAY['tenant_client']);
 IF p->>'attemptMutation'='true' THEN
  INSERT INTO {{tenantSchema}}.${table}(tenant_id,marker)
   VALUES((ctx->>'tenantId')::uuid,'forbidden');
 END IF;
 IF p->>'attemptNestedMutation'='true' THEN
  PERFORM {{tenantSchema}}.${writerName}(ctx,p);
 END IF;
 IF p->>'attemptCommit'='true' THEN
  EXECUTE 'COMMIT';
  PERFORM {{tenantSchema}}.${writerName}(ctx,p);
 END IF;
 IF p->>'attemptRollback'='true' THEN
  EXECUTE 'ROLLBACK';
  PERFORM {{tenantSchema}}.${writerName}(ctx,p);
 END IF;
 RETURN jsonb_build_object('valid',p->>'state'='approved' AND p->>'date'='2026-10-08');
END $$;
ALTER FUNCTION {{tenantSchema}}.${functionName}(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION {{tenantSchema}}.${functionName}(jsonb,jsonb) FROM PUBLIC;
`;
  const semantic = {
    formatVersion: 1,
    source: { modelKey: 'test.source-model', modelVersion: '1.0.0', sha256: '1'.repeat(64) },
    constraints: [
      { id: 'state.enum', kind: 'enum', sourcePointer: '/properties/state/enum' },
      { id: 'date.calendar', kind: 'date', sourcePointer: '/properties/date/calendar' },
    ],
    structural: [
      {
        constraintId: 'state.enum',
        exportKey: 'records.validate',
        schema: 'input',
        assertionPointer: '/properties/state/enum',
        expected: ['approved', 'rejected'],
      },
    ],
    omissions: [
      {
        constraintId: 'date.calendar',
        reason: 'validation_query',
        enforcementExportKey: 'records.validate',
        ruleId: 'date.calendar.v1',
      },
    ],
    validationQuery: { exportKey: 'records.validate' },
  };
  const semanticBytes = JSON.stringify(semantic);
  const migrationPath = 'migrations/000001__semantic.sql';
  const semanticPath = 'contracts/semantic.json';
  const manifest = parseModuleManifest({
    formatVersion: 1,
    moduleKey,
    version: '1.0.0',
    platform: { minSchema: 182, maxSchema: 218 },
    upgradeFrom: [],
    retention: 'preserve',
    migrations: [{ id: '000001__semantic', path: migrationPath, sha256: hash(sql) }],
    files: [{ path: semanticPath, sha256: hash(semanticBytes) }],
    semanticContract: { formatVersion: 1, path: semanticPath, sha256: hash(semanticBytes) },
    exports: [
      {
        key: 'records.validate',
        kind: 'query',
        version: '1.0.0',
        contractId: 'records.validate.v1',
        functionName,
        callerKinds: ['tenant_client'],
        capability,
        policyScope: 'tenant_module',
        requiredPolicies: [],
        inputSchema: {
          type: 'object',
          properties: {
            state: { type: 'string', maxLength: 16, enum: ['approved', 'rejected'] },
            date: { type: 'string', maxLength: 16 },
            attemptMutation: { type: 'boolean' },
            attemptNestedMutation: { type: 'boolean' },
            attemptDisableReadonly: { type: 'boolean' },
            attemptSetLocalOff: { type: 'boolean' },
            attemptCommit: { type: 'boolean' },
            attemptRollback: { type: 'boolean' },
          },
          required: ['state', 'date'],
          additionalProperties: false,
        },
        outputSchema: {
          type: 'object',
          properties: { valid: { type: 'boolean' } },
          required: ['valid'],
          additionalProperties: false,
        },
      },
    ],
    resources: [],
    policies: [],
    evidence: [],
  });
  const directory = await mkdtemp(join(tmpdir(), 'agentdb-semantic-pg-'));
  paths.push(directory);
  await mkdir(join(directory, 'migrations'));
  await mkdir(join(directory, 'contracts'));
  await writeFile(join(directory, migrationPath), sql);
  await writeFile(join(directory, semanticPath), semanticBytes);
  await writeFile(join(directory, 'manifest.json'), JSON.stringify(manifest));
  const digest = manifestDigest(manifest);
  return { directory, moduleKey, capability, digest, table, semantic };
}

describe('registered semantic validation query authority', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('semantic_contract', 18889);
    config = { ...stack.apiConnection, user: 'agentdb_migrator' };
    tenant = stack.ids['tenantA']!;
    await initializeApplication(config, {
      applicationKey: `test.semantic-app-${suffix}`,
      mode: 'attach',
      tenantId: tenant,
      operatorPrincipalId: stack.ids['ada'],
    });
  }, 120000);
  afterAll(async () => {
    try {
      await stack?.stop();
    } finally {
      for (const path of paths) await rm(path, { recursive: true, force: true });
    }
  }, 120000);

  it('uses normal tenant authority and a read-only subtransaction even for nested VOLATILE calls', async () => {
    const bundle = await packageFixture('a', 'STABLE');
    await applyModule(
      config,
      {
        tenantId: tenant,
        bundlePath: bundle.directory,
        approvedArtifactSha256: bundle.digest,
      },
      [{ moduleKey: bundle.moduleKey, artifactSha256: bundle.digest }],
    );
    const url = `/v1/tenants/${tenant}/modules/${bundle.moduleKey}/queries/records.validate`;
    const query = (input: object, auth = stack.ada(randomUUID())) =>
      stack.post(url, { input, contractId: 'records.validate.v1' }, auth);
    const valid = await query({ state: 'approved', date: '2026-10-08' });
    expect(valid.status, JSON.stringify(valid.body)).toBe(200);
    expect(valid.body).toEqual({ valid: true });
    const invalid = await query({ state: 'approved', date: 'bad-date' });
    expect(invalid.status, JSON.stringify(invalid.body)).toBe(200);
    expect(invalid.body).toEqual({ valid: false });
    expect(
      (await query({ state: 'approved', date: '2026-10-08' }, stack.bev(randomUUID()))).status,
    ).toBe(404);
    const attemptedWrite = await query({
      state: 'approved',
      date: '2026-10-08',
      attemptMutation: true,
    });
    expect(attemptedWrite.status).not.toBe(200);
    const attemptedNestedWrite = await query({
      state: 'approved',
      date: '2026-10-08',
      attemptNestedMutation: true,
    });
    expect(attemptedNestedWrite.status).not.toBe(200);
    for (const flag of [
      'attemptDisableReadonly',
      'attemptSetLocalOff',
      'attemptCommit',
      'attemptRollback',
    ]) {
      const attempted = await query({ state: 'approved', date: '2026-10-08', [flag]: true });
      expect(attempted.status, `${flag}: ${JSON.stringify(attempted.body)}`).not.toBe(200);
    }
    const direct = new pg.Client({ ...config, user: 'agentdb_api' });
    await direct.connect();
    try {
      for (const flag of [
        'attemptMutation',
        'attemptNestedMutation',
        'attemptDisableReadonly',
        'attemptSetLocalOff',
        'attemptCommit',
        'attemptRollback',
      ]) {
        await direct.query('BEGIN');
        await direct.query('SELECT core.begin_request($1,$2,$3,$4,$5,NULL)', [
          'tenant',
          tenant,
          stack.ids['ada'],
          randomUUID(),
          randomUUID(),
        ]);
        const attempted = direct.query(
          'SELECT core.module_dispatch($1::jsonb,NULL,NULL) AS result',
          [
            {
              moduleKey: bundle.moduleKey,
              exportKey: 'records.validate',
              kind: 'query',
              input: { state: 'approved', date: '2026-10-08', [flag]: true },
            },
          ],
        );
        if (flag === 'attemptMutation')
          await expect(attempted).rejects.toThrow(
            /INSERT is not allowed in a non-volatile function/,
          );
        else if (flag === 'attemptNestedMutation')
          await expect(attempted).rejects.toThrow(
            /cannot execute INSERT in a read-only transaction/,
          );
        else await expect(attempted).rejects.toThrow();
        await direct.query('ROLLBACK');
      }
    } finally {
      await direct.query('ROLLBACK');
      await direct.end();
    }
    const rows = await stack.ownerQuery(
      `SELECT count(*)::integer AS count FROM "tenant_t_${tenant.replaceAll('-', '')}".${bundle.table}`,
    );
    expect(rows.rows[0]?.['count']).toBe(0);
    const contexts = await stack.ownerQuery(
      "SELECT count(*)::integer AS count FROM core.module_dispatch_contexts WHERE context->>'moduleKey'=$1",
      [bundle.moduleKey],
    );
    expect(contexts.rows[0]?.['count']).toBe(0);
    const stored = await stack.ownerQuery(
      "SELECT contract_bundle #> '{catalog,semanticContract}' AS semantic FROM core.module_versions WHERE module_key=$1 AND version=$2",
      [bundle.moduleKey, '1.0.0'],
    );
    expect(stored.rows[0]?.['semantic']).toEqual(bundle.semantic);
    const catalog = await stack.get('/v1/data/catalog', stack.ada(randomUUID()));
    expect(catalog.status, JSON.stringify(catalog.body)).toBe(200);
    expect(
      (catalog.body['packageContracts'] as Record<string, unknown>[]).find(
        (entry) => entry['moduleKey'] === bundle.moduleKey,
      ),
    ).toMatchObject({
      moduleVersion: '1.0.0',
      artifactSha256: bundle.digest,
      contractKind: 'package_semantic_v1',
      structuralDialect: 'agentdb-assertion-v1',
      semanticContract: bundle.semantic,
    });
    const otherCatalog = await stack.get('/v1/data/catalog', stack.bev(randomUUID()));
    expect(otherCatalog.status, JSON.stringify(otherCatalog.body)).toBe(200);
    expect(
      (otherCatalog.body['packageContracts'] as Record<string, unknown>[]).some(
        (entry) => entry['moduleKey'] === bundle.moduleKey,
      ),
    ).toBe(false);
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND principal_id=$2 AND capability=$3 AND scope=jsonb_build_object('moduleKey',$4::text) AND revoked_at IS NULL",
      [tenant, stack.ids['ada'], bundle.capability, bundle.moduleKey],
    );
    const revokedCatalog = await stack.get('/v1/data/catalog', stack.ada(randomUUID()));
    expect(revokedCatalog.status).toBe(200);
    expect(
      (revokedCatalog.body['packageContracts'] as Record<string, unknown>[]).some(
        (entry) => entry['moduleKey'] === bundle.moduleKey,
      ),
    ).toBe(false);
  }, 120000);

  it('rejects a VOLATILE validation function before tenant installation commits', async () => {
    const bundle = await packageFixture('b', 'VOLATILE');
    await expect(
      applyModule(
        config,
        {
          tenantId: tenant,
          bundlePath: bundle.directory,
          approvedArtifactSha256: bundle.digest,
        },
        [{ moduleKey: bundle.moduleKey, artifactSha256: bundle.digest }],
      ),
    ).rejects.toThrow('validation_failed');
    const installed = await stack.ownerQuery(
      'SELECT count(*)::integer AS count FROM core.tenant_modules WHERE tenant_id=$1 AND module_key=$2',
      [tenant, bundle.moduleKey],
    );
    expect(installed.rows[0]?.['count']).toBe(0);
  }, 120000);
});
