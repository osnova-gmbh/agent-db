import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { cp, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  applyModule,
  initializeApplication,
  planModule,
} from '../../packages/deployment/src/index.ts';
import { publishBundle } from '../../packages/deployment/src/modules/registry.ts';
import {
  manifestDigest,
  parseModuleManifest,
  type ModuleManifest,
} from '../../packages/module-kit/src/index.ts';
import { parseClaimResource } from '../../packages/contracts/src/index.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';
import { claimAndParse } from './claim-materialization.helpers.ts';
import { platformHeaders } from './publication-stack.helpers.ts';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';

const suffix = randomUUID().replaceAll('-', '').slice(0, 8);
const moduleKey = `test.install-${suffix}`;
const resourceKey = `test.records-${suffix}`;
const typeKey = `test_record_${suffix}`;
const capability = `test.write-${suffix}`;
const table = `test_records_${suffix}`;
const createFunction = `test_create_${suffix}`;
const listFunction = `test_list_${suffix}`;
const getFunction = `test_get_${suffix}`;
const evaluatorFunction = `test_policy_${suffix}`;
const policyKey = `test.guard-${suffix}`;
const schema = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const label = { type: 'string', minLength: 1, maxLength: 64 };
const objectId = { type: 'string', minLength: 36, maxLength: 36 };
const output = schema({ objectId, label }, ['objectId', 'label']);
const input = schema({ label }, ['label']);
const labelsFromItems = (body: Record<string, unknown>): unknown[] =>
  (body['items'] as Record<string, unknown>[]).map((item) => item['label']);
const migration = `
CREATE TABLE {{tenantSchema}}.${table} (
 tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
 object_id uuid NOT NULL, label text NOT NULL, PRIMARY KEY(tenant_id,label),
 FOREIGN KEY(tenant_id,object_id) REFERENCES core.objects(tenant_id,object_id));
ALTER TABLE {{tenantSchema}}.${table} OWNER TO agentdb_owner;
ALTER TABLE {{tenantSchema}}.${table} ENABLE ROW LEVEL SECURITY;
ALTER TABLE {{tenantSchema}}.${table} FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON {{tenantSchema}}.${table} USING(tenant_id=core.current_tenant_id()) WITH CHECK(tenant_id=core.current_tenant_id());
REVOKE ALL ON {{tenantSchema}}.${table} FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION {{tenantSchema}}.${createFunction}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE id uuid;
BEGIN
 PERFORM core.require_module_context(ctx,'${moduleKey}','${capability}',ARRAY['tenant_client']);
 id:=core.module_object_create(ctx,'${typeKey}',1,p->>'label');
 INSERT INTO {{tenantSchema}}.${table}(tenant_id,object_id,label) VALUES((ctx->>'tenantId')::uuid,id,p->>'label');
 RETURN jsonb_build_object('objectId',id,'label',p->>'label');
END $$;
CREATE FUNCTION {{tenantSchema}}.${listFunction}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE items jsonb;
BEGIN
 PERFORM core.require_module_context(ctx,'${moduleKey}','${capability}',ARRAY['tenant_client']);
 SELECT COALESCE(jsonb_agg(jsonb_build_object('label',label) ORDER BY label),'[]'::jsonb) INTO items FROM (
  SELECT label FROM {{tenantSchema}}.${table} WHERE tenant_id=(ctx->>'tenantId')::uuid
   AND (COALESCE(p->>'after','')='' OR label>p->>'after')
  ORDER BY label LIMIT (p->>'limit')::integer) records;
 RETURN jsonb_build_object('items',items);
END $$;
CREATE FUNCTION {{tenantSchema}}.${getFunction}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM core.require_module_context(ctx,'${moduleKey}','${capability}',ARRAY['tenant_client']);
 SELECT jsonb_build_object('objectId',object_id,'label',label) INTO result FROM {{tenantSchema}}.${table} WHERE tenant_id=(ctx->>'tenantId')::uuid AND object_id=(p->>'objectId')::uuid;
 IF result IS NULL THEN PERFORM core.fail_closed('not_found','record'); END IF;
 RETURN result;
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
ALTER FUNCTION {{tenantSchema}}.${getFunction}(jsonb,jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION {{tenantSchema}}.${evaluatorFunction}(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION {{tenantSchema}}.${createFunction}(jsonb,jsonb),{{tenantSchema}}.${listFunction}(jsonb,jsonb),{{tenantSchema}}.${getFunction}(jsonb,jsonb),{{tenantSchema}}.${evaluatorFunction}(jsonb,jsonb) FROM PUBLIC;
`;

let stack: GovernanceStack;
let config: pg.ClientConfig;
let base: Awaited<ReturnType<typeof bundle>>;
let tenant: string;
let tenantB: string;
let schemaName: string;
const scratch = new Set<string>();

