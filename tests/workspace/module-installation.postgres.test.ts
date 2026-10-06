import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  applyModule,
  initializeApplication,
  planModule,
} from '../../packages/deployment/src/index.ts';
import { manifestDigest, parseModuleManifest } from '../../packages/module-kit/src/index.ts';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';

const suffix = randomUUID().replaceAll('-', '').slice(0, 8);
const moduleKey = `test.install-${suffix}`;
const resourceKey = `test.records-${suffix}`;
const typeKey = `test_record_${suffix}`;
const capability = `test.write-${suffix}`;
const table = `test_records_${suffix}`;
const createFunction = `test_create_${suffix}`;
const listFunction = `test_list_${suffix}`;
const evaluatorFunction = `test_policy_${suffix}`;
const policyKey = `test.guard-${suffix}`;
const schema = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const label = { type: 'string', minLength: 1, maxLength: 64 };
const output = schema({ label }, ['label']);
const input = schema({ label }, ['label']);
const migration = `
CREATE TABLE {{tenantSchema}}.${table} (
 tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
 label text NOT NULL, PRIMARY KEY(tenant_id,label));
ALTER TABLE {{tenantSchema}}.${table} OWNER TO agentdb_owner;
ALTER TABLE {{tenantSchema}}.${table} ENABLE ROW LEVEL SECURITY;
ALTER TABLE {{tenantSchema}}.${table} FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON {{tenantSchema}}.${table} USING(tenant_id=core.current_tenant_id()) WITH CHECK(tenant_id=core.current_tenant_id());
REVOKE ALL ON {{tenantSchema}}.${table} FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION {{tenantSchema}}.${createFunction}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_module_context(ctx,'${moduleKey}','${capability}',ARRAY['tenant_client']);
 INSERT INTO {{tenantSchema}}.${table}(tenant_id,label) VALUES((ctx->>'tenantId')::uuid,p->>'label');
 RETURN jsonb_build_object('label',p->>'label');
END $$;
CREATE FUNCTION {{tenantSchema}}.${listFunction}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE labels jsonb;
BEGIN
 PERFORM core.require_module_context(ctx,'${moduleKey}','${capability}',ARRAY['tenant_client']);
 SELECT COALESCE(jsonb_agg(label ORDER BY label),'[]'::jsonb) INTO labels FROM {{tenantSchema}}.${table} WHERE tenant_id=(ctx->>'tenantId')::uuid;
 RETURN jsonb_build_object('labels',labels);
END $$;
CREATE FUNCTION {{tenantSchema}}.${evaluatorFunction}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_module_context(ctx,'${moduleKey}','${capability}',ARRAY['tenant_client']);
 IF p#>>'{facts,label}'='missing-outcome' THEN RETURN '{}'::jsonb; END IF;
 IF p#>>'{facts,label}'='borrow-context' THEN
  PERFORM core.module_object_create(ctx,'${typeKey}',1,'borrowed-${suffix}');
 END IF;
 RETURN jsonb_build_object('outcome',CASE WHEN p#>>'{facts,label}'='denied' THEN 'deny' ELSE 'allow' END,'reason','fixture_policy');
END $$;
ALTER FUNCTION {{tenantSchema}}.${createFunction}(jsonb,jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION {{tenantSchema}}.${listFunction}(jsonb,jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION {{tenantSchema}}.${evaluatorFunction}(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION {{tenantSchema}}.${createFunction}(jsonb,jsonb),{{tenantSchema}}.${listFunction}(jsonb,jsonb),{{tenantSchema}}.${evaluatorFunction}(jsonb,jsonb) FROM PUBLIC;
`;

let stack: GovernanceStack;
let config: pg.ClientConfig;
let base: Awaited<ReturnType<typeof bundle>>;
let tenant: string;
let tenantB: string;
let schemaName: string;

