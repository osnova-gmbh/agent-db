import { describe, expect, it } from 'vitest';
import {
  CONTRACT_SCHEMA_REGISTRY,
  EVENT_ENVELOPE_LIMITS,
  EVENT_ENVELOPE_VERSION,
  EVENT_OBJECT_LINK_ROLE_PATTERN,
  EVENT_PAYLOAD_PROPERTY_NAMES,
  EVENT_TYPE_KEY_PATTERN,
  GOLDEN_EVENT_RECORD,
  eventEnvelopeToRecord,
  eventRecordHash,
  forbiddenPayloadKeyPattern,
  getContractSchema,
  normalizePayloadKey,
  parseEventEnvelopeInput,
} from '../../packages/contracts/src/index.ts';
import type { JsonSchema } from '../../packages/contracts/src/schema/types.ts';

const GOLDEN_RECORD_HASH = '9657cc769f31ab958f88ac7a61ce44764df58b63c0d31963bbccbf564b450e1a';

const TENANT = '44444444-4444-4444-8444-444444444444';
const EVENT = '33333333-3333-4333-8333-333333333333';
const ACTOR = '11111111-1111-4111-8111-111111111111';
const CORRELATION = '22222222-2222-4222-8222-222222222222';
const CASE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TASK = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const RUN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const EXECUTION = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const STREAM_TENANT = '55555555-5555-4555-8555-555555555555';
const STREAM_CASE = '66666666-6666-4666-8666-666666666666';
const STREAM_RUN = '77777777-7777-4777-8777-777777777777';
const ARTIFACT = '88888888-8888-4888-8888-888888888888';

function baseEnvelope(overrides: Record<string, unknown> = {}) {
  return {
    envelopeVersion: EVENT_ENVELOPE_VERSION,
    eventId: EVENT,
    tenantId: TENANT,
    typeKey: 'case.task.created',
    typeVersion: 1,
    actorPrincipalId: ACTOR,
    effectivePrincipalId: ACTOR,
    occurredAt: '2026-01-02T03:04:05.006Z',
    correlationId: CORRELATION,
    causationId: null,
    sourceIdentity: 'cmd:create_task',
    idempotencyKey: 'idem-task-1',
    classification: {
      classification: 'internal',
      classificationRegistryVersion: 1,
    },
    retention: {
      retentionRegistryVersion: 1,
      retentionProfileVersion: 1,
    },
    payload: { taskId: TASK, caseId: CASE },
    objectLinks: [
      { objectId: CASE, roleName: 'case' },
      { objectId: TASK, roleName: 'subject' },
    ],
    streamMemberships: [
      { streamId: STREAM_TENANT, streamKey: `tenant:${TENANT}` },
      { streamId: STREAM_CASE, streamKey: `case:${CASE}` },
      { streamId: STREAM_RUN, streamKey: `run:${RUN}` },
    ],
    ...overrides,
  };
}

function expectStrictContractSchema(schema: JsonSchema): void {
  expect(schema.type).toBe('object');
  expect(schema.additionalProperties).toBe(false);
}