async function bundle(
  version = '1.0.0',
  extraSql?: string | string[],
  alternate = false,
  variant = 'b',
  objectVersion = 1,
  createName = createFunction,
  dualVersion = false,
  worker = false,
) {
  const path = await mkdtemp(join(tmpdir(), 'agentdb-module-test-'));
  scratch.add(path);
  await mkdir(join(path, 'migrations'));
  const key = alternate ? `test.other-${suffix}${variant === 'b' ? '' : variant}` : moduleKey;
  let sql = alternate
    ? migration
        .replaceAll(suffix, suffix + variant)
        .replaceAll(`test.install-${suffix}${variant}`, key)
    : migration;
  if (dualVersion || worker)
    sql = sql.replace(
      "VALUES((ctx->>'tenantId')::uuid,id,p->>'label');",
      "VALUES((ctx->>'tenantId')::uuid,id,p->>'label') ON CONFLICT(tenant_id,label) DO NOTHING;",
    );
  if (worker)
    sql = sql.replaceAll("ARRAY['tenant_client']", "ARRAY['tenant_client','fenced_worker']");
  if (worker)
    sql = sql.replace(
      'USING(tenant_id=core.current_tenant_id()) WITH CHECK(tenant_id=core.current_tenant_id())',
      "USING(current_user='agentdb_owner') WITH CHECK(current_user='agentdb_owner')",
    );
  const hash = (text: string) => createHash('sha256').update(text).digest('hex');
  await writeFile(join(path, 'migrations/000001__records.sql'), sql);
  const migrations = [
    { id: '000001__records', path: 'migrations/000001__records.sql', sha256: hash(sql) },
  ];
  for (const [index, sql] of (typeof extraSql === 'string'
    ? [extraSql]
    : (extraSql ?? [])
  ).entries()) {
    const id = `${String(index + 2).padStart(6, '0')}__upgrade`;
    const migrationPath = `migrations/${id}.sql`;
    await writeFile(join(path, migrationPath), sql);
    migrations.push({ id, path: migrationPath, sha256: hash(sql) });
  }
  const names = (value: string) => (alternate ? value.replaceAll(suffix, suffix + variant) : value);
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
    callerKinds: worker ? ['tenant_client', 'fenced_worker'] : ['tenant_client'],
    capability: names(capability),
    policyScope: 'tenant_module',
    requiredPolicies: key === 'records.create' && !worker ? [names(policyKey)] : [],
    inputSchema,
    outputSchema,
    ...(internal ? { internal: true } : {}),
  });
  const manifest = parseModuleManifest({
    formatVersion: 1,
    moduleKey: key,
    version,
    platform: { minSchema: 177, maxSchema: 340 },
    upgradeFrom: version === '1.0.0' ? [] : ['1.0.0', '1.1.1'],
    retention: 'preserve',
    migrations,
    files: [],
    exports: [
      exported('records.create', 'command', createName, input, output),
      ...(dualVersion
        ? [exported('records.create-v2', 'command', `${createFunction}_v2`, input, output)]
        : []),
      exported('records.get', 'query', getFunction, schema({ objectId }, ['objectId']), output),
      exported(
        'records.list',
        'query',
        listFunction,
        schema(
          {
            limit: { type: 'integer', minimum: 1, maximum: 100 },
            after: { type: 'string', maxLength: 64 },
          },
          ['limit'],
        ),
        schema(
          {
            items: { type: 'array', maxItems: 100, items: schema({ label }, ['label']) },
          },
          ['items'],
        ),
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
        objectTypeVersion: objectVersion,
        list: 'records.list',
        get: 'records.get',
        create: 'records.create',
        actions: {},
        fields: { label },
        filters: [],
        sorts: [],
        maxPageSize: 100,
      },
      ...(dualVersion
        ? [
            {
              key: `${names(resourceKey)}-v2`,
              objectType: names(typeKey),
              objectTypeVersion: 2,
              list: 'records.list',
              get: 'records.get',
              create: 'records.create-v2',
              actions: {},
              fields: { label },
              filters: [],
              sorts: [],
              maxPageSize: 100,
            },
          ]
        : []),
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

/** The same bundle in manifest format 2, optionally with one more module migration. */
async function formatTwo(
  candidate: Awaited<ReturnType<typeof bundle>>,
  contract: { major: number; minor: number },
  extraSql?: string,
) {
  const path = await mkdtemp(join(tmpdir(), 'agentdb-module-v2-test-'));
  scratch.add(path);
  await cp(join(candidate.path, 'migrations'), join(path, 'migrations'), { recursive: true });
  const migrations = [...candidate.manifest.migrations];
  if (extraSql) {
    await writeFile(join(path, 'migrations/000099__extra.sql'), extraSql);
    migrations.push({
      id: '000099__extra',
      path: 'migrations/000099__extra.sql',
      sha256: createHash('sha256').update(extraSql).digest('hex'),
    });
  }
  const manifest: ModuleManifest = parseModuleManifest({
    ...candidate.manifest,
    formatVersion: 2,
    platform: { contract },
    migrations,
  });
  await writeFile(join(path, 'manifest.json'), JSON.stringify(manifest));
  const digest = manifestDigest(manifest);
  return {
    path,
    manifest,
    digest,
    approved: [{ moduleKey: manifest.moduleKey, artifactSha256: digest }],
  };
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

async function publicationClient(): Promise<pg.Client> {
  const client = new pg.Client(config);
  await client.connect();
  await client.query('SET ROLE agentdb_owner');
  return client;
}

function publication(manifest: typeof base.manifest) {
  return {
    manifest,
    artifactSha256: manifestDigest(manifest),
    files: new Map<string, Uint8Array>(),
  };
}

describe('approved module installation transactions', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('module_install', 18873);
    tenant = stack.ids['tenantA']!;
    tenantB = stack.ids['tenantB']!;
    schemaName = `tenant_t_${tenant.replaceAll('-', '')}`;
    config = {
      ...stack.apiConnection,
      user: 'agentdb_migrator',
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
    try {
      await stack?.stop();
    } finally {
      for (const path of scratch) await rm(path, { recursive: true, force: true });
    }
  }, 120000);

  it('installs a format-2 module only against a compatible published platform contract', async () => {
    // The worker variant names only core objects listed in contract 1.0.
    const source = await bundle('1.0.0', undefined, true, 'f', 1, createFunction, false, true);
    for (const contract of [
      { major: 2, minor: 0 },
      { major: 1, minor: 1 },
    ]) {
      const refused = await formatTwo(source, contract);
      await expect(planModule(config, request(refused), refused.approved)).rejects.toMatchObject({
        detail: 'platform compatibility',
      });
    }
    const unlisted = await formatTwo(
      source,
      { major: 1, minor: 0 },
      [
        'CREATE FUNCTION {{tenantSchema}}.unlisted_probe() RETURNS bigint LANGUAGE sql SECURITY DEFINER',
        'SET search_path=pg_catalog AS $$ SELECT count(*) FROM core.message_outbound $$;',
        'ALTER FUNCTION {{tenantSchema}}.unlisted_probe() OWNER TO agentdb_owner;',
        'REVOKE ALL ON FUNCTION {{tenantSchema}}.unlisted_probe() FROM PUBLIC;',
      ].join(String.fromCharCode(10)),
    );
    await expect(planModule(config, request(unlisted), unlisted.approved)).rejects.toMatchObject({
      detail: 'platform contract object',
    });
    const compatible = await formatTwo(source, { major: 1, minor: 0 });
    expect((await planModule(config, request(compatible), compatible.approved)).status).toBe(
      'ready',
    );
    const installed = await applyModule(config, request(compatible), compatible.approved);
    expect(installed).toMatchObject({ moduleVersion: '1.0.0', reused: false });
    const head = await stack.ownerQuery('SELECT max(sequence) AS head FROM core.schema_migrations');
    expect(Number(head.rows[0].head)).toBeGreaterThan(228);
  });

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

  it('requires a transaction and preserves immutable object contracts on direct publication', async () => {
    const client = await publicationClient();
    try {
      const reordered = structuredClone(base.manifest);
      reordered.resources[0]!.fields.label = { maxLength: 64, type: 'string', minLength: 1 };
      await client.query('BEGIN');
      await publishBundle(client, publication(reordered));
      await client.query('COMMIT');

      const equal = structuredClone(base.manifest);
      equal.version = '9.0.0';
      await client.query('BEGIN');
      await publishBundle(client, publication(equal));
      await client.query('COMMIT');

      const outside = structuredClone(base.manifest);
      outside.version = '9.0.1';
      await expect(publishBundle(client, publication(outside))).rejects.toThrow();
      const variants = [
        { type: 'integer', minimum: 0 },
        { type: 'string', minLength: 1, maxLength: 64, enum: ['one', 'two'] },
        { type: ['string', 'null'], minLength: 1, maxLength: 64 },
      ] as const;
      for (const [index, field] of variants.entries()) {
        const changed = structuredClone(base.manifest);
        changed.version = `9.0.${index + 2}`;
        changed.resources[0]!.fields.label = field;
        await client.query('BEGIN');
        await expect(publishBundle(client, publication(changed))).rejects.toThrow(
          'validation_failed',
        );
        await client.query('COMMIT');
      }
      const changedStorage = structuredClone(base.manifest);
      changedStorage.version = '9.0.5';
      changedStorage.resources[0]!.objectType = `test_storage_${suffix}`;
      await client.query('BEGIN');
      await client.query('INSERT INTO core.object_types(type_key,display_name) VALUES($1,$2)', [
        changedStorage.resources[0]!.objectType,
        'storage collision fixture',
      ]);
      await client.query(
        'INSERT INTO core.object_type_versions(type_key,type_version,contract) VALUES($1,1,$2)',
        [
          changedStorage.resources[0]!.objectType,
          { moduleKey, fields: { label }, storage: 'foreign_domain' },
        ],
      );
      await client.query('COMMIT');
      await client.query('BEGIN');
      await expect(publishBundle(client, publication(changedStorage))).rejects.toThrow(
        'validation_failed',
      );
      await client.query('COMMIT');
      const foreign = structuredClone(base.manifest);
      foreign.moduleKey = `test.competing-${suffix}`;
      await client.query('BEGIN');
      await expect(publishBundle(client, publication(foreign))).rejects.toThrow(
        'validation_failed',
      );
      await client.query('COMMIT');

      const incomplete = structuredClone(base.manifest);
      incomplete.moduleKey = `test.incomplete-${suffix}`;
      incomplete.resources[0]!.objectType = `test_incomplete_${suffix}`;
      const incompleteBundle = publication(incomplete);
      await client.query('BEGIN');
      await client.query(
        "INSERT INTO core.modules(module_key,publication_authority) VALUES($1,'approved_first_party')",
        [incomplete.moduleKey],
      );
      await client.query(
        'INSERT INTO core.module_versions(module_key,version,artifact_sha256,manifest,approved_by) VALUES($1,$2,$3,$4,$5)',
        [
          incomplete.moduleKey,
          incomplete.version,
          incompleteBundle.artifactSha256,
          incomplete,
          '11111111-1111-1111-1111-111111111111',
        ],
      );
      await client.query('INSERT INTO core.module_resources VALUES($1,$2,$3,$4)', [
        incomplete.moduleKey,
        incomplete.version,
        incomplete.resources[0]!.key,
        incomplete.resources[0],
      ]);
      await client.query('COMMIT');
      await client.query('BEGIN');
      await expect(publishBundle(client, incompleteBundle)).rejects.toThrow('validation_failed');
      await client.query('COMMIT');

      const published = await stack.ownerQuery(
        'SELECT module_key,version FROM core.module_versions WHERE (module_key=$1 AND version LIKE $2) OR module_key=$3 ORDER BY module_key,version',
        [moduleKey, '9.0.%', foreign.moduleKey],
      );
      expect(published.rows).toEqual([{ module_key: moduleKey, version: '9.0.0' }]);
      const object = await stack.ownerQuery(
        'SELECT contract FROM core.object_type_versions WHERE type_key=$1 AND type_version=1',
        [typeKey],
      );
      expect(object.rows).toEqual([
        { contract: { moduleKey, fields: { label }, storage: 'tenant_domain' } },
      ]);
      const absent = await stack.ownerQuery(
        'SELECT 1 FROM core.object_type_versions WHERE type_key=$1',
        [incomplete.resources[0]!.objectType],
      );
      expect(absent.rowCount).toBe(0);
    } finally {
      await client.end();
    }
  });

  it('serializes independent direct publishers across versions and owners', async () => {
    for (const [index, competingOwner] of [false, true].entries()) {
      const winner = await publicationClient();
      const loser = await publicationClient();
      const first = structuredClone(base.manifest);
      first.version = `9.1.${index}`;
      const second = structuredClone(base.manifest);
      second.version = `9.2.${index}`;
      if (competingOwner) second.moduleKey = `test.racing-${suffix}`;
      else second.resources[0]!.fields.label = { ...label, enum: ['conflict'] };
      try {
        await winner.query('BEGIN');
        await loser.query('BEGIN');
        const loserPid = Number((await loser.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
        await publishBundle(winner, publication(first));
        const pending = publishBundle(loser, publication(second)).then(
          () => ({ accepted: true }),
          () => ({ accepted: false }),
        );
        await expect
          .poll(
            async () =>
              Boolean(
                (
                  await winner.query('SELECT cardinality(pg_blocking_pids($1))>0 AS waiting', [
                    loserPid,
                  ])
                ).rows[0].waiting,
              ),
            { timeout: 10_000 },
          )
          .toBe(true);
        await winner.query('COMMIT');
        expect(await pending).toEqual({ accepted: false });
        await loser.query('COMMIT');
        const rows = await stack.ownerQuery(
          'SELECT module_key,version FROM core.module_versions WHERE (module_key=$1 AND version=$2) OR (module_key=$3 AND version=$4)',
          [moduleKey, first.version, second.moduleKey, second.version],
        );
        expect(rows.rows).toEqual([{ module_key: moduleKey, version: first.version }]);
      } finally {
        await winner.end();
        await loser.end();
      }
    }
  }, 60_000);

  it('commits a denial receipt without domain writes and replays the same denial', async () => {
    const body = { label: 'denied' };
    const headers = stack.ada(`deny-${suffix}`);
    const denied = await stack.post(`/v1/data/${resourceKey}`, body, headers);
    expect(denied.status).toBe(403);
    const repeated = await stack.post(`/v1/data/${resourceKey}`, body, headers);
    expect(repeated.status).toBe(403);
    const listed = await stack.get(`/v1/data/${resourceKey}`, stack.ada(`denied-list-${suffix}`));
    expect(listed.status).toBe(200);
    expect(labelsFromItems(listed.body)).toEqual([]);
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
    expect(labelsFromItems(listed.body)).toEqual(['retained']);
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
    expect(labelsFromItems(listed.body)).toEqual(['retained']);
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
    expect(labelsFromItems(listed.body)).toEqual(['retained']);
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
    expect(labelsFromItems(secondList.body)).toEqual(['tenant-b-only']);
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
    expect(labelsFromItems(listed.body)).toEqual(['retained']);
  }, 120000);

  it('retains a read-only v1 resource alias beside a successor type until explicitly retired', async () => {
    const variant = 'alias';
    const oldKey = `${resourceKey.replaceAll(suffix, suffix + variant)}`;
    const oldType = `${typeKey}${variant}`;
    const nextType = `${oldType}_next`;
    const nextTable = `${table}${variant}_next`;
    const nextCreate = `${createFunction}${variant}_v2`;
    const oldGetFunction = `${getFunction}${variant}`;
    const nextGet = `${getFunction}${variant}_v2`;
    const nextList = `${listFunction}${variant}_v2`;
    const old = await bundle('1.0.0', undefined, true, variant);
    await applyModule(config, request(old, tenant, 0), old.approved);
    const created = await stack.post(
      `/v1/data/${oldKey}`,
      { label: 'historical' },
      stack.ada(`alias-v1-create-${suffix}`),
    );
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const oldId = String(created.body['objectId']);
    const before = await stack.ownerQuery(
      'SELECT object_id,type_key,type_version FROM core.objects WHERE tenant_id=$1 AND object_id=$2',
      [tenant, oldId],
    );
    expect(before.rows).toEqual([{ object_id: oldId, type_key: oldType, type_version: 1 }]);

    const upgradeSql = `
CREATE TABLE {{tenantSchema}}.${nextTable} (
 tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
 object_id uuid NOT NULL, label text NOT NULL, detail text NOT NULL,
 PRIMARY KEY(tenant_id,label),
 FOREIGN KEY(tenant_id,object_id) REFERENCES core.objects(tenant_id,object_id));
ALTER TABLE {{tenantSchema}}.${nextTable} OWNER TO agentdb_owner;
ALTER TABLE {{tenantSchema}}.${nextTable} ENABLE ROW LEVEL SECURITY;
ALTER TABLE {{tenantSchema}}.${nextTable} FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON {{tenantSchema}}.${nextTable} USING(tenant_id=core.current_tenant_id()) WITH CHECK(tenant_id=core.current_tenant_id());
REVOKE ALL ON {{tenantSchema}}.${nextTable} FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION {{tenantSchema}}.${nextCreate}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE id uuid;
BEGIN
 PERFORM core.require_module_context(ctx,'${old.manifest.moduleKey}','${capability.replaceAll(suffix, suffix + variant)}',ARRAY['tenant_client']);
 id:=core.module_object_create(ctx,'${nextType}',1,p->>'label');
 INSERT INTO {{tenantSchema}}.${nextTable}(tenant_id,object_id,label,detail) VALUES((ctx->>'tenantId')::uuid,id,p->>'label',p->>'detail');
 RETURN jsonb_build_object('objectId',id,'label',p->>'label','detail',p->>'detail');
END $$;
CREATE FUNCTION {{tenantSchema}}.${nextGet}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM core.require_module_context(ctx,'${old.manifest.moduleKey}','${capability.replaceAll(suffix, suffix + variant)}',ARRAY['tenant_client']);
 SELECT jsonb_build_object('objectId',object_id,'label',label,'detail',detail) INTO result FROM {{tenantSchema}}.${nextTable} WHERE tenant_id=(ctx->>'tenantId')::uuid AND object_id=(p->>'objectId')::uuid;
 IF result IS NULL THEN PERFORM core.fail_closed('not_found','record'); END IF;
 RETURN result;
END $$;
CREATE FUNCTION {{tenantSchema}}.${nextList}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE items jsonb;
BEGIN
 PERFORM core.require_module_context(ctx,'${old.manifest.moduleKey}','${capability.replaceAll(suffix, suffix + variant)}',ARRAY['tenant_client']);
 SELECT COALESCE(jsonb_agg(jsonb_build_object('label',label,'detail',detail) ORDER BY label),'[]'::jsonb) INTO items FROM (
  SELECT label,detail FROM {{tenantSchema}}.${nextTable} WHERE tenant_id=(ctx->>'tenantId')::uuid
   AND (COALESCE(p->>'after','')='' OR label>p->>'after')
  ORDER BY label LIMIT (p->>'limit')::integer) records;
 RETURN jsonb_build_object('items',items);
END $$;
ALTER FUNCTION {{tenantSchema}}.${nextCreate}(jsonb,jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION {{tenantSchema}}.${nextGet}(jsonb,jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION {{tenantSchema}}.${nextList}(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION {{tenantSchema}}.${nextCreate}(jsonb,jsonb),{{tenantSchema}}.${nextGet}(jsonb,jsonb),{{tenantSchema}}.${nextList}(jsonb,jsonb) FROM PUBLIC;`;
    const detail = { type: 'string' as const, minLength: 1, maxLength: 64 };
    const nextOutput = schema({ objectId, label, detail }, ['objectId', 'label', 'detail']);
    const nextInput = schema({ label, detail }, ['label', 'detail']);
    const buildSuccessor = async (version: string, retireOld: boolean, rewriteOld = false) => {
      const rewriteSql = `CREATE OR REPLACE FUNCTION {{tenantSchema}}.${oldGetFunction}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT '{}'::jsonb $$;`;
      const candidate = await bundle(
        version,
        rewriteOld ? [upgradeSql, rewriteSql] : upgradeSql,
        true,
        variant,
      );
      const manifest = structuredClone(candidate.manifest);
      manifest.upgradeFrom = version === '2.0.0' ? ['1.0.0'] : ['2.0.0'];
      manifest.policies = [];
      const oldCreate = manifest.exports.find((entry) => entry.key === 'records.create')!;
      manifest.exports = manifest.exports.filter((entry) => entry.key !== 'records.create');
      manifest.exports.push({
        ...oldCreate,
        key: 'records.create-v2',
        functionName: nextCreate,
        contractId: `${oldCreate.contractId}.successor`,
        requiredPolicies: [],
        inputSchema: nextInput,
        outputSchema: nextOutput,
      });
      const get = manifest.exports.find((entry) => entry.key === 'records.get')!;
      const list = manifest.exports.find((entry) => entry.key === 'records.list')!;
      manifest.exports.push({
        ...get,
        key: 'records.get-v2',
        functionName: nextGet,
        contractId: `${get.contractId}.successor`,
        outputSchema: nextOutput,
      });
      manifest.exports.push({
        ...list,
        key: 'records.list-v2',
        functionName: nextList,
        contractId: `${list.contractId}.successor`,
        outputSchema: schema(
          {
            items: {
              type: 'array',
              maxItems: 100,
              items: schema({ label, detail }, ['label', 'detail']),
            },
          },
          ['items'],
        ),
      });
      const oldAlias = manifest.resources[0]!;
      delete oldAlias.create;
      manifest.resources.push({
        ...oldAlias,
        key: `${oldKey}-v2`,
        objectType: nextType,
        objectTypeVersion: 1,
        get: 'records.get-v2',
        list: 'records.list-v2',
        create: 'records.create-v2',
        fields: { label, detail },
      });
      if (retireOld) {
        manifest.resources = manifest.resources.filter((entry) => entry.key !== oldKey);
        manifest.exports = manifest.exports.filter(
          (entry) => !['records.get', 'records.list'].includes(entry.key),
        );
      }
      const approvedManifest = parseModuleManifest(manifest);
      await writeFile(join(candidate.path, 'manifest.json'), JSON.stringify(approvedManifest));
      const digest = manifestDigest(approvedManifest);
      return {
        ...candidate,
        manifest: approvedManifest,
        digest,
        approved: [{ moduleKey: approvedManifest.moduleKey, artifactSha256: digest }],
      };
    };
    const next = await buildSuccessor('2.0.0', false);
    await applyModule(config, request(next, tenant, 1), next.approved);
    const catalog = await stack.get('/v1/data/catalog', stack.ada(`alias-catalog-${suffix}`));
    expect(catalog.status).toBe(200);
    const resources = catalog.body['resources'] as Record<string, unknown>[];
    expect(resources.map((entry) => entry['key'])).toEqual(
      expect.arrayContaining([oldKey, `${oldKey}-v2`]),
    );
    const oldRead = await stack.get(
      `/v1/data/${oldKey}/${oldId}`,
      stack.ada(`alias-old-get-${suffix}`),
    );
    expect(oldRead.status, JSON.stringify(oldRead.body)).toBe(200);
    expect(oldRead.body).toEqual({ objectId: oldId, label: 'historical' });
    const oldList = await stack.get(`/v1/data/${oldKey}`, stack.ada(`alias-old-list-${suffix}`));
    expect(oldList.status).toBe(200);
    expect(labelsFromItems(oldList.body)).toEqual(['historical']);
    const oldWrite = await stack.post(
      `/v1/data/${oldKey}`,
      { label: 'should-fail' },
      stack.ada(`alias-old-write-${suffix}`),
    );
    expect(oldWrite.status).toBe(404);
    const current = await stack.post(
      `/v1/data/${oldKey}-v2`,
      { label: 'historical', detail: 'new shape' },
      stack.ada(`alias-v2-create-${suffix}`),
    );
    expect(current.status, JSON.stringify(current.body)).toBe(201);
    expect(current.body).toMatchObject({ label: 'historical', detail: 'new shape' });
    expect(current.body['objectId']).not.toBe(oldId);
    const currentRead = await stack.get(
      `/v1/data/${oldKey}-v2/${current.body['objectId']}`,
      stack.ada(`alias-v2-get-${suffix}`),
    );
    expect(currentRead.status).toBe(200);
    expect(currentRead.body).toEqual(current.body);
    const oldListAfter = await stack.get(
      `/v1/data/${oldKey}`,
      stack.ada(`alias-old-list-after-${suffix}`),
    );
    const nextListAfter = await stack.get(
      `/v1/data/${oldKey}-v2`,
      stack.ada(`alias-next-list-after-${suffix}`),
    );
    expect(oldListAfter.status).toBe(200);
    expect(nextListAfter.status).toBe(200);
    expect(oldListAfter.body['items']).toEqual([{ label: 'historical' }]);
    expect(nextListAfter.body['items']).toEqual([{ label: 'historical', detail: 'new shape' }]);
    const after = await stack.ownerQuery(
      'SELECT object_id,type_key,type_version FROM core.objects WHERE tenant_id=$1 AND object_id=$2',
      [tenant, oldId],
    );
    expect(after.rows).toEqual(before.rows);

    await initializeApplication(config, {
      applicationKey: `test.second-${suffix}`,
      mode: 'attach',
      tenantId: tenantB,
      operatorPrincipalId: stack.ids['bev'],
    });
    await applyModule(config, request(old, tenantB, 0), old.approved);
    const otherOld = await stack.post(
      `/v1/data/${oldKey}`,
      { label: 'tenant-b' },
      stack.bev(`alias-other-v1-${suffix}`),
    );
    expect(otherOld.status).toBe(201);
    await applyModule(config, request(next, tenantB, 1), next.approved);
    const otherNext = await stack.post(
      `/v1/data/${oldKey}-v2`,
      { label: 'tenant-b', detail: 'other tenant' },
      stack.bev(`alias-other-v2-${suffix}`),
    );
    expect(otherNext.status).toBe(201);
    const otherOldList = await stack.get(
      `/v1/data/${oldKey}`,
      stack.bev(`alias-other-old-list-${suffix}`),
    );
    const otherNextList = await stack.get(
      `/v1/data/${oldKey}-v2`,
      stack.bev(`alias-other-next-list-${suffix}`),
    );
    expect(otherOldList.status).toBe(200);
    expect(otherNextList.status).toBe(200);
    expect(otherOldList.body['items']).toEqual([{ label: 'tenant-b' }]);
    expect(otherNextList.body['items']).toEqual([{ label: 'tenant-b', detail: 'other tenant' }]);
    for (const key of [oldKey, `${oldKey}-v2`]) {
      const denied = await stack.get(
        `/v1/data/${key}/${key === oldKey ? oldId : current.body['objectId']}`,
        stack.bev(`alias-cross-tenant-${key}-${suffix}`),
      );
      expect(denied.status).toBe(404);
    }
    const rewritten = await buildSuccessor('3.0.0', false, true);
    const rewriteError = await applyModule(
      config,
      request(rewritten, tenant, 2),
      rewritten.approved,
    ).catch((error) => error);
    expect(rewriteError).toMatchObject({
      code: 'validation_failed',
      detail: 'retained module function changed',
    });
    const active = await stack.ownerQuery(
      'SELECT version,revision FROM core.tenant_modules WHERE tenant_id=$1 AND module_key=$2',
      [tenant, old.manifest.moduleKey],
    );
    expect(active.rows).toEqual([{ version: '2.0.0', revision: '2' }]);
    const unchanged = await stack.get(
      `/v1/data/${oldKey}/${oldId}`,
      stack.ada(`alias-rewrite-rejected-${suffix}`),
    );
    expect(unchanged.status).toBe(200);
    expect(unchanged.body).toEqual(oldRead.body);
    const retired = await buildSuccessor('3.0.0', true);
    await applyModule(config, request(retired, tenant, 2), retired.approved);
    const gone = await stack.get(
      `/v1/data/${oldKey}/${oldId}`,
      stack.ada(`alias-retired-${suffix}`),
    );
    expect(gone.status).toBe(404);
    const goneList = await stack.get(
      `/v1/data/${oldKey}`,
      stack.ada(`alias-retired-list-${suffix}`),
    );
    expect(goneList.status).toBe(404);
    const retained = await stack.get(
      `/v1/data/${oldKey}-v2/${current.body['objectId']}`,
      stack.ada(`alias-current-retained-${suffix}`),
    );
    expect(retained.status).toBe(200);
  }, 120000);

  it('conflicts on a retained natural key across object versions without another effect', async () => {
    const createV2 = `${createFunction}_v2`;
    const upgraded = await bundle(
      '2.0.0',
      [
        `ALTER TABLE {{tenantSchema}}.${table} ADD COLUMN extra_label text;`,
        `CREATE FUNCTION {{tenantSchema}}.${createV2}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE id uuid;
BEGIN
 PERFORM core.require_module_context(ctx,'${moduleKey}','${capability}',ARRAY['tenant_client']);
 id:=core.module_object_create(ctx,'${typeKey}',2,p->>'label');
 INSERT INTO {{tenantSchema}}.${table}(tenant_id,object_id,label) VALUES((ctx->>'tenantId')::uuid,id,p->>'label') ON CONFLICT(tenant_id,label) DO NOTHING;
 RETURN jsonb_build_object('objectId',id,'label',p->>'label');
END $$;
ALTER FUNCTION {{tenantSchema}}.${createV2}(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION {{tenantSchema}}.${createV2}(jsonb,jsonb) FROM PUBLIC;`,
      ],
      false,
      'b',
      2,
      createV2,
    );
    await applyModule(config, request(upgraded, tenant, 2), upgraded.approved);
    const counts = async () =>
      (
        await stack.ownerQuery(
          `SELECT (SELECT count(*) FROM core.objects WHERE tenant_id=$1 AND type_key=$2) AS objects,
           (SELECT count(*) FROM core.module_object_keys WHERE tenant_id=$1 AND object_type=$2) AS keys,
           (SELECT count(*) FROM ${schemaName}.${table} WHERE tenant_id=$1) AS domain,
           (SELECT count(*) FROM core.module_command_invocations WHERE tenant_id=$1 AND module_key=$3) AS receipts`,
          [tenant, typeKey, moduleKey],
        )
      ).rows[0];
    const before = await counts();
    const conflict = await stack.post(
      `/v1/data/${resourceKey}`,
      { label: 'retained' },
      stack.ada(`v2-collision-${suffix}`),
    );
    expect(conflict.status).toBe(409);
    expect(conflict.body['code']).toBe('version_conflict');
    expect(await counts()).toEqual(before);

    const first = await stack.post(
      `/v1/data/${resourceKey}`,
      { label: 'v2-fresh' },
      stack.ada(`v2-first-${suffix}`),
    );
    const second = await stack.post(
      `/v1/data/${resourceKey}`,
      { label: 'v2-fresh' },
      stack.ada(`v2-second-${suffix}`),
    );
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body['objectId']).toBe(first.body['objectId']);
    const sameKey = await stack.ownerQuery(
      'SELECT object_type_version,object_id FROM core.module_object_keys WHERE tenant_id=$1 AND object_type=$2 AND natural_key=$3',
      [tenant, typeKey, 'v2-fresh'],
    );
    expect(sameKey.rows).toEqual([{ object_type_version: 2, object_id: first.body['objectId'] }]);
    const otherTenant = await stack.post(
      `/v1/data/${resourceKey}`,
      { label: 'v2-fresh' },
      stack.bev(`v1-other-tenant-${suffix}`),
    );
    expect(otherTenant.status).toBe(201);
    expect(otherTenant.body['objectId']).not.toBe(first.body['objectId']);
  }, 120000);

  it('serializes authorized cross-version natural-key races for absent and existing keys', async () => {
    const variant = 'race';
    const raceKey = `test.other-${suffix}${variant}`;
    const raceType = `${typeKey}${variant}`;
    const raceTable = `${table}${variant}`;
    const raceCreateV2 = `${createFunction}${variant}_v2`;
    const raceResource = `${resourceKey.replaceAll(suffix, suffix + variant)}`;
    const race = await bundle(
      '1.0.0',
      `CREATE FUNCTION {{tenantSchema}}.${raceCreateV2}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE id uuid;
BEGIN
 PERFORM core.require_module_context(ctx,'${raceKey}','${capability.replaceAll(suffix, suffix + variant)}',ARRAY['tenant_client']);
 id:=core.module_object_create(ctx,'${raceType}',2,p->>'label');
 INSERT INTO {{tenantSchema}}.${raceTable}(tenant_id,object_id,label) VALUES((ctx->>'tenantId')::uuid,id,p->>'label') ON CONFLICT(tenant_id,label) DO NOTHING;
 RETURN jsonb_build_object('objectId',id,'label',p->>'label');
END $$;
ALTER FUNCTION {{tenantSchema}}.${raceCreateV2}(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION {{tenantSchema}}.${raceCreateV2}(jsonb,jsonb) FROM PUBLIC;`,
      true,
      variant,
      1,
      createFunction,
      true,
    );
    await applyModule(config, request(race), race.approved);
    const call = (version: 1 | 2, label: string) =>
      stack.post(
        `/v1/data/${raceResource}${version === 2 ? '-v2' : ''}`,
        { label },
        stack.ada(`race-${version}-${label}-${randomUUID()}`),
      );
    const absent = await Promise.all([call(1, 'simultaneous'), call(2, 'simultaneous')]);
    expect(absent.map((row) => row.status).sort()).toEqual([201, 409]);
    expect(absent.find((row) => row.status === 409)?.body['code']).toBe('version_conflict');
    const winnerVersion = absent[0].status === 201 ? 1 : 2;
    const key = await stack.ownerQuery(
      'SELECT object_type_version,object_id FROM core.module_object_keys WHERE tenant_id=$1 AND object_type=$2 AND natural_key=$3',
      [tenant, raceType, 'simultaneous'],
    );
    expect(key.rows).toHaveLength(1);
    expect(key.rows[0]['object_type_version']).toBe(winnerVersion);
    const effects = await stack.ownerQuery(
      `SELECT (SELECT count(*) FROM core.objects WHERE tenant_id=$1 AND type_key=$2) AS objects,
       (SELECT count(*) FROM core.module_object_keys WHERE tenant_id=$1 AND object_type=$2) AS keys,
       (SELECT count(*) FROM core.module_command_invocations WHERE tenant_id=$1 AND module_key=$3) AS receipts`,
      [tenant, raceType, raceKey],
    );
    expect(effects.rows).toEqual([{ objects: '1', keys: '1', receipts: '1' }]);
    const list = await stack.get(`/v1/data/${raceResource}`, stack.ada(randomUUID()));
    expect(list.status).toBe(200);
    expect(labelsFromItems(list.body)).toEqual(['simultaneous']);

    const existing = await call(1, 'existing');
    expect(existing.status).toBe(201);
    const both = await Promise.all([call(1, 'existing'), call(2, 'existing')]);
    expect(both.map((row) => row.status).sort()).toEqual([201, 409]);
    expect(both[0].body['objectId']).toBe(existing.body['objectId']);
    expect(both[1].body['code']).toBe('version_conflict');
    const remaining = await stack.ownerQuery(
      'SELECT object_type_version,object_id FROM core.module_object_keys WHERE tenant_id=$1 AND object_type=$2 AND natural_key=$3',
      [tenant, raceType, 'existing'],
    );
    expect(remaining.rows).toEqual([
      { object_type_version: 1, object_id: existing.body['objectId'] },
    ]);

    for (const fixture of [
      { label: 'wrong-key-version', keyVersion: 2, canonicalType: raceType, canonicalVersion: 1 },
      {
        label: 'wrong-object-version',
        keyVersion: 1,
        canonicalType: raceType,
        canonicalVersion: 2,
      },
      { label: 'wrong-object-type', keyVersion: 1, canonicalType: typeKey, canonicalVersion: 1 },
    ]) {
      const objectId = randomUUID();
      await stack.ownerQuery(
        'INSERT INTO core.objects(tenant_id,object_id,type_key,type_version) VALUES($1,$2,$3,$4)',
        [tenant, objectId, fixture.canonicalType, fixture.canonicalVersion],
      );
      await stack.ownerQuery(
        'INSERT INTO core.module_object_keys(tenant_id,object_type,object_type_version,natural_key,object_id) VALUES($1,$2,$3,$4,$5)',
        [tenant, raceType, fixture.keyVersion, fixture.label, objectId],
      );
      const before = await stack.ownerQuery(
        'SELECT count(*) AS receipts FROM core.module_command_invocations WHERE tenant_id=$1 AND module_key=$2',
        [tenant, raceKey],
      );
      const domainBefore = await stack.get(`/v1/data/${raceResource}`, stack.ada(randomUUID()));
      const rejected = await call(1, fixture.label);
      expect(rejected.status).toBe(409);
      expect(rejected.body['code']).toBe('version_conflict');
      const after = await stack.ownerQuery(
        'SELECT count(*) AS receipts FROM core.module_command_invocations WHERE tenant_id=$1 AND module_key=$2',
        [tenant, raceKey],
      );
      expect(after.rows).toEqual(before.rows);
      const domainAfter = await stack.get(`/v1/data/${raceResource}`, stack.ada(randomUUID()));
      expect(domainAfter).toEqual(domainBefore);
    }
  }, 120000);

  it('drains every live processing state and installation binding before replacement', async () => {
    const variant = 'drain';
    const v1 = await bundle('1.0.0', undefined, true, variant, 1, createFunction, false, true);
    const v2 = await bundle('2.0.0', undefined, true, variant, 1, createFunction, false, true);
    const install = (
      candidate: Awaited<ReturnType<typeof bundle>>,
      revision: number,
      exports: boolean,
    ) => {
      const entry = candidate.manifest.exports.find((item) => item.key === 'records.create')!;
      return applyModule(
        config,
        {
          ...request(candidate, tenant, revision),
          installationId: stack.ids['installationA'],
          requirements: [
            {
              module_key: candidate.manifest.moduleKey,
              version: candidate.manifest.version,
              artifact_sha256: candidate.digest,
              exports: exports
                ? [
                    {
                      kind: 'command',
                      key: entry.key,
                      export_version: entry.version,
                      contract_id: entry.contractId,
                    },
                  ]
                : [],
            },
          ],
        },
        candidate.approved,
      );
    };
    await install(v1, 0, true);
    const fixture = processingFixture(stack);
    const { item } = await fixture.admit(`drain-${suffix}`);
    const processingId = String(item['processingId']);
    const runId = String(item['runId']);
    await stack.ownerQuery(
      "UPDATE core.work_items SET lifecycle='settled',settlement_kind='failed' WHERE tenant_id=$1 AND run_id=$2",
      [tenant, runId],
    );
    await stack.ownerQuery(
      "UPDATE core.runs SET lifecycle='failed' WHERE tenant_id=$1 AND run_id=$2",
      [tenant, runId],
    );
    await stack.ownerQuery(
      "UPDATE core.queue_dispatches SET lifecycle='settled' WHERE tenant_id=$1 AND dispatch_id=$2",
      [tenant, item['dispatchId']],
    );
    for (const state of ['queued', 'processing', 'retry', 'paused', 'review_required']) {
      await stack.ownerQuery(
        'UPDATE core.processing_items SET state=$3 WHERE tenant_id=$1 AND processing_id=$2',
        [tenant, processingId, state],
      );
      await expect(install(v2, 1, true)).rejects.toMatchObject({
        code: 'validation_failed',
        detail: 'module dependency drain required',
      });
      const held = await stack.ownerQuery(
        'SELECT admission_hold FROM core.tenant_modules WHERE tenant_id=$1 AND module_key=$2',
        [tenant, v1.manifest.moduleKey],
      );
      expect(held.rows[0]['admission_hold']).toBeNull();
    }
    await stack.ownerQuery(
      "UPDATE core.processing_items SET state='completed' WHERE tenant_id=$1 AND processing_id=$2",
      [tenant, processingId],
    );
    const input = await finalizeArtifactViaApi(stack, 'drain-binding', randomUUID());
    const admitted = await stack.post(
      '/v1/queries',
      { installationId: stack.ids['installationA'], input: { sha256: input.sha256 } },
      stack.ada(randomUUID()),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    await expect(install(v1, 1, false)).rejects.toMatchObject({
      detail: 'module dependency drain required',
    });
    await expect(install(v2, 1, true)).rejects.toMatchObject({
      detail: 'module dependency drain required',
    });
    await expect(applyModule(config, request(v2, tenant, 1), v2.approved)).rejects.toMatchObject({
      detail: 'module dependency drain required',
    });
    await stack.ownerQuery(
      "UPDATE core.work_items SET lifecycle='settled',settlement_kind='succeeded' WHERE tenant_id=$1 AND run_id=$2",
      [tenant, admitted.body['runId']],
    );
    await stack.ownerQuery(
      "UPDATE core.runs SET lifecycle='succeeded' WHERE tenant_id=$1 AND run_id=$2",
      [tenant, admitted.body['runId']],
    );
    await stack.ownerQuery(
      "UPDATE core.queue_dispatches SET lifecycle='settled' WHERE tenant_id=$1 AND dispatch_id=$2",
      [tenant, admitted.body['dispatchId']],
    );
    expect((await install(v1, 1, false)).reused).toBe(true);
    expect((await install(v2, 1, true)).revision).toBe(2);
  }, 180000);

  it('lets an admitted run win the lock race and reject package replacement', async () => {
    const variant = 'drainrace';
    const v1 = await bundle('1.0.0', undefined, true, variant, 1, createFunction, false, true);
    const v2 = await bundle('2.0.0', undefined, true, variant, 1, createFunction, false, true);
    const install = (
      candidate: Awaited<ReturnType<typeof bundle>>,
      revision: number,
      timeoutMs = 20_000,
    ) => {
      const entry = candidate.manifest.exports.find((item) => item.key === 'records.create')!;
      return applyModule(
        config,
        {
          ...request(candidate, tenant, revision),
          installationId: stack.ids['installationA'],
          requirements: [
            {
              module_key: candidate.manifest.moduleKey,
              version: candidate.manifest.version,
              artifact_sha256: candidate.digest,
              exports: [
                {
                  kind: 'command',
                  key: entry.key,
                  export_version: entry.version,
                  contract_id: entry.contractId,
                },
              ],
            },
          ],
        },
        candidate.approved,
        { timeoutMs },
      );
    };
    await install(v1, 0);
    const input = await finalizeArtifactViaApi(stack, 'drain-race', randomUUID());
    const source = await stack.post(
      '/v1/queries',
      { installationId: stack.ids['installationA'], input: { sha256: input.sha256 } },
      stack.ada(randomUUID()),
    );
    expect(source.status, JSON.stringify(source.body)).toBe(202);
    await stack.ownerQuery(
      "UPDATE core.work_items SET lifecycle='settled',settlement_kind='succeeded' WHERE tenant_id=$1 AND run_id=$2",
      [tenant, source.body['runId']],
    );
    await stack.ownerQuery(
      "UPDATE core.runs SET lifecycle='succeeded' WHERE tenant_id=$1 AND run_id=$2",
      [tenant, source.body['runId']],
    );
    await stack.ownerQuery(
      "UPDATE core.queue_dispatches SET lifecycle='settled' WHERE tenant_id=$1 AND dispatch_id=$2",
      [tenant, source.body['dispatchId']],
    );
    const blocker = await publicationClient();
    const observer = new pg.Client(config);
    await observer.connect();
    let replacement: Promise<unknown> | undefined;
    try {
      await blocker.query('BEGIN');
      const pid = Number((await blocker.query('SELECT pg_backend_pid() AS pid')).rows[0]['pid']);
      const admittedRunId = randomUUID();
      await blocker.query(
        "INSERT INTO core.objects(tenant_id,object_id,type_key,type_version,workspace_id) SELECT tenant_id,$2,'run',1,workspace_id FROM core.objects WHERE tenant_id=$1 AND object_id=$3",
        [tenant, admittedRunId, source.body['runId']],
      );
      await blocker.query(
        "INSERT INTO core.runs(tenant_id,run_id,workspace_id,installation_id,definition_id,version_id,deployment_id,pool_id,lifecycle,input_artifact_id) SELECT tenant_id,$2,workspace_id,installation_id,definition_id,version_id,deployment_id,pool_id,'queued',input_artifact_id FROM core.runs WHERE tenant_id=$1 AND run_id=$3",
        [tenant, admittedRunId, source.body['runId']],
      );
      const started = Date.now();
      await expect(install(v2, 1, 300)).rejects.toMatchObject({
        name: 'DeploymentBusyError',
        message: 'deployment_busy',
      });
      expect(Date.now() - started).toBeLessThan(4000);
      const noHold = await stack.ownerQuery(
        'SELECT admission_hold FROM core.tenant_modules WHERE tenant_id=$1 AND module_key=$2',
        [tenant, v1.manifest.moduleKey],
      );
      expect(noHold.rows[0]['admission_hold']).toBeNull();
      let replacementState: unknown = 'pending';
      replacement = install(v2, 1).then(
        () => (replacementState = null),
        (error: unknown) => (replacementState = error),
      );
      await expect
        .poll(
          async () => {
            const waiting = Number(
              (
                await observer.query(
                  'SELECT count(*) AS waiting FROM pg_stat_activity a WHERE $1=ANY(pg_blocking_pids(a.pid))',
                  [pid],
                )
              ).rows[0]['waiting'],
            );
            if (!waiting && replacementState !== 'pending')
              throw new Error(`replacement settled before lock: ${String(replacementState)}`);
            return waiting;
          },
          { timeout: 10_000 },
        )
        .toBeGreaterThan(0);
      await blocker.query('COMMIT');
      expect(await replacement).toMatchObject({ detail: 'module dependency drain required' });
      const current = await stack.ownerQuery(
        'SELECT version,admission_hold FROM core.tenant_modules WHERE tenant_id=$1 AND module_key=$2',
        [tenant, v1.manifest.moduleKey],
      );
      expect(current.rows).toEqual([{ version: '1.0.0', admission_hold: null }]);
    } finally {
      await blocker.query('ROLLBACK').catch(() => undefined);
      if (replacement) await replacement;
      await blocker.end();
      await observer.end();
    }
  }, 120000);

  it('reconciles a crashed applying transaction and clears its hold without losing committed data', async () => {
    const variant = 'crash';
    const ownedBase = await bundle('1.0.0', undefined, true, variant);
    const ownedKey = ownedBase.manifest.moduleKey;
    const ownedResource = resourceKey.replaceAll(suffix, suffix + variant);
    const ownedTable = table.replaceAll(suffix, suffix + variant);
    await applyModule(config, request(ownedBase), ownedBase.approved);
    const created = await stack.post(
      `/v1/data/${ownedResource}`,
      { label: 'survives-process-loss' },
      stack.ada(`crash-create-${suffix}`),
    );
    expect(created.status).toBe(201);
    const beforeLedger = await stack.ownerQuery(
      'SELECT migration_id,sha256,attempt_id FROM core.module_migrations WHERE tenant_id=$1 AND module_key=$2 ORDER BY migration_id',
      [tenant, ownedKey],
    );
    const barrier = randomUUID();
    const upgrade = await bundle(
      '1.1.0',
      `ALTER TABLE {{tenantSchema}}.${ownedTable} ADD COLUMN crash_marker text; SELECT pg_advisory_xact_lock(hashtextextended('${barrier}',169));`,
      true,
      variant,
    );
    const blocker = new pg.Client(config);
    try {
      await blocker.connect();
      const blockerIdentity = await blocker.query(
        'SELECT pg_backend_pid() AS pid,current_database() AS database',
      );
      const blockerPid = Number(blockerIdentity.rows[0].pid);
      await blocker.query('SELECT pg_advisory_lock(hashtextextended($1,169))', [barrier]);
      const applicationName = `module-crash-${suffix}`;
      const connection = new URL('postgresql://127.0.0.1');
      connection.port = String(config.port);
      connection.username = 'agentdb_migrator';
      connection.password = String(config.password);
      connection.pathname = `/${String(config.database)}`;
      connection.searchParams.set('application_name', applicationName);
      const child = spawn(
        process.execPath,
        [
          fileURLToPath(new URL('../../scripts/module-deploy.mjs', import.meta.url)),
          '--operation',
          'apply',
        ],
        {
          shell: false,
          windowsHide: true,
          stdio: ['pipe', 'ignore', 'ignore'],
          env: {
            ...process.env,
            AGENTDB_DEPLOYMENT_DATABASE_URL: connection.toString(),
            AGENTDB_DEPLOYMENT_APPROVED_ARTIFACTS: JSON.stringify(upgrade.approved),
          },
        },
      );
      const exited = new Promise<number | null>((resolve) => {
        child.once('error', () => resolve(-1));
        child.once('close', resolve);
      });
      try {
        child.stdin.on('error', () => undefined);
        child.stdin.end(JSON.stringify(request(upgrade, tenant, 1)));
        await expect
          .poll(
            async () => {
              // Keep the login role: SET ROLE owner cannot inspect another migrator's state.
              const active = await blocker.query(
                "SELECT a.pid FROM pg_stat_activity a JOIN pg_locks l ON l.pid=a.pid WHERE a.application_name=$1 AND a.state='active' AND a.xact_start IS NOT NULL AND l.locktype='advisory' AND NOT l.granted AND $2=ANY(pg_blocking_pids(a.pid))",
                [applicationName, blockerPid],
              );
              return { waiting: active.rowCount, exitCode: child.exitCode };
            },
            { timeout: 30_000 },
          )
          .toEqual({ waiting: 1, exitCode: null });
        const applying = await stack.ownerQuery(
          "SELECT r.attempt_id,r.status,t.version,t.revision,t.admission_hold FROM core.module_installation_runs r JOIN core.tenant_modules t USING(tenant_id,module_key) WHERE r.tenant_id=$1 AND r.module_key=$2 AND r.status='applying'",
          [tenant, ownedKey],
        );
        expect(applying.rows).toHaveLength(1);
        const attemptId = String(applying.rows[0].attempt_id);
        expect(applying.rows[0]).toEqual({
          attempt_id: attemptId,
          status: 'applying',
          version: '1.0.0',
          revision: '1',
          admission_hold: attemptId,
        });
        const ownedBackend = await stack.ownerQuery(
          'SELECT pid,datname,usename FROM pg_stat_activity WHERE application_name=$1',
          [applicationName],
        );
        expect(ownedBackend.rows).toHaveLength(1);
        expect(ownedBackend.rows[0]).toMatchObject({
          datname: blockerIdentity.rows[0].database,
          usename: 'agentdb_migrator',
        });
        const terminated = await blocker.query('SELECT pg_terminate_backend($1) AS terminated', [
          ownedBackend.rows[0].pid,
        ]);
        expect(terminated.rows).toEqual([{ terminated: true }]);
        expect(await exited).not.toBe(0);
        await expect
          .poll(
            async () =>
              (
                await stack.ownerQuery(
                  'SELECT pid FROM pg_stat_activity WHERE application_name=$1',
                  [applicationName],
                )
              ).rowCount,
            { timeout: 10_000 },
          )
          .toBe(0);
        const marker = await stack.ownerQuery(
          'SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2 AND column_name=$3',
          [schemaName, ownedTable, 'crash_marker'],
        );
        expect(marker.rowCount).toBe(0);
        expect(
          (
            await stack.ownerQuery(
              'SELECT migration_id,sha256,attempt_id FROM core.module_migrations WHERE tenant_id=$1 AND module_key=$2 ORDER BY migration_id',
              [tenant, ownedKey],
            )
          ).rows,
        ).toEqual(beforeLedger.rows);
        const interrupted = await stack.ownerQuery(
          'SELECT r.status,t.version,t.admission_hold FROM core.module_installation_runs r JOIN core.tenant_modules t USING(tenant_id,module_key) WHERE r.tenant_id=$1 AND r.attempt_id=$2',
          [tenant, attemptId],
        );
        expect(interrupted.rows).toEqual([
          { status: 'applying', version: '1.0.0', admission_hold: attemptId },
        ]);
        await blocker.query('SELECT pg_advisory_unlock(hashtextextended($1,169))', [barrier]);

        const recovered = await applyModule(config, request(upgrade, tenant, 1), upgrade.approved);
        expect(recovered).toMatchObject({
          status: 'installed',
          moduleVersion: '1.1.0',
          revision: 2,
          reused: false,
        });
        const failedAttempt = await stack.ownerQuery(
          'SELECT status,error_code,finished_at IS NOT NULL AS finished FROM core.module_installation_runs WHERE tenant_id=$1 AND attempt_id=$2',
          [tenant, attemptId],
        );
        expect(failedAttempt.rows).toEqual([
          { status: 'failed', error_code: 'interrupted_installation', finished: true },
        ]);
        const active = await stack.ownerQuery(
          'SELECT version,revision,admission_hold FROM core.tenant_modules WHERE tenant_id=$1 AND module_key=$2',
          [tenant, ownedKey],
        );
        expect(active.rows).toEqual([{ version: '1.1.0', revision: '2', admission_hold: null }]);
        const committedMarker = await stack.ownerQuery(
          'SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2 AND column_name=$3',
          [schemaName, ownedTable, 'crash_marker'],
        );
        expect(committedMarker.rows).toEqual([{ column_name: 'crash_marker' }]);
        const ledger = await stack.ownerQuery(
          'SELECT migration_id,sha256,attempt_id FROM core.module_migrations WHERE tenant_id=$1 AND module_key=$2 ORDER BY migration_id',
          [tenant, ownedKey],
        );
        expect(ledger.rows).toHaveLength(2);
        expect(ledger.rows[0]).toEqual(beforeLedger.rows[0]);
        expect(ledger.rows[1]).toEqual({
          migration_id: upgrade.manifest.migrations[1]!.id,
          sha256: upgrade.manifest.migrations[1]!.sha256,
          attempt_id: recovered.attemptId,
        });
        const listed = await stack.get(
          `/v1/data/${ownedResource}`,
          stack.ada(`crash-recovered-list-${suffix}`),
        );
        expect(listed.status).toBe(200);
        expect(labelsFromItems(listed.body)).toEqual(['survives-process-loss']);
        const installedEvents = await stack.ownerQuery(
          "SELECT payload->>'attemptId' AS attempt_id FROM core.events WHERE tenant_id=$1 AND type_key='module.installed' AND payload->>'moduleKey'=$2 AND payload->>'moduleVersion'='1.1.0'",
          [tenant, ownedKey],
        );
        expect(installedEvents.rows).toEqual([{ attempt_id: recovered.attemptId }]);
      } finally {
        if (child.exitCode === null && child.signalCode === null) child.kill();
        await exited;
      }
    } finally {
      await blocker.end();
    }
  }, 120_000);

  it('serializes retained and current agent cohorts at one module natural key', async () => {
    const variant = 'cohorts';
    const candidate = await bundle(
      '1.0.0',
      undefined,
      true,
      variant,
      1,
      createFunction,
      false,
      true,
    );
    const key = candidate.manifest.moduleKey;
    const objectType = `${typeKey}${variant}`;
    const command = candidate.manifest.exports.find((entry) => entry.key === 'records.create')!;
    const attach = (installationId: string) =>
      applyModule(
        config,
        {
          ...request(candidate, tenant, 1),
          installationId,
          requirements: [
            {
              module_key: key,
              version: candidate.manifest.version,
              artifact_sha256: candidate.digest,
              exports: [
                {
                  kind: 'command',
                  key: command.key,
                  export_version: command.version,
                  contract_id: command.contractId,
                },
              ],
            },
          ],
        },
        candidate.approved,
      );
    await applyModule(
      config,
      {
        ...request(candidate, tenant, 0),
        installationId: stack.ids.installationA,
        requirements: [
          {
            module_key: key,
            version: candidate.manifest.version,
            artifact_sha256: candidate.digest,
            exports: [
              {
                kind: 'command',
                key: command.key,
                export_version: command.version,
                contract_id: command.contractId,
              },
            ],
          },
        ],
      },
      candidate.approved,
    );
    const v1 = (
      await stack.ownerQuery(
        'SELECT definition_id,version_id,deployment_id,pool_id FROM core.agent_deployments WHERE tenant_id=$1 AND installation_id=$2',
        [tenant, stack.ids.installationA],
      )
    ).rows[0]!;
    const admit = async (installationId: string, name: string) => {
      const input = await finalizeArtifactViaApi(stack, name, randomUUID());
      const response = await stack.post(
        '/v1/queries',
        {
          installationId,
          input: { sha256: input.sha256 },
        },
        stack.ada(randomUUID()),
      );
      expect(response.status, JSON.stringify(response.body)).toBe(202);
      return response.body;
    };
    const oldRun = await admit(stack.ids.installationA, 'retained-cohort-old');
    await stack.ownerQuery(
      "UPDATE core.pool_workers SET status='disabled' WHERE pool_id=$1 AND principal_id=$2",
      [v1['pool_id'], stack.ids.worker2],
    );
    await stack.ownerQuery('SELECT core.retain_agent_cohort($1,$2,$3)', [
      tenant,
      stack.ids.installationA,
      v1['deployment_id'],
    ]);
    const version = await stack.post(
      `/v1/admin/agent-definitions/${v1['definition_id']}/versions`,
      {
        versionLabel: '2.0.0',
        executableSha256: '33'.repeat(32),
        manifestSha256: '44'.repeat(32),
      },
      platformHeaders(`cohort-version-${suffix}`),
    );
    expect(version.status, JSON.stringify(version.body)).toBe(201);
    const pool = await stack.post(
      '/v1/admin/pools',
      {
        definitionId: v1['definition_id'],
        versionId: version.body['versionId'],
        name: `cohort-v2-${suffix}`,
      },
      platformHeaders(`cohort-pool-${suffix}`),
    );
    expect(pool.status, JSON.stringify(pool.body)).toBe(201);
    const worker = await stack.post(
      `/v1/admin/pools/${pool.body['poolId']}/workers`,
      {
        principalId: stack.ids.worker2,
      },
      platformHeaders(`cohort-worker-${suffix}`),
    );
    expect(worker.status, JSON.stringify(worker.body)).toBe(201);
    const installation = await stack.post(
      '/v1/admin/installations',
      {
        tenantId: tenant,
        definitionId: v1['definition_id'],
        versionId: version.body['versionId'],
        agentPrincipalId: stack.ids.agent,
      },
      platformHeaders(`cohort-install-${suffix}`),
    );
    expect(installation.status, JSON.stringify(installation.body)).toBe(201);
    const deployment = await stack.post(
      '/v1/admin/deployments',
      {
        tenantId: tenant,
        installationId: installation.body['installationId'],
        poolId: pool.body['poolId'],
      },
      platformHeaders(`cohort-deploy-${suffix}`),
    );
    expect(deployment.status, JSON.stringify(deployment.body)).toBe(201);
    const reused = await attach(String(installation.body['installationId']));
    expect(reused.reused).toBe(true);
    const newRun = await admit(String(installation.body['installationId']), 'current-cohort-new');
    const pins = await stack.ownerQuery(
      'SELECT run_id,version,artifact_sha256 FROM core.run_module_dependencies WHERE tenant_id=$1 AND module_key=$2 AND run_id=ANY($3::uuid[]) ORDER BY run_id',
      [tenant, key, [oldRun['runId'], newRun['runId']]],
    );
    expect(pins.rows).toHaveLength(2);
    expect(pins.rows.every((row) => row['version'] === '1.0.0')).toBe(true);
    const claim = async (dispatchId: string, workerName: 'worker-1' | 'worker-2') => {
      if (workerName === 'worker-1')
        return (await claimAndParse(stack, dispatchId, randomUUID())).resource;
      await stack.admitFixtureDispatch(dispatchId);
      const response = await stack.withOnlyFixtureDispatch(dispatchId, () =>
        stack.post(
          '/v1/worker/claims',
          { poolId: pool.body['poolId'] },
          stack.worker(workerName, randomUUID()),
        ),
      );
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      return parseClaimResource(response.body);
    };
    const start = async (dispatchId: string, workerName: 'worker-1' | 'worker-2') => {
      const active = await claim(dispatchId, workerName);
      const response = await stack.post(
        `/v1/worker/attempts/${active.attemptId}/executions`,
        {
          generation: active.generation,
        },
        stack.workerAttempt(active.token, randomUUID(), workerName),
      );
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      return { active, workerName, executionId: String(response.body['executionId']) };
    };
    const oldAttempt = await start(String(oldRun['dispatchId']), 'worker-1');
    const newAttempt = await start(String(newRun['dispatchId']), 'worker-2');
    const call = (attempt: Awaited<ReturnType<typeof start>>, natural: string) =>
      stack.post(
        `/v1/worker/attempts/${attempt.active.attemptId}/modules/${key}/commands/records.create`,
        {
          generation: attempt.active.generation,
          executionId: attempt.executionId,
          moduleVersion: candidate.manifest.version,
          artifactSha256: candidate.digest,
          exportVersion: command.version,
          contractId: command.contractId,
          workerRequestId: randomUUID(),
          input: { label: natural },
        },
        stack.workerAttempt(attempt.active.token, randomUUID(), attempt.workerName),
      );
    const natural = `retained-current-${suffix}`;
    const blocker = await publicationClient();
    const identity = `${tenant}${objectType}${natural}`;
    try {
      const pid = Number((await blocker.query('SELECT pg_backend_pid() AS pid')).rows[0]['pid']);
      await blocker.query('SELECT pg_advisory_lock(hashtextextended($1,169))', [identity]);
      const calls = [call(oldAttempt, natural), call(newAttempt, natural)];
      await expect
        .poll(
          async () =>
            Number(
              (
                await blocker.query(
                  "SELECT count(*) AS waiting FROM pg_stat_activity a JOIN pg_locks l ON l.pid=a.pid WHERE l.locktype='advisory' AND NOT l.granted AND $1=ANY(pg_blocking_pids(a.pid))",
                  [pid],
                )
              ).rows[0]['waiting'],
            ),
          { timeout: 10_000 },
        )
        .toBe(2);
      await blocker.query('SELECT pg_advisory_unlock(hashtextextended($1,169))', [identity]);
      const results = await Promise.all(calls);
      expect(results.map((result) => result.status)).toEqual([200, 200]);
      expect(results[0].body['objectId']).toBe(results[1].body['objectId']);
      const effects = await stack.ownerQuery(
        `SELECT
          (SELECT count(*)::int FROM core.objects WHERE tenant_id=$1 AND type_key=$2) AS objects,
          (SELECT count(*)::int FROM core.module_object_keys WHERE tenant_id=$1 AND object_type=$2) AS keys,
          (SELECT count(*)::int FROM core.module_worker_receipts WHERE tenant_id=$1 AND module_key=$3) AS receipts`,
        [tenant, objectType, key],
      );
      expect(effects.rows).toEqual([{ objects: 1, keys: 1, receipts: 2 }]);
    } finally {
      await blocker
        .query('SELECT pg_advisory_unlock(hashtextextended($1,169))', [identity])
        .catch(() => undefined);
      await blocker.end();
    }
  }, 180_000);
});
