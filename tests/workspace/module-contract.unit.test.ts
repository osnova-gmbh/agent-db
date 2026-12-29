import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  assertValue,
  validateAssertionSchema,
  parseModuleManifest,
  canonicalJson,
  manifestDigest,
  loadModuleBundle,
  assertTransactionalModuleSql,
  generateModuleContractBundle,
  MODULE_CONTRACT_SCHEMAS,
  type ModuleManifest,
} from '../../packages/module-kit/src/index.js';
import { dependencyExports } from '../../packages/deployment/src/modules/registry.js';
const closed = { type: 'object', properties: {}, additionalProperties: false } as const;
function fixture(): ModuleManifest {
  return {
    formatVersion: 1,
    moduleKey: 'example.requests',
    version: '1.0.0',
    platform: { minSchema: 168, maxSchema: 999999 },
    upgradeFrom: [],
    retention: 'preserve',
    migrations: [],
    files: [],
    exports: [
      {
        key: 'requests.get',
        kind: 'query',
        version: '1.0.0',
        contractId: 'requests.get.v1',
        inputSchema: closed,
        outputSchema: closed,
        functionName: 'requests_get',
        callerKinds: ['tenant_client', 'fenced_worker'],
        capability: 'requests.read',
        policyScope: 'tenant_module',
        requiredPolicies: [],
      },
    ],
    resources: [],
    policies: [],
    evidence: [],
  };
}
describe('approved module contract boundaries', () => {
  it('generates independent immutable worker contracts and typed Python records', () => {
    const m = fixture();
    m.exports[0]!.inputSchema = {
      type: 'object',
      properties: { requestId: { type: 'string', maxLength: 128 } },
      required: ['requestId'],
      additionalProperties: false,
    };
    const bundle = generateModuleContractBundle(m, manifestDigest(m));
    const spec = bundle.openapi as { paths: Record<string, unknown> };
    expect(
      spec.paths['/v1/worker/attempts/{attemptId}/modules/example.requests/queries/requests.get'],
    ).toBeDefined();
    expect(bundle.python).toContain('TypedDict(');
    expect(bundle.python).toContain('"requestId": str');
    expect(bundle.typescript).toContain('"requestId":string');
    expect(Object.keys(MODULE_CONTRACT_SCHEMAS)).toEqual([
      'manifest',
      'export',
      'resource',
      'evidence',
      'semanticContract',
    ]);
    expect(bundle.catalog).not.toHaveProperty('functionName');
  });
  it('rejects duplicate required coverage, legacy aliases and unsupported event versions', () => {
    const m = fixture();
    m.exports[0]!.requiredPolicies = ['missing.policy', 'missing.policy'];
    expect(() => parseModuleManifest(m)).toThrow();
    m.exports[0]!.requiredPolicies = [];
    m.exports.push({
      ...m.exports[0]!,
      key: 'policy.evaluate',
      kind: 'evaluator',
      functionName: 'policy_evaluate',
    });
    m.hooks = {
      legacyPolicies: [
        {
          evaluatorKey: 'policy.alias',
          evaluatorVersion: 1,
          enforcementPoint: 'stage.one',
          evaluate: 'policy.evaluate',
        },
        {
          evaluatorKey: 'policy.alias',
          evaluatorVersion: 1,
          enforcementPoint: 'stage.two',
          evaluate: 'policy.evaluate',
        },
      ],
    };
    expect(() => parseModuleManifest(m)).toThrow();
    m.hooks.legacyPolicies = [m.hooks.legacyPolicies![0]!];
    m.policies = [
      {
        key: 'policy.alias',
        version: '1.0.0',
        evaluator: 'policy.evaluate',
        parametersSchema: closed,
        factsSchema: closed,
        defaults: {},
        enforcementPoints: ['stage.one'],
        mandatory: true,
      },
    ];
    expect(() => parseModuleManifest(m)).toThrow();
    m.policies = [];
    delete m.hooks;
    m.eventTypes = [
      { key: 'request.created', version: 2, displayName: 'Request created', payloadSchema: closed },
    ];
    expect(() => parseModuleManifest(m)).toThrow();
  });
  it.each([
    { type: 'integer', minLength: 1 },
    { type: 'string', maxLength: -1 },
    { type: 'string', maxLength: 2.5 },
    { type: 'string', minLength: 4, maxLength: 3 },
    { type: 'array', items: { type: 'boolean' }, maxItems: 2, minItems: 3 },
    { type: 'integer', minimum: 9, maximum: 1 },
    { type: 'integer', minimum: Infinity },
    { type: 'string', maxLength: 5, pattern: '.*' },
    { type: 'string', maxLength: 5, const: 'x' },
    { type: ['string', 'number'], maxLength: 5 },
    { type: ['null', 'null'] },
    { type: ['string', 'null', 'number'] },
    {
      type: 'object',
      properties: { constructor: { type: 'boolean' } },
      additionalProperties: false,
    },
    { type: 'object', properties: {}, additionalProperties: true },
    { type: 'array', items: { type: 'boolean' } },
    {
      type: 'object',
      properties: { ok: { type: 'boolean' } },
      required: ['ok', 'ok'],
      additionalProperties: false,
    },
  ])('rejects unsupported or ignored assertions %#', (schema) =>
    expect(() => validateAssertionSchema(schema)).toThrow('validation_failed'),
  );
  it('preserves nullable scalar bounds and rejects nonfinite values', () => {
    const schema = { type: ['string', 'null'], minLength: 2, maxLength: 4 };
    validateAssertionSchema(schema);
    assertValue(schema, null);
    assertValue(schema, 'okay');
    expect(() => assertValue(schema, 'x')).toThrow();
    expect(() => assertValue({ type: 'number' }, Infinity)).toThrow();
    expect(() => assertValue({ type: 'integer' }, 9007199254740992)).toThrow();
  });
  it('canonicalizes object keys recursively while retaining array order', () => {
    expect(canonicalJson({ z: [{ b: 2, a: 1 }], a: 'é' })).toBe('{"a":"é","z":[{"a":1,"b":2}]}');
    const m = fixture();
    expect(manifestDigest(m)).toBe(
      createHash('sha256').update(canonicalJson(m), 'utf8').digest('hex'),
    );
    expect(manifestDigest(m)).not.toBe(
      manifestDigest({
        ...m,
        exports: [
          ...m.exports,
          { ...m.exports[0]!, key: 'requests.other', functionName: 'requests_other' },
        ],
      }),
    );
  });
  it.each([
    '../escape.sql',
    'sql/../escape.sql',
    'C:/escape.sql',
    'sql/a\\b.sql',
    'sql/.sql/../../x.sql',
  ])('rejects unsafe resource paths %s', (path) => {
    const m = fixture();
    m.migrations = [{ id: '000001', path, sha256: 'a'.repeat(64) }];
    expect(() => parseModuleManifest(m)).toThrow();
  });
  it('rejects unknown format properties, unresolved coverage and duplicate registrations', () => {
    expect(() => parseModuleManifest({ ...fixture(), untrusted: true })).toThrow();
    const m = fixture();
    m.exports[0]!.requiredPolicies = ['missing.policy'];
    expect(() => parseModuleManifest(m)).toThrow();
    m.exports[0]!.requiredPolicies = [];
    m.exports.push({ ...m.exports[0]! });
    expect(() => parseModuleManifest(m)).toThrow();
  });
  it('rejects worker-only resource aliases and public nonobject outputs', () => {
    const m = fixture();
    m.exports[0]!.callerKinds = ['fenced_worker'];
    m.resources = [
      {
        key: 'requests',
        objectType: 'request',
        objectTypeVersion: 1,
        list: 'requests.get',
        get: 'requests.get',
        actions: {},
        fields: {},
        filters: [],
        sorts: [],
        maxPageSize: 10,
      },
    ];
    expect(() => parseModuleManifest(m)).toThrow();
    m.resources = [];
    m.exports[0]!.outputSchema = { type: 'array', items: closed, maxItems: 3 };
    expect(() => parseModuleManifest(m)).toThrow();
  });
  it('requires exact installation refs without granting undeclared exports', () => {
    const m = fixture();
    const digest = manifestDigest(m);
    const refs = [
      {
        module_key: m.moduleKey,
        version: m.version,
        artifact_sha256: digest,
        exports: [
          {
            kind: 'query',
            key: 'requests.get',
            export_version: '1.0.0',
            contract_id: 'requests.get.v1',
          },
        ],
      },
    ];
    expect(dependencyExports(refs, m, digest)).toEqual([
      { kind: 'query', key: 'requests.get', exportVersion: '1.0.0', contractId: 'requests.get.v1' },
    ]);
    expect(() =>
      dependencyExports([{ ...refs[0], artifact_sha256: '0'.repeat(64) }], m, digest),
    ).toThrow();
    expect(() =>
      dependencyExports(
        [{ ...refs[0], exports: [{ ...refs[0]!.exports[0], contract_id: 'wrong.contract' }] }],
        m,
        digest,
      ),
    ).toThrow();
  });
  it.each([
    'BEGIN;SELECT 1;COMMIT;',
    'CREATE INDEX CONCURRENTLY i ON t(id);',
    'ALTER TABLE t DROP COLUMN x;',
    'DROP TABLE t;',
    'CREATE TABLE core.injection(id int);',
    'GRANT ALL ON SCHEMA core TO PUBLIC;',
    'CREATE EXTENSION vector;',
    'ALTER EXTENSION vector UPDATE;',
    'DROP EXTENSION vector;',
  ])('rejects nontransactional or privileged SQL %#', (sql) =>
    expect(() => assertTransactionalModuleSql(sql)).toThrow(),
  );
  it.each(['CREATE EXTENSION vector;', 'ALTER EXTENSION vector UPDATE;', 'DROP EXTENSION vector;'])(
    'rejects extension DDL even during approved maintenance %#',
    (sql) => expect(() => assertTransactionalModuleSql(sql, true)).toThrow(),
  );
  it('allows only the fixed tenant-local statement trigger for truncation protection', () => {
    const guard =
      'CREATE TRIGGER events_no_truncate BEFORE TRUNCATE ON {{tenantSchema}}.events FOR EACH STATEMENT EXECUTE FUNCTION core.reject_immutable_mutation();';
    expect(() => assertTransactionalModuleSql(guard)).not.toThrow();
    for (const sql of [
      guard + 'TRUNCATE TABLE {{tenantSchema}}.events;',
      guard + 'DROP TABLE {{tenantSchema}}.events;',
      guard.replace('{{tenantSchema}}', 'core'),
      guard.replace('{{tenantSchema}}', 'public'),
      guard.replace('{{tenantSchema}}', 'tenant_t_other'),
      guard.replace('core.reject_immutable_mutation', '{{tenantSchema}}.custom'),
      guard.replace('()', "('argument')"),
      guard.replace('BEFORE', 'AFTER'),
      guard.replace('events_no_truncate', 'x'.repeat(64)),
      guard.replace('.events ', '.' + 'x'.repeat(64) + ' '),
      guard.replace('STATEMENT', 'ROW'),
      guard.replace('TRUNCATE', 'UPDATE OR TRUNCATE'),
      guard.replace('CREATE TRIGGER', 'CREATE OR REPLACE TRIGGER'),
      guard.replace(';', ' WHEN (true);'),
    ])
      expect(() => assertTransactionalModuleSql(sql)).toThrow();
  });
  it('allows transaction-local function bodies with safely quoted placeholders', () =>
    expect(() =>
      assertTransactionalModuleSql(
        'CREATE FUNCTION {{tenantSchema}}.safe(ctx jsonb,input jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN RETURN input; END $$;',
      ),
    ).not.toThrow());
  it('checks exact raw file bytes, bounded reads and artifact approvals', async () => {
    const root = await mkdtemp(join(tmpdir(), 'module-contract-'));
    try {
      await mkdir(join(root, 'sql'));
      const sql = 'SELECT 1;\n';
      const m = fixture();
      m.migrations = [
        {
          id: '000001',
          path: 'sql/first.sql',
          sha256: createHash('sha256').update(sql).digest('hex'),
        },
      ];
      await writeFile(join(root, 'sql/first.sql'), sql);
      await writeFile(join(root, 'manifest.json'), JSON.stringify(m));
      await expect(loadModuleBundle(root, manifestDigest(m))).resolves.toMatchObject({
        artifactSha256: manifestDigest(m),
      });
      await expect(loadModuleBundle(root, '0'.repeat(64))).rejects.toThrow();
      await writeFile(join(root, 'sql/first.sql'), sql + ' ');
      await expect(loadModuleBundle(root, manifestDigest(m))).rejects.toThrow();
      await writeFile(join(root, 'sql/first.sql'), Buffer.alloc(1048577));
      await expect(loadModuleBundle(root, manifestDigest(m))).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