describe('event envelope contract (WS1-T01)', () => {
  it('registers event schemas in the canonical CONTRACT_SCHEMA_REGISTRY', () => {
    expect(getContractSchema('EventEnvelopeInput')).toBe(
      CONTRACT_SCHEMA_REGISTRY.EventEnvelopeInput,
    );
    expect(getContractSchema('EventObjectLink')).toBeDefined();
    expect(CONTRACT_SCHEMA_REGISTRY.EventStreamMembership).toBeDefined();
  });

  it('requires multi-object links and multi-stream memberships with bounds', () => {
    const envelopeSchema = CONTRACT_SCHEMA_REGISTRY.EventEnvelopeInput;
    expectStrictContractSchema(envelopeSchema);
    expect(envelopeSchema.properties?.objectLinks?.minItems).toBe(
      EVENT_ENVELOPE_LIMITS.minObjectLinks,
    );
    expect(envelopeSchema.properties?.objectLinks?.maxItems).toBe(
      EVENT_ENVELOPE_LIMITS.maxObjectLinks,
    );
    expect(envelopeSchema.properties?.streamMemberships?.minItems).toBe(
      EVENT_ENVELOPE_LIMITS.minStreamMemberships,
    );
    expect(envelopeSchema.properties?.streamMemberships?.maxItems).toBe(
      EVENT_ENVELOPE_LIMITS.maxStreamMemberships,
    );
    expect(envelopeSchema.properties?.payload?.maxProperties).toBe(
      EVENT_ENVELOPE_LIMITS.maxPayloadProperties,
    );
    expect(envelopeSchema.properties?.payload?.propertyNames).toEqual(EVENT_PAYLOAD_PROPERTY_NAMES);
    expect(envelopeSchema.properties?.acceptedAt).toBeUndefined();
    expect(CONTRACT_SCHEMA_REGISTRY.EventBoundedPayloadValue.anyOf?.length).toBeGreaterThan(0);
    expect(CONTRACT_SCHEMA_REGISTRY.EventBoundedPayloadValue.oneOf).toBeUndefined();
  });

  it('parses one fact with tenant, case, task, run, and execution attribution', () => {
    const parsed = parseEventEnvelopeInput(
      baseEnvelope({
        objectLinks: [
          { objectId: CASE, roleName: 'case' },
          { objectId: TASK, roleName: 'task' },
          { objectId: RUN, roleName: 'run' },
          { objectId: EXECUTION, roleName: 'execution' },
        ],
        streamMemberships: [
          { streamId: STREAM_TENANT, streamKey: `tenant:${TENANT}` },
          { streamId: STREAM_CASE, streamKey: `case:${CASE}` },
          { streamId: STREAM_RUN, streamKey: `run:${RUN}` },
        ],
        payloadArtifact: {
          artifactId: ARTIFACT,
          sha256: 'a'.repeat(64),
          byteLength: 8192,
          mediaType: 'application/json',
        },
      }),
    );
    expect(parsed.objectLinks).toHaveLength(4);
    expect(parsed.streamMemberships).toHaveLength(3);
    expect(parsed.payloadArtifact?.byteLength).toBe(8192);
    expect(parsed.classification.classification).toBe('internal');
    expect(parsed.retention.retentionProfileVersion).toBe(1);
    expect(parsed.sourceIdentity).toBe('cmd:create_task');
    expect(parsed.typeVersion).toBe(1);
    expect('acceptedAt' in parsed).toBe(false);
  });

  it('rejects empty objectLinks or streamMemberships', () => {
    expect(() => parseEventEnvelopeInput(baseEnvelope({ objectLinks: [] }))).toThrow(
      'validation_failed',
    );
    expect(() => parseEventEnvelopeInput(baseEnvelope({ streamMemberships: [] }))).toThrow(
      'validation_failed',
    );
  });

  it('maps to agentdb-event-v1 record hash input without breaking golden vectors', () => {
    const goldenEnvelope = parseEventEnvelopeInput({
      envelopeVersion: EVENT_ENVELOPE_VERSION,
      eventId: GOLDEN_EVENT_RECORD.eventId,
      tenantId: GOLDEN_EVENT_RECORD.tenantId,
      typeKey: GOLDEN_EVENT_RECORD.typeKey,
      typeVersion: GOLDEN_EVENT_RECORD.typeVersion,
      actorPrincipalId: GOLDEN_EVENT_RECORD.actorPrincipalId,
      effectivePrincipalId: GOLDEN_EVENT_RECORD.effectivePrincipalId,
      occurredAt: GOLDEN_EVENT_RECORD.occurredAt,
      correlationId: GOLDEN_EVENT_RECORD.correlationId,
      causationId: GOLDEN_EVENT_RECORD.causationId,
      sourceIdentity: GOLDEN_EVENT_RECORD.sourceIdentity,
      idempotencyKey: GOLDEN_EVENT_RECORD.idempotencyKey,
      classification: {
        classification: 'public',
        classificationRegistryVersion: 1,
      },
      retention: {
        retentionRegistryVersion: 1,
        retentionProfileVersion: 1,
      },
      payload: GOLDEN_EVENT_RECORD.payload,
      objectLinks: [{ objectId: TENANT, roleName: 'subject' }],
      streamMemberships: [{ streamId: STREAM_TENANT, streamKey: `tenant:${TENANT}` }],
    });
    const record = eventEnvelopeToRecord(goldenEnvelope, GOLDEN_EVENT_RECORD.acceptedAt);
    expect(record).toEqual(GOLDEN_EVENT_RECORD);
    expect(eventRecordHash(record).toString('hex')).toBe(GOLDEN_RECORD_HASH);
  });
});

describe('event envelope schema patterns (WS1-T01)', () => {
  it('uses shared role and type key patterns with one-character minimum', () => {
    expect(EVENT_OBJECT_LINK_ROLE_PATTERN).toBe('^[a-z][a-z0-9_]{0,62}$');
    expect(EVENT_TYPE_KEY_PATTERN).toBe('^[a-z][a-z0-9._]{0,127}$');
    expect(CONTRACT_SCHEMA_REGISTRY.EventEnvelopeInput.properties?.typeKey?.pattern).toBe(
      EVENT_TYPE_KEY_PATTERN,
    );
    expect(parseEventEnvelopeInput(baseEnvelope({ typeKey: 'a' })).typeKey).toBe('a');
    expect(
      parseEventEnvelopeInput(baseEnvelope({ objectLinks: [{ objectId: CASE, roleName: 'x' }] }))
        .objectLinks[0]?.roleName,
    ).toBe('x');
  });

  it('schema propertyNames forbid bearer token variants case-insensitively', () => {
    const patterns =
      EVENT_PAYLOAD_PROPERTY_NAMES.not?.anyOf
        ?.map((entry) => entry.pattern)
        .filter((pattern): pattern is string => pattern !== undefined) ?? [];
    expect(patterns.length).toBeGreaterThan(0);
    const bearerPattern = forbiddenPayloadKeyPattern(normalizePayloadKey('bearerToken'));
    expect(patterns).toContain(bearerPattern);
    for (const variant of ['bearertoken', 'bEaReRtOkEn', 'BearerToken']) {
      expect(new RegExp(bearerPattern).test(variant)).toBe(true);
    }
  });
});
