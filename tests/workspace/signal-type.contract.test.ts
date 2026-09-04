import { describe, expect, it } from 'vitest';
import {
  CONTRACT_SCHEMA_REGISTRY,
  EXACT_UNPADDED_STRING_PATTERN,
  SIGNAL_TYPE_KEY,
  SIGNAL_TYPE_KEY_PATTERN,
  SIGNAL_TYPE_LIMITS,
  VERSION_INT_MAX,
  assertSignalTypeCompatibility,
  getContractSchema,
  parseSignalTypeKey,
  parseSignalTypeVersionInput,
} from '../../packages/contracts/src/index.ts';
import type { JsonSchema } from '../../packages/contracts/src/schema/types.ts';
import { baseSignalTypeVersion } from './signal-type.helpers.ts';

describe('signal type contracts (WS4-T01)', () => {
  it('registers signal type schemas', () => {
    expect(getContractSchema('SignalTypeVersionInput')).toBe(
      CONTRACT_SCHEMA_REGISTRY.SignalTypeVersionInput,
    );
    expect(getContractSchema('SignalSchemaRef')).toBeDefined();
  });

  it('uses signal-specific key primitive matching 000070 DDL', () => {
    const schema = getContractSchema('SignalTypeVersionInput')?.properties?.signalTypeKey;
    expect(schema?.pattern).toBe(SIGNAL_TYPE_KEY_PATTERN);
    expect(schema?.minLength).toBe(2);
    expect(schema?.maxLength).toBe(SIGNAL_TYPE_LIMITS.maxTypeKeyLength);
    expect(SIGNAL_TYPE_KEY.test('ab')).toBe(true);
    expect(SIGNAL_TYPE_KEY.test('constraint.violation')).toBe(true);
    expect(() => parseSignalTypeKey('constraint.violation')).not.toThrow();
    expect(() => parseSignalTypeKey(' constraint.violation')).toThrow(/validation_failed/);
    expect(() => parseSignalTypeKey('constraint.violation ')).toThrow(/validation_failed/);
    expect(() => parseSignalTypeKey('a')).toThrow(/validation_failed/);
    expect(() => parseSignalTypeKey('Bad-Key')).toThrow(/validation_failed/);
  });

  it('requires unpadded displayName matching signal_types.display_name bounds', () => {
    const displayName = getContractSchema('SignalTypeVersionInput')?.properties?.displayName;
    expect(displayName?.pattern).toBe(EXACT_UNPADDED_STRING_PATTERN);
    expect(displayName?.maxLength).toBe(SIGNAL_TYPE_LIMITS.maxDisplayNameLength);
    const contract = parseSignalTypeVersionInput(baseSignalTypeVersion());
    expect(contract.displayName).toBe('Constraint violation');
    expect(() =>
      parseSignalTypeVersionInput(baseSignalTypeVersion({ displayName: ' padded' })),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseSignalTypeVersionInput(baseSignalTypeVersion({ displayName: 'padded ' })),
    ).toThrow(/validation_failed/);
  });

  it('expresses compatibility mode coupling with strict base and conditional allOf', () => {
    const schema = getContractSchema('SignalTypeCompatibility')!;
    expect(schema.type).toBe('object');
    expect(schema.additionalProperties).toBe(false);
    expect(schema.allOf?.length).toBe(2);
    for (const fragment of schema.allOf ?? []) {
      expect(fragment.additionalProperties).toBeUndefined();
    }
  });

  it('parses schema ref commitments and normalizerVersion', () => {
    const contract = parseSignalTypeVersionInput(baseSignalTypeVersion());
    expect(contract.inputSchema.schemaKey).toBe('constraint.input');
    expect(contract.inputSchema.schemaSha256).toBe('a'.repeat(64));
    expect(contract.normalizerVersion).toBe(1);
  });

  it('enforces compatibility semantics in runtime and parse', () => {
    expect(() =>
      parseSignalTypeVersionInput(
        baseSignalTypeVersion({ typeVersion: 2, compatibility: { mode: 'initial' } }),
      ),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseSignalTypeVersionInput(
        baseSignalTypeVersion({ compatibility: { mode: 'initial', replacesTypeVersion: 1 } }),
      ),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseSignalTypeVersionInput(
        baseSignalTypeVersion({
          typeVersion: 2,
          compatibility: { mode: 'additive' },
        }),
      ),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseSignalTypeVersionInput(
        baseSignalTypeVersion({
          typeVersion: 2,
          compatibility: { mode: 'additive', replacesTypeVersion: 2 },
        }),
      ),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseSignalTypeVersionInput(
        baseSignalTypeVersion({
          typeVersion: 2,
          compatibility: { mode: 'breaking', replacesTypeVersion: 1 },
        }),
      ),
    ).not.toThrow();
    expect(() => assertSignalTypeCompatibility(1, { mode: 'initial' })).not.toThrow();
    expect(() =>
      assertSignalTypeCompatibility(2, { mode: 'additive', replacesTypeVersion: 1 }),
    ).not.toThrow();
  });

  it('rejects invalid version bounds and unknown fields', () => {
    expect(() =>
      parseSignalTypeVersionInput(baseSignalTypeVersion({ typeVersion: VERSION_INT_MAX + 1 })),
    ).toThrow(/validation_failed/);
    expect(() => parseSignalTypeVersionInput({ ...baseSignalTypeVersion(), extra: true })).toThrow(
      /validation_failed/,
    );
  });
});

function countContainerLevels(schema: JsonSchema): number {
  const branches = schema.anyOf ?? [];
  const objectBranch = branches.find((branch) => branch.type === 'object');
  if (!objectBranch || typeof objectBranch.additionalProperties !== 'object') return 0;
  return 1 + countContainerLevels(objectBranch.additionalProperties);
}

describe('signal bounded details schema (WS4-T01)', () => {
  it('uses finite builder depth matching runtime maxDetailsDepth', () => {
    const schema = getContractSchema('SignalBoundedDetailsValue')!;
    expect(countContainerLevels(schema)).toBe(3);
  });
});