async function bundle(version = '1.0.0', extraSql?: string, alternate = false) {
  const path = await mkdtemp(join(tmpdir(), 'agentdb-module-test-'));
  await mkdir(join(path, 'migrations'));
  const key = alternate ? `test.other-${suffix}` : moduleKey;
  const sql = alternate
    ? migration.replaceAll(moduleKey, key).replaceAll(suffix, suffix + 'b')
    : migration;
  const hash = (text: string) => createHash('sha256').update(text).digest('hex');
  await writeFile(join(path, 'migrations/000001__records.sql'), sql);
  const migrations = [
    { id: '000001__records', path: 'migrations/000001__records.sql', sha256: hash(sql) },
  ];
  if (extraSql !== undefined) {
    await writeFile(join(path, 'migrations/000002__upgrade.sql'), extraSql);
    migrations.push({
      id: '000002__upgrade',
      path: 'migrations/000002__upgrade.sql',
      sha256: hash(extraSql),
    });
  }
  const names = (value: string) => (alternate ? value.replaceAll(suffix, suffix + 'b') : value);
  const exported = (
    key: string,
    kind: string,
    functionName: string,
    inputSchema: unknown,
    outputSchema: unknown,
    internal = false,
  ) => ({
    key,
    kind,
    functionName: names(functionName),
    version: '1.0.0',
    contractId: `test.contract-${names(suffix)}.${key}.v1`,
    callerKinds: ['tenant_client'],
    capability: names(capability),
    policyScope: 'tenant_module',
    requiredPolicies: key === 'records.create' ? [names(policyKey)] : [],
    inputSchema,
    outputSchema,
    ...(internal ? { internal: true } : {}),
  });
  const manifest = parseModuleManifest({
    formatVersion: 1,
    moduleKey: key,
    version,
    platform: { minSchema: 177, maxSchema: 199 },
    upgradeFrom: version === '1.0.0' ? [] : ['1.0.0'],
    retention: 'preserve',
    migrations,
    files: [],
    exports: [
      exported('records.create', 'command', createFunction, input, output),
      exported(
        'records.list',
        'query',
        listFunction,
        schema({ limit: { type: 'integer', minimum: 1, maximum: 100 } }),
        schema({ labels: { type: 'array', maxItems: 100, items: label } }, ['labels']),
      ),
      exported(
        'records.evaluate',
        'evaluator',
        evaluatorFunction,
        schema({ parameters: schema({}), facts: input }, ['parameters', 'facts']),
        schema(
          {
            outcome: { type: 'string', maxLength: 16, enum: ['allow', 'deny'] },
            reason: { type: 'string', maxLength: 64 },
          },
          ['outcome', 'reason'],
        ),
        true,
      ),
    ],
    resources: [
      {
        key: names(resourceKey),
        objectType: names(typeKey),
        objectTypeVersion: 1,
        list: 'records.list',
        get: 'records.list',
        create: 'records.create',
        actions: {},
        fields: { label },
        filters: [],
        sorts: [],
        maxPageSize: 100,
      },
    ],
    policies: [
      {
        key: names(policyKey),
        version: '1.0.0',
        evaluator: 'records.evaluate',
        parametersSchema: schema({}),
        factsSchema: input,
        defaults: {},
        enforcementPoints: ['records.create'],
        mandatory: true,
      },
    ],
    evidence: [],
  });
  await writeFile(join(path, 'manifest.json'), JSON.stringify(manifest));
  const digest = manifestDigest(manifest);
  return { path, manifest, digest, approved: [{ moduleKey: key, artifactSha256: digest }] };
}

function request(
  candidate: Awaited<ReturnType<typeof bundle>>,
  tenantId = tenant,
  expectedRevision?: number,
) {
  return {
    tenantId,
    bundlePath: candidate.path,
    approvedArtifactSha256: candidate.digest,
    ...(expectedRevision === undefined ? {} : { expectedRevision }),
  };
}

