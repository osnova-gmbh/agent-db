import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  assertPlatformContractCompatible,
  assertPlatformContractHistory,
  coreObjectReferences,
  generateModuleContractBundle,
  manifestDigest,
  MODULE_CONTRACT_SCHEMAS,
  MODULE_CONTRACT_SCHEMAS_V2,
  MODULE_PLATFORM_CONTRACT_SNAPSHOTS,
  moduleContractSchemas,
  parseModuleManifest,
  platformContractDigest,
  platformContractObjectNames,
  type ModuleManifest,
} from '../../packages/module-kit/src/index.ts';

const latest = MODULE_PLATFORM_CONTRACT_SNAPSHOTS.find((s) => s.major === 1 && s.minor === 0)!;
const published = { major: 1, minor: 0, sha256: platformContractDigest(latest) };

function formatTwo(platform: unknown = { contract: { major: 1, minor: 0 } }): unknown {
  return {
    formatVersion: 2,
    moduleKey: 'example.requests',
    version: '1.0.0',
    platform,
    upgradeFrom: [],
    retention: 'preserve',
    migrations: [],
    files: [],
    exports: [],
    resources: [],
    policies: [],
    evidence: [],
  };
}

describe('module manifest format 2', () => {
  it('accepts a platform contract version and keeps format 1 bounds unchanged', () => {
    const manifest = parseModuleManifest(formatTwo());
    expect(manifest.platform).toEqual({ contract: { major: 1, minor: 0 } });
    expect(manifestDigest(manifest)).toMatch(/^[0-9a-f]{64}$/);
    const v1 = { ...(formatTwo() as Record<string, unknown>), formatVersion: 1 };
    expect(() => parseModuleManifest(v1)).toThrow();
    expect(() =>
      parseModuleManifest({ ...v1, platform: { minSchema: 168, maxSchema: 999999 } }),
    ).not.toThrow();
    expect(() =>
      parseModuleManifest({ ...v1, platform: { minSchema: 200, maxSchema: 199 } }),
    ).toThrow();
  });

  it('rejects a format-2 manifest with schema bounds, extra fields or bad versions', () => {
    for (const platform of [
      { minSchema: 168, maxSchema: 999999 },
      { contract: { major: 1, minor: 0 }, minSchema: 168 },
      { contract: { major: 0, minor: 0 } },
      { contract: { major: 1, minor: -1 } },
      { contract: { major: 1.5, minor: 0 } },
      { contract: { major: 1 } },
      { contract: { major: 1, minor: 0, patch: 0 } },
    ])
      expect(() => parseModuleManifest(formatTwo(platform))).toThrow();
    expect(() =>
      parseModuleManifest({ ...(formatTwo() as Record<string, unknown>), formatVersion: 3 }),
    ).toThrow();
  });

  it('publishes separate interchange schemas for each format', () => {
    expect(moduleContractSchemas(1)).toBe(MODULE_CONTRACT_SCHEMAS);
    expect(moduleContractSchemas(2)).toBe(MODULE_CONTRACT_SCHEMAS_V2);
    type ManifestSchema = {
      $id: string;
      $defs: {
        manifest: {
          properties: {
            formatVersion: unknown;
            platform: { properties: Record<string, unknown> };
          };
        };
      };
    };
    const v1 = MODULE_CONTRACT_SCHEMAS['manifest'] as unknown as ManifestSchema;
    const v2 = MODULE_CONTRACT_SCHEMAS_V2['manifest'] as unknown as ManifestSchema;
    expect(v1.$id).toBe('urn:agentdb:database-module:v1:manifest');
    expect(v2.$id).toBe('urn:agentdb:database-module:v2:manifest');
    expect(v2.$defs.manifest.properties.formatVersion).toEqual({ const: 2 });
    expect(Object.keys(v2.$defs.manifest.properties.platform.properties)).toEqual(['contract']);
    expect(Object.keys(v1.$defs.manifest.properties.platform.properties)).toEqual([
      'minSchema',
      'maxSchema',
    ]);
    for (const [name, schema] of Object.entries(MODULE_CONTRACT_SCHEMAS_V2))
      expect(
        JSON.parse(
          readFileSync(
            new URL(`../../docs/contracts/database-module/v2/${name}.schema.json`, import.meta.url),
            'utf8',
          ),
        ),
      ).toEqual(schema);
  });

  it('generates package contracts for a format-2 manifest', () => {
    const manifest = parseModuleManifest(formatTwo()) as ModuleManifest;
    const bundle = generateModuleContractBundle(manifest, 'a'.repeat(64));
    expect(bundle).toMatchObject({ moduleKey: 'example.requests', version: '1.0.0' });
  });
});

