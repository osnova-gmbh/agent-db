import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  generateModuleContractBundle,
  loadModuleBundle,
  manifestDigest,
  parseModuleManifest,
  parseSemanticContract,
  type ModuleManifest,
  type SemanticContract,
} from '../../packages/module-kit/src/index.js';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
function fixture(): { manifest: ModuleManifest; contract: SemanticContract; bytes: string } {
  const schema = (properties: Record<string, unknown>, required: string[] = []) => ({
    type: 'object' as const,
    properties,
    required,
    additionalProperties: false as const,
  });
  const contract: SemanticContract = {
    formatVersion: 1,
    source: { modelKey: 'example.model', modelVersion: '1.0.0', sha256: '1'.repeat(64) },
    constraints: [
      { id: 'state.enum', kind: 'enum', sourcePointer: '/properties/state/enum' },
      { id: 'date.calendar', kind: 'date', sourcePointer: '/properties/date/calendar' },
      { id: 'amount.sum', kind: 'arithmetic', sourcePointer: '/rules/amountSum' },
    ],
    structural: [
      {
        constraintId: 'state.enum',
        exportKey: 'records.validate',
        schema: 'input',
        assertionPointer: '/properties/state/enum',
        expected: ['draft', 'final'],
      },
    ],
    omissions: [
      {
        constraintId: 'date.calendar',
        reason: 'validation_query',
        enforcementExportKey: 'records.validate',
        ruleId: 'date.calendar.v1',
      },
      {
        constraintId: 'amount.sum',
        reason: 'runtime_rule',
        enforcementExportKey: 'records.create',
        ruleId: 'amount.sum.v1',
      },
    ],
    validationQuery: { exportKey: 'records.validate' },
  };
  const bytes = JSON.stringify(contract);
  const manifest = parseModuleManifest({
    formatVersion: 1,
    moduleKey: 'example.records',
    version: '1.0.0',
    platform: { minSchema: 168, maxSchema: 999999 },
    upgradeFrom: [],
    retention: 'preserve',
    migrations: [],
    files: [{ path: 'contracts/semantic.json', sha256: sha256(bytes) }],
    semanticContract: {
      formatVersion: 1,
      path: 'contracts/semantic.json',
      sha256: sha256(bytes),
    },
    exports: [
      {
        key: 'records.validate',
        kind: 'query',
        version: '1.0.0',
        contractId: 'records.validate.v1',
        functionName: 'records_validate',
        callerKinds: ['tenant_client'],
        capability: 'records.read',
        policyScope: 'tenant_module',
        requiredPolicies: [],
        inputSchema: schema({ state: { type: 'string', maxLength: 16, enum: ['draft', 'final'] } }),
        outputSchema: schema({ valid: { type: 'boolean' } }, ['valid']),
      },
      {
        key: 'records.create',
        kind: 'command',
        version: '1.0.0',
        contractId: 'records.create.v1',
        functionName: 'records_create',
        callerKinds: ['tenant_client'],
        capability: 'records.write',
        policyScope: 'tenant_module',
        requiredPolicies: [],
        inputSchema: schema({}),
        outputSchema: schema({}),
      },
    ],
    resources: [],
    policies: [],
    evidence: [],
  });
  return { manifest, contract, bytes };
}