describe('approved module installation transactions', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('module_install', 18873);
    tenant = stack.ids['tenantA']!;
    tenantB = stack.ids['tenantB']!;
    schemaName = `tenant_t_${tenant.replaceAll('-', '')}`;
    const database = await stack.ownerQuery('SELECT current_database() AS name');
    config = {
      host: '127.0.0.1',
      port: 55539,
      database: String(database.rows[0]?.['name']),
      user: 'agentdb_migrator',
      password: 'CANARY_invoice-governance-tests_do_not_print',
    };
    await initializeApplication(config, {
      applicationKey: `test.binding-${suffix}`,
      mode: 'attach',
      tenantId: tenant,
      operatorPrincipalId: stack.ids['ada'],
    });
    base = await bundle();
  }, 120000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);

  it('recovers the same application without adding an ambiguous membership', async () => {
    const before = await stack.ownerQuery(
      'SELECT membership_id,role_name FROM core.memberships WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL ORDER BY membership_id',
      [tenant, stack.ids['ada']],
    );
    const binding = await initializeApplication(config, {
      applicationKey: `test.binding-${suffix}`,
      mode: 'attach',
      tenantId: tenant,
      operatorPrincipalId: stack.ids['ada'],
    });
    const recovered = await initializeApplication(config, {
      applicationKey: `test.binding-${suffix}`,
      mode: 'attach',
      tenantId: tenant,
      operatorPrincipalId: stack.ids['ada'],
    });
    const after = await stack.ownerQuery(
      'SELECT membership_id,role_name FROM core.memberships WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL ORDER BY membership_id',
      [tenant, stack.ids['ada']],
    );
    expect(recovered).toEqual(binding);
    expect(after.rows).toEqual(before.rows);
    expect(after.rows).toHaveLength(1);
    await expect(
      initializeApplication(config, {
        applicationKey: `test.other-binding-${suffix}`,
        mode: 'attach',
        tenantId: tenantB,
        operatorPrincipalId: stack.ids['ada'],
      }),
    ).rejects.toThrow('validation_failed');
  });

  it('requires separate approval and recovers an installation after response loss', async () => {
    await expect(applyModule(config, request(base), [])).rejects.toThrow('permission_denied');
    const first = await applyModule(config, request(base, tenant, 0), base.approved);
    const repeat = await applyModule(config, request(base, tenant, first.revision), base.approved);
    expect(first.revision).toBe(1);
    expect(repeat.revision).toBe(1);
    expect(repeat.reused).toBe(true);
    expect(repeat.ledger).toEqual(first.ledger);
    const attempts = await stack.ownerQuery(
      'SELECT status FROM core.module_installation_runs WHERE tenant_id=$1 AND module_key=$2',
      [tenant, moduleKey],
    );
    expect(attempts.rows).toHaveLength(2);
    expect(attempts.rows.every((row) => row['status'] === 'installed')).toBe(true);
  });

  it('commits a denial receipt without domain writes and replays the same denial', async () => {
    const body = { label: 'denied' };
    const headers = stack.ada(`deny-${suffix}`);
    const denied = await stack.post(`/v1/data/${resourceKey}`, body, headers);
    expect(denied.status).toBe(403);
    const repeated = await stack.post(`/v1/data/${resourceKey}`, body, headers);
    expect(repeated.status).toBe(403);
    const listed = await stack.get(`/v1/data/${resourceKey}`, stack.ada(`denied-list-${suffix}`));
    expect(listed.status).toBe(200);
    expect(listed.body['labels']).toEqual([]);
    const receipts = await stack.ownerQuery(
      'SELECT outcome FROM core.module_command_invocations WHERE tenant_id=$1 AND module_key=$2',
      [tenant, moduleKey],
    );
    expect(receipts.rows).toEqual([{ outcome: 'denied' }]);
    const evaluations = await stack.ownerQuery(
      'SELECT outcome FROM core.policy_evaluations WHERE tenant_id=$1 AND module_key=$2',
      [tenant, moduleKey],
    );
    expect(evaluations.rows).toEqual([{ outcome: 'denied' }]);
  });

  it('retains installed data and registry revision when an upgrade rolls back', async () => {
    const created = await stack.post(
      `/v1/data/${resourceKey}`,
      { label: 'retained' },
      stack.ada(`create-${suffix}`),
    );
    expect(created.status).toBe(201);
    const failed = await bundle(
      '1.1.0',
      `ALTER TABLE {{tenantSchema}}.${table} ADD COLUMN rollback_marker text; SELECT 1/0;`,
    );
    await expect(
      applyModule(config, request(failed, tenant, 1), failed.approved),
    ).rejects.toThrow();
    const current = await stack.ownerQuery(
      'SELECT version,revision,admission_hold FROM core.tenant_modules WHERE tenant_id=$1 AND module_key=$2',
      [tenant, moduleKey],
    );
    expect(current.rows).toEqual([{ version: '1.0.0', revision: '1', admission_hold: null }]);
    const columns = await stack.ownerQuery(
      'SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2 AND column_name=$3',
      [schemaName, table, 'rollback_marker'],
    );
    expect(columns.rowCount).toBe(0);
    const listed = await stack.get(`/v1/data/${resourceKey}`, stack.ada(`rollback-list-${suffix}`));
    expect(listed.status).toBe(200);
    expect(listed.body['labels']).toEqual(['retained']);
    const ledger = await stack.ownerQuery(
      'SELECT migration_id FROM core.module_migrations WHERE tenant_id=$1 AND module_key=$2',
      [tenant, moduleKey],
    );
    expect(ledger.rows).toEqual([{ migration_id: '000001__records' }]);
    const attempt = await stack.ownerQuery(
      'SELECT status FROM core.module_installation_runs WHERE tenant_id=$1 AND module_key=$2 ORDER BY created_at DESC LIMIT 1',
      [tenant, moduleKey],
    );
    expect(attempt.rows).toEqual([{ status: 'failed' }]);
  });

  it('denies malformed evaluator outcomes and prevents a validator from borrowing command authority', async () => {
    for (const label of ['missing-outcome', 'borrow-context']) {
      const response = await stack.post(
        `/v1/data/${resourceKey}`,
        { label },
        stack.ada(`${label}-${suffix}`),
      );
      expect(response.status).toBe(403);
    }
    const listed = await stack.get(
      `/v1/data/${resourceKey}`,
      stack.ada(`protected-list-${suffix}`),
    );
    expect(listed.status).toBe(200);
    expect(listed.body['labels']).toEqual(['retained']);
    const evaluations = await stack.ownerQuery(
      'SELECT outcome FROM core.policy_evaluations WHERE tenant_id=$1 AND module_key=$2',
      [tenant, moduleKey],
    );
    expect(evaluations.rows).toHaveLength(4);
    expect(evaluations.rows.filter((row) => row['outcome'] === 'denied')).toHaveLength(3);
    expect(evaluations.rows.filter((row) => row['outcome'] === 'allowed')).toHaveLength(1);
    const objects = await stack.ownerQuery(
      'SELECT count(*) AS count FROM core.module_object_keys WHERE tenant_id=$1 AND natural_key=$2',
      [tenant, `borrowed-${suffix}`],
    );
    expect(objects.rows).toEqual([{ count: '0' }]);
  });

  it('rejects a direct SQL export call with a forged dispatcher context', async () => {
    const client = new pg.Client({ ...config, user: 'agentdb_api' });
    await client.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT core.begin_request($1,$2,$3,$4,$5,NULL)', [
        'tenant',
        tenant,
        stack.ids['ada'],
        randomUUID(),
        randomUUID(),
      ]);
      await expect(
        client.query(`SELECT "${schemaName}".${createFunction}($1::jsonb,$2::jsonb)`, [
          {
            contextId: randomUUID(),
            tenantId: tenant,
            principalId: stack.ids['ada'],
            callerKind: 'tenant_client',
            moduleKey,
          },
          { label: 'forged' },
        ]),
      ).rejects.toMatchObject({ message: 'permission_denied' });
      await client.query('ROLLBACK');
    } finally {
      await client.end();
    }
    const listed = await stack.get(`/v1/data/${resourceKey}`, stack.ada(`forged-list-${suffix}`));
    expect(listed.status).toBe(200);
    expect(listed.body['labels']).toEqual(['retained']);
  });

  it('serializes concurrent upgrades and preserves both unrelated domains across tenants', async () => {
    const upgrade = await bundle(
      '1.1.1',
      `ALTER TABLE {{tenantSchema}}.${table} ADD COLUMN extra_label text;`,
    );
    const upgrades = await Promise.allSettled([
      applyModule(config, request(upgrade, tenant, 1), upgrade.approved),
      applyModule(config, request(upgrade, tenant, 1), upgrade.approved),
    ]);
    expect(upgrades.filter((row) => row.status === 'fulfilled')).toHaveLength(1);
    expect(upgrades.filter((row) => row.status === 'rejected')).toHaveLength(1);
    const plan = await planModule(config, request(upgrade), upgrade.approved);
    expect(plan.status).toBe('installed');
    expect(plan.baseRevision).toBe(2);
    expect(plan.pendingMigrations).toHaveLength(0);
    const other = await bundle('1.0.0', undefined, true);
    await initializeApplication(config, {
      applicationKey: `test.second-${suffix}`,
      mode: 'attach',
      tenantId: tenantB,
      operatorPrincipalId: stack.ids['bev'],
    });
    for (const tenantId of [tenant, tenantB]) {
      await applyModule(config, request(other, tenantId), other.approved);
    }
    await applyModule(config, request(base, tenantB), base.approved);
    const second = await stack.post(
      `/v1/data/${resourceKey}`,
      { label: 'tenant-b-only' },
      stack.bev(`second-create-${suffix}`),
    );
    expect(second.status).toBe(201);
    const secondList = await stack.get(
      `/v1/data/${resourceKey}`,
      stack.bev(`second-list-${suffix}`),
    );
    expect(secondList.status).toBe(200);
    expect(secondList.body['labels']).toEqual(['tenant-b-only']);
    const modules = await stack.ownerQuery(
      'SELECT tenant_id,module_key FROM core.tenant_modules WHERE tenant_id=ANY($1::uuid[]) AND module_key=ANY($2::text[]) ORDER BY tenant_id,module_key',
      [
        [tenant, tenantB],
        [moduleKey, other.manifest.moduleKey],
      ],
    );
    expect(modules.rows).toHaveLength(4);
    const listed = await stack.get(`/v1/data/${resourceKey}`, stack.ada(`upgrade-list-${suffix}`));
    expect(listed.status).toBe(200);
    expect(listed.body['labels']).toEqual(['retained']);
  }, 120000);
});