describe('module platform contract compatibility', () => {
  it('extracts core object names from module SQL but not from comments', () => {
    expect(
      coreObjectReferences(
        [
          '-- core.commented_out',
          '/* core.block_comment */',
          'PERFORM core.require_module_context(ctx, $q$x$q$);',
          'SELECT * FROM core."Tenants" t JOIN core . objects o USING (tenant_id);',
          "EXECUTE format('SELECT core.fail_closed(%L)', x);",
          'SELECT {{tenantSchema}}.core_shadow, my.core.not_core, "core".skipped;',
        ].join('\n'),
      ),
    ).toEqual(['fail_closed', 'objects', 'require_module_context', 'tenants']);
  });

  it('accepts the same major with a published minor at least the declared one', () => {
    expect(() =>
      assertPlatformContractCompatible({ major: 1, minor: 0 }, published, [
        'SELECT core.fail_closed($1,$2); SELECT 1 FROM core.tenants',
      ]),
    ).not.toThrow();
  });

  it('refuses another major, a higher minor, a missing publication and unlisted objects', () => {
    const cases: [Parameters<typeof assertPlatformContractCompatible>, string][] = [
      [[{ major: 2, minor: 0 }, published, []], 'platform compatibility'],
      [[{ major: 1, minor: 1 }, published, []], 'platform compatibility'],
      [[{ major: 1, minor: 0 }, undefined, []], 'platform compatibility'],
      [
        [{ major: 1, minor: 0 }, { ...published, sha256: '0'.repeat(64) }, []],
        'platform contract unavailable',
      ],
      [
        [{ major: 1, minor: 0 }, published, ['SELECT * FROM core.message_outbound']],
        'platform contract object',
      ],
    ];
    for (const [args, detail] of cases)
      expect(() => assertPlatformContractCompatible(...args)).toThrow(
        expect.objectContaining({ detail }),
      );
  });

  // The v1 cogit.runtime-policy / cogit.universal-policy bundles were deleted (CONTEXT 3.3:
  // their behaviour is the four-plane engine in 20261218020000), so there is no policy module
  // SQL left to check against the legacy contract.
  it('lists every object the Invoice modules use and keeps a valid history', () => {
    expect(() => assertPlatformContractHistory(MODULE_PLATFORM_CONTRACT_SNAPSHOTS)).not.toThrow();
    expect(platformContractObjectNames(latest).size).toBe(46);
  });
});

it('separates the timestamp module ABI from the immutable legacy platform contract', () => {
  const modern = MODULE_PLATFORM_CONTRACT_SNAPSHOTS.find((s) => s.major === 2 && s.minor === 0)!;
  const publication = { major: 2, minor: 0, sha256: platformContractDigest(modern) };
  expect(() =>
    assertPlatformContractCompatible({ major: 2, minor: 0 }, publication, [
      'SELECT core.require_module_context(ctx, key, capability, callers); SELECT core.tenant_visible(tenant_id)',
    ]),
  ).not.toThrow();
  expect(() => assertPlatformContractCompatible({ major: 1, minor: 0 }, publication, [])).toThrow();
  expect(() =>
    assertPlatformContractCompatible({ major: 2, minor: 0 }, publication, [
      'SELECT * FROM core.objects',
    ]),
  ).toThrow();
});

it('adds immutable event protection without changing either published contract', () => {
  const old = MODULE_PLATFORM_CONTRACT_SNAPSHOTS.find((s) => s.major === 2 && s.minor === 0)!;
  expect(platformContractDigest(old)).toBe(
    'c38663060dde2ccc0616da009d2c9695f99161ae252984d8fd67acd314b673a4',
  );
  const current = MODULE_PLATFORM_CONTRACT_SNAPSHOTS.find((s) => s.major === 2 && s.minor === 1)!;
  expect(current.functions).toEqual([
    ...old.functions,
    { name: 'reject_immutable_mutation', arguments: '', result: 'trigger' },
  ]);
  expect(current.relations).toEqual(old.relations);
  expect(() =>
    assertPlatformContractCompatible(
      { major: 2, minor: 1 },
      { major: 2, minor: 1, sha256: platformContractDigest(current) },
      ['SELECT core.reject_immutable_mutation()'],
    ),
  ).not.toThrow();
  expect(() =>
    assertPlatformContractCompatible(
      { major: 2, minor: 1 },
      { major: 2, minor: 0, sha256: platformContractDigest(old) },
      [],
    ),
  ).toThrow();
});
