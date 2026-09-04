import { describe, expect, it } from 'vitest';
import {
  CONTRACT_SCHEMA_REGISTRY,
  SIGNALS_GRANT_AUTHORITY,
  SIGNALS_REPLACE_EVENTS,
  SIGNAL_INSTANCE_LIMITS,
  getContractSchema,
  parseNormalizedSignalInstanceInput,
  signalProjectionReplacesEvents,
  signalRoutingGrantsAuthority,
} from '../../packages/contracts/src/index.ts';
import type { JsonSchema } from '../../packages/contracts/src/schema/types.ts';
import {
  ARTIFACT,
  EVENT_A,
  RESOLUTION_EVENT,
  SHA_A,
  SIGNAL_A,
  SUPERSEDED_BY,
  VALID_TS,
  VALID_TS_FUTURE,
  baseSignalInstance,
} from './signal-type.helpers.ts';

function expectStrictContractSchema(schema: JsonSchema): void {
  expect(schema.type).toBe('object');
  expect(schema.additionalProperties).toBe(false);
}

function nestedDetails(depth: number): Record<string, unknown> {
  if (depth <= 1) return { leaf: 'ok' };
  return { nested: nestedDetails(depth - 1) };
}

function utf8ByteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

function detailsNearUtf8Budget(
  propertyCount: number,
  bytesPerString: number,
): Record<string, string> {
  const chunk = '\u0080'.repeat(bytesPerString);
  return Object.fromEntries(
    Array.from({ length: propertyCount }, (_, index) => [`k${index}`, chunk]),
  );
}