describe('hash-bound semantic package contracts', () => {
  it('retains old format-1 manifest identity and omits absent semantics from legacy catalogs', () => {
    const { manifest } = fixture();
    delete manifest.semanticContract;
    manifest.files = [];
    const oldHash = manifestDigest(manifest);
    expect(manifestDigest(parseModuleManifest(JSON.parse(JSON.stringify(manifest))))).toBe(oldHash);
    expect(generateModuleContractBundle(manifest, oldHash).catalog).not.toHaveProperty(
      'semanticContract',
    );
  });

  it('preserves the approved historical invoice package digest', async () => {
    const old = parseModuleManifest(
      JSON.parse(
        await readFile(
          join(process.cwd(), 'tests/workspace/fixtures/invoice-package/bundle/manifest.json'),
          'utf8',
        ),
      ),
    );
    expect(old.semanticContract).toBeUndefined();
    expect(manifestDigest(old)).toBe(
      '3d1e2e428dd9048110d47a11d13df81bd433d9ae588656831aae2c12cbb6c648',
    );
  });

  it('binds raw semantic bytes through the manifest and publishes the complete inventory', async () => {
    const { manifest, contract, bytes } = fixture();
    const root = await mkdtemp(join(tmpdir(), 'agentdb-semantic-'));
    try {
      await mkdir(join(root, 'contracts'));
      await writeFile(join(root, 'contracts/semantic.json'), bytes);
      await writeFile(join(root, 'manifest.json'), JSON.stringify(manifest));
      const bundle = await loadModuleBundle(root, manifestDigest(manifest));
      expect(bundle.semanticContract).toEqual(contract);
      expect(
        generateModuleContractBundle(manifest, bundle.artifactSha256, bundle.semanticContract)
          .catalog,
      ).toHaveProperty('semanticContract', contract);
      await writeFile(join(root, 'contracts/semantic.json'), bytes + ' ');
      await expect(loadModuleBundle(root, manifestDigest(manifest))).rejects.toThrow();
      const unknownBytes = JSON.stringify({ ...contract, unexpected: true });
      const unknownHash = sha256(unknownBytes);
      const unknownManifest = parseModuleManifest({
        ...manifest,
        files: [{ path: 'contracts/semantic.json', sha256: unknownHash }],
        semanticContract: {
          formatVersion: 1,
          path: 'contracts/semantic.json',
          sha256: unknownHash,
        },
      });
      await writeFile(join(root, 'contracts/semantic.json'), unknownBytes);
      await writeFile(join(root, 'manifest.json'), JSON.stringify(unknownManifest));
      await expect(loadModuleBundle(root, manifestDigest(unknownManifest))).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects undeclared, mismatched and unknown manifest metadata', () => {
    const { manifest } = fixture();
    expect(() =>
      parseModuleManifest({
        ...manifest,
        semanticContract: { ...manifest.semanticContract, sha256: '0'.repeat(64) },
      }),
    ).toThrow();
    expect(() =>
      parseModuleManifest({
        ...manifest,
        semanticContract: { ...manifest.semanticContract, extra: true },
      }),
    ).toThrow();
    expect(() =>
      parseModuleManifest({
        ...manifest,
        semanticContract: { ...manifest.semanticContract, formatVersion: 2 },
      }),
    ).toThrow();
    expect(() => generateModuleContractBundle(manifest, manifestDigest(manifest))).toThrow();
  });

  it('requires a closed, disjoint, complete and truthful lowering declaration', () => {
    const { manifest, contract } = fixture();
    const bad = (change: (copy: SemanticContract) => void) => {
      const copy = structuredClone(contract);
      change(copy);
      expect(() => parseSemanticContract(copy, manifest)).toThrow('validation_failed');
    };
    expect(parseSemanticContract(contract, manifest)).toEqual(contract);
    const structuralOnly = structuredClone(contract);
    structuralOnly.constraints = [structuralOnly.constraints[0]!];
    structuralOnly.omissions = [];
    delete structuralOnly.validationQuery;
    expect(parseSemanticContract(structuralOnly, manifest)).toEqual(structuralOnly);
    bad((copy) => {
      copy.omissions.pop();
    });
    bad((copy) => {
      copy.constraints[1]!.sourcePointer = copy.constraints[0]!.sourcePointer;
    });
    bad((copy) => {
      copy.constraints[0]!.kind = 'nullability';
      copy.structural[0]!.assertionPointer = '/properties/state/type';
      copy.structural[0]!.expected = 'string';
    });
    bad((copy) => {
      copy.constraints[1]!.kind = 'unrecognized' as 'date';
    });
    bad((copy) => {
      copy.structural[0]!.expected = ['draft'];
    });
    bad((copy) => {
      copy.structural[0]!.assertionPointer = '/properties/state/pattern';
    });
    bad((copy) => {
      copy.omissions[0]!.reason = 'runtime_rule';
      copy.omissions[0]!.constraintId = 'state.enum';
    });
    bad((copy) => {
      copy.omissions[0]!.enforcementExportKey = 'records.create';
    });
    bad((copy) => {
      (copy as unknown as Record<string, unknown>)['unknown'] = true;
    });
    bad((copy) => {
      copy.validationQuery = { exportKey: 'records.create' };
    });
    bad((copy) => {
      copy.constraints.push({ ...copy.constraints[0]! });
    });
  });
});
