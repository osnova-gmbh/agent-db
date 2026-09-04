import { describe, expect, it } from 'vitest';
import {
  COMPILED_CONTEXT_EXACT_CONTRACT_VERSION,
  parseCompiledContextExactRecordInput,
} from '../../packages/contracts/src/index.ts';
import { CONFIG_DIGEST, REDACTION_DIGEST } from './compiled-context-exact.helpers.ts';

const MANIFEST = '11111111-1111-4111-8111-111111111111';
const SNAPSHOT = '22222222-2222-4222-8222-222222222222';
const ARTIFACT = '33333333-3333-4333-8333-333333333333';
const ITEM = '44444444-4444-4444-8444-444444444444';
const RENDERED_SHA = 'a'.repeat(64);

function baseInput(overrides: Record<string, unknown> = {}) {
  return {
    contractVersion: COMPILED_CONTEXT_EXACT_CONTRACT_VERSION,
    manifestId: MANIFEST,
    snapshotId: SNAPSHOT,
    renderedArtifactId: ARTIFACT,
    renderedSha256: RENDERED_SHA,
    templateVersion: 1,
    compilerVersion: 1,
    configurationDigest: CONFIG_DIGEST,
    redactionPolicyVersion: 1,
    redactionResult: { redactedFieldCount: 0, digest: REDACTION_DIGEST },
    policyBindingVersions: [{ policyKey: 'default', policyVersion: 1 }],
    tokenCount: 0,
    itemVersions: [
      {
        itemId: ITEM,
        itemVersion: 1,
        authorityClass: 'evidence',
        sha256: 'b'.repeat(64),
      },
    ],
    ...overrides,
  };
}

describe('compiled context exact contract (WS5-T02)', () => {
  it('parses a valid record input', () => {
    const parsed = parseCompiledContextExactRecordInput(baseInput());
    expect(parsed.manifestId).toBe(MANIFEST);
    expect(parsed.redactionResult.digest).toBe(REDACTION_DIGEST);
    expect(parsed.policyBindingVersions).toHaveLength(1);
  });

  it('rejects contract version drift and unknown keys', () => {
    expect(() =>
      parseCompiledContextExactRecordInput(baseInput({ contractVersion: 'agentdb.other.v1' })),
    ).toThrow(/validation_failed/);
    expect(() => parseCompiledContextExactRecordInput({ ...baseInput(), extra: true })).toThrow(
      /validation_failed/,
    );
  });

  it('requires redaction digest and bounded policy bindings', () => {
    expect(() =>
      parseCompiledContextExactRecordInput(
        baseInput({ redactionResult: { redactedFieldCount: 0 } }),
      ),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseCompiledContextExactRecordInput(
        baseInput({
          policyBindingVersions: Array.from({ length: 65 }, (_, i) => ({
            policyKey: `p-${i}`,
            policyVersion: 1,
          })),
        }),
      ),
    ).toThrow(/validation_failed/);
  });

  it('rejects invalid item version authority and sha256', () => {
    expect(() =>
      parseCompiledContextExactRecordInput(
        baseInput({
          itemVersions: [{ itemId: ITEM, itemVersion: 1, authorityClass: 'bad', sha256: 'zz' }],
        }),
      ),
    ).toThrow(/validation_failed/);
  });

  it('rejects half-present policy binding pairs', () => {
    expect(() =>
      parseCompiledContextExactRecordInput(
        baseInput({
          policyBindingVersions: [{ policyKey: 'default', policyVersion: 1, bindingKey: 'slot-a' }],
        }),
      ),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseCompiledContextExactRecordInput(
        baseInput({
          policyBindingVersions: [{ policyKey: 'default', policyVersion: 1, bindingVersion: 2 }],
        }),
      ),
    ).toThrow(/validation_failed/);
  });

  it('accepts fully bound policy bindings and bounds redactedTokenCount', () => {
    const parsed = parseCompiledContextExactRecordInput(
      baseInput({
        redactionResult: { redactedFieldCount: 0, redactedTokenCount: 1, digest: REDACTION_DIGEST },
        policyBindingVersions: [
          { policyKey: 'default', policyVersion: 1, bindingKey: 'slot-a', bindingVersion: 2 },
        ],
      }),
    );
    expect(parsed.policyBindingVersions[0]).toMatchObject({
      bindingKey: 'slot-a',
      bindingVersion: 2,
    });
    expect(() =>
      parseCompiledContextExactRecordInput(
        baseInput({
          redactionResult: {
            redactedFieldCount: 0,
            redactedTokenCount: 1_048_577,
            digest: REDACTION_DIGEST,
          },
        }),
      ),
    ).toThrow(/validation_failed/);
  });
});