describe('normalized signal instance contracts (WS4-T01)', () => {
  it('registers instance schema with strict base and non-strict status allOf coupling', () => {
    const schema = getContractSchema('NormalizedSignalInstanceInput')!;
    expect(getContractSchema('NormalizedSignalInstanceInput')).toBe(
      CONTRACT_SCHEMA_REGISTRY.NormalizedSignalInstanceInput,
    );
    expectStrictContractSchema(schema);
    expect(schema.oneOf).toBeUndefined();
    expect(schema.allOf?.length).toBeGreaterThanOrEqual(4);
    const statusOneOf = schema.allOf?.find((fragment) => fragment.oneOf !== undefined);
    expect(statusOneOf?.oneOf?.length).toBe(3);
    for (const fragment of schema.allOf ?? []) {
      expect(fragment.additionalProperties).toBeUndefined();
    }
    expectStrictContractSchema(getContractSchema('SignalSourceEvidenceRef')!);
  });

  it('requires sourceEvidence and at least one related object', () => {
    const instance = parseNormalizedSignalInstanceInput(baseSignalInstance());
    expect(instance.sourceEvidence.eventId).toBe(EVENT_A);
    expect(instance.relatedObjects).toHaveLength(1);
    expect(() =>
      parseNormalizedSignalInstanceInput({ ...baseSignalInstance(), relatedObjects: [] }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseNormalizedSignalInstanceInput(
        Object.fromEntries(
          Object.entries(baseSignalInstance()).filter(([key]) => key !== 'sourceEvidence'),
        ),
      ),
    ).toThrow(/validation_failed/);
  });

  it('parses sourceEvidence payloadArtifact and rejects padded sourceIdentity or roleName', () => {
    const withArtifact = parseNormalizedSignalInstanceInput({
      ...baseSignalInstance(),
      sourceEvidence: {
        eventId: EVENT_A,
        payloadArtifact: { artifactId: ARTIFACT, sha256: SHA_A, byteLength: 128 },
      },
    });
    expect(withArtifact.sourceEvidence.payloadArtifact?.artifactId).toBe(ARTIFACT);
    expect(() =>
      parseNormalizedSignalInstanceInput({ ...baseSignalInstance(), sourceIdentity: ' padded' }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        sourceIdentity: 'line\nbreak',
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        relatedObjects: [{ objectId: SIGNAL_A, roleName: ' subject' }],
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseNormalizedSignalInstanceInput({ ...baseSignalInstance(), severity: ' high' }),
    ).toThrow(/validation_failed/);
  });

  it('accepts equal or future source timestamps without ordering against recordedAt', () => {
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        occurredAt: VALID_TS_FUTURE,
        recordedAt: VALID_TS,
      }),
    ).not.toThrow();
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        occurredAt: '2026-02-30T00:00:00.000Z',
      }),
    ).toThrow(/validation_failed/);
  });

  it('enforces normalizedCode stable lowercase pattern', () => {
    expect(() =>
      parseNormalizedSignalInstanceInput({ ...baseSignalInstance(), normalizedCode: 'Bad_Code' }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseNormalizedSignalInstanceInput({ ...baseSignalInstance(), normalizedCode: 'bad code' }),
    ).toThrow(/validation_failed/);
  });

  it('allows duplicate UUIDs across distinct scope entity spaces', () => {
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        scopeRefs: { caseId: SIGNAL_A, taskId: SIGNAL_A },
      }),
    ).not.toThrow();
  });

  it('enforces status coupling and supersession guards', () => {
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        status: 'active',
        resolutionEventId: RESOLUTION_EVENT,
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        status: 'resolved',
        resolutionEventId: RESOLUTION_EVENT,
        supersededBySignalId: null,
      }),
    ).not.toThrow();
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        status: 'superseded',
        supersededBySignalId: SUPERSEDED_BY,
        resolutionEventId: null,
      }),
    ).not.toThrow();
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        supersededSignalId: SIGNAL_A,
      }),
    ).toThrow(/validation_failed/);
  });

  it('enforces bounded details depth, property, string, array, and UTF-8 limits', () => {
    const atLimit = Object.fromEntries(
      Array.from({ length: SIGNAL_INSTANCE_LIMITS.maxDetailsProperties }, (_, index) => [
        `k${index}`,
        'x',
      ]),
    );
    expect(() =>
      parseNormalizedSignalInstanceInput({ ...baseSignalInstance(), details: atLimit }),
    ).not.toThrow();
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        details: { ...atLimit, overflow: 'x' },
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        details: nestedDetails(4),
      }),
    ).not.toThrow();
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        details: nestedDetails(5),
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        details: {
          items: Array.from({ length: SIGNAL_INSTANCE_LIMITS.maxDetailsArrayItems }, () => 'x'),
        },
      }),
    ).not.toThrow();
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        details: {
          items: Array.from({ length: SIGNAL_INSTANCE_LIMITS.maxDetailsArrayItems + 1 }, () => 'x'),
        },
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseNormalizedSignalInstanceInput({
        ...baseSignalInstance(),
        details: {
          note: 'x'.repeat(SIGNAL_INSTANCE_LIMITS.maxDetailsStringLength + 1),
        },
      }),
    ).toThrow(/validation_failed/);

    let belowCap = detailsNearUtf8Budget(32, 1024);
    while (utf8ByteLength(belowCap) > SIGNAL_INSTANCE_LIMITS.maxInlineDetailsUtf8Bytes) {
      belowCap = detailsNearUtf8Budget(Object.keys(belowCap).length - 1, 1024);
    }
    expect(utf8ByteLength(belowCap)).toBeLessThanOrEqual(
      SIGNAL_INSTANCE_LIMITS.maxInlineDetailsUtf8Bytes,
    );
    expect(() =>
      parseNormalizedSignalInstanceInput({ ...baseSignalInstance(), details: belowCap }),
    ).not.toThrow();

    const overCap = detailsNearUtf8Budget(SIGNAL_INSTANCE_LIMITS.maxDetailsProperties, 1024);
    expect(utf8ByteLength(overCap)).toBeGreaterThan(
      SIGNAL_INSTANCE_LIMITS.maxInlineDetailsUtf8Bytes,
    );
    expect(() =>
      parseNormalizedSignalInstanceInput({ ...baseSignalInstance(), details: overCap }),
    ).toThrow(/validation_failed/);
  });

  it('states routing invariants: signals do not grant authority or replace events', () => {
    expect(SIGNALS_GRANT_AUTHORITY).toBe(false);
    expect(SIGNALS_REPLACE_EVENTS).toBe(false);
    expect(signalRoutingGrantsAuthority()).toBe(false);
    expect(signalProjectionReplacesEvents()).toBe(false);
  });
});
