import { describe, expect, it } from 'vitest';
import {
  EVENT_ENVELOPE_LIMITS,
  EVENT_ENVELOPE_VERSION,
  FORBIDDEN_EVENT_PAYLOAD_KEYS,
  parseEventEnvelopeInput,
  payloadUtf8ByteLength,
} from '../../packages/contracts/src/index.ts';

const TENANT = '44444444-4444-4444-8444-444444444444';
const EVENT = '33333333-3333-4333-8333-333333333333';
const ACTOR = '11111111-1111-4111-8111-111111111111';
const CORRELATION = '22222222-2222-4222-8222-222222222222';
const CASE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TASK = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const RUN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const STREAM_TENANT = '55555555-5555-4555-8555-555555555555';
const STREAM_CASE = '66666666-6666-4666-8666-666666666666';
const STREAM_RUN = '77777777-7777-4777-8777-777777777777';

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

function buildBoundedStringPayload(
  fieldCount: number,
  stringLength: number,
): Record<string, string> {
  const payload: Record<string, string> = {};
  for (let index = 0; index < fieldCount; index += 1) {
    payload[`field${index}`] = 'a'.repeat(stringLength);
  }
  return payload;
}

describe('event envelope validation boundaries (WS1-T01)', () => {
  it('rejects duplicate stream ids, duplicate stream keys, and duplicate object links', () => {
    expect(() =>
      parseEventEnvelopeInput(
        baseEnvelope({
          streamMemberships: [
            { streamId: STREAM_TENANT, streamKey: 'tenant:a' },
            { streamId: STREAM_TENANT, streamKey: 'tenant:b' },
          ],
        }),
      ),
    ).toThrow('validation_failed');
    expect(() =>
      parseEventEnvelopeInput(
        baseEnvelope({
          streamMemberships: [
            { streamId: STREAM_TENANT, streamKey: 'same:key' },
            { streamId: STREAM_CASE, streamKey: 'same:key' },
          ],
        }),
      ),
    ).toThrow('validation_failed');
    expect(() =>
      parseEventEnvelopeInput(
        baseEnvelope({
          objectLinks: [
            { objectId: CASE, roleName: 'case' },
            { objectId: CASE, roleName: 'case' },
          ],
        }),
      ),
    ).toThrow('validation_failed');
  });

  it('rejects type keys and role names longer than the shared pattern maximum', () => {
    expect(() => parseEventEnvelopeInput(baseEnvelope({ typeKey: 'a'.repeat(129) }))).toThrow(
      'validation_failed',
    );
    expect(() =>
      parseEventEnvelopeInput(
        baseEnvelope({
          objectLinks: [{ objectId: CASE, roleName: 'a'.repeat(64) }],
        }),
      ),
    ).toThrow('validation_failed');
  });

  it('allows bounded data facts but rejects secret and body key variants', () => {
    expect(parseEventEnvelopeInput(baseEnvelope({ payload: { data: 'ok' } })).payload).toEqual({
      data: 'ok',
    });
    for (const variant of ['secret', 'Secret', 'SECRET', 'bearer_token', 'BearerToken']) {
      expect(() => parseEventEnvelopeInput(baseEnvelope({ payload: { [variant]: 'x' } }))).toThrow(
        'validation_failed',
      );
    }
    for (const forbiddenKey of FORBIDDEN_EVENT_PAYLOAD_KEYS) {
      expect(() =>
        parseEventEnvelopeInput(baseEnvelope({ payload: { [forbiddenKey]: 'x' } })),
      ).toThrow('validation_failed');
    }
    expect(() =>
      parseEventEnvelopeInput(baseEnvelope({ payload: { nested: { content: 'x' } } })),
    ).toThrow('validation_failed');
    expect(() =>
      parseEventEnvelopeInput(baseEnvelope({ payload: { note: 'x'.repeat(4097) } })),
    ).toThrow('validation_failed');
  });

  it('rejects aggregate inline payload over 64 KiB when each string is within 4096', () => {
    const payload = buildBoundedStringPayload(17, EVENT_ENVELOPE_LIMITS.maxPayloadStringLength);
    expect(payloadUtf8ByteLength(payload)).toBeGreaterThan(
      EVENT_ENVELOPE_LIMITS.maxInlinePayloadUtf8Bytes,
    );
    expect(() => parseEventEnvelopeInput(baseEnvelope({ payload }))).toThrow('validation_failed');
  });

  it('accepts aggregate inline payload just below the 64 KiB cap', () => {
    const payload: Record<string, string> = {};
    let index = 0;
    while (true) {
      const nextKey = `field${index}`;
      const candidate = { ...payload, [nextKey]: 'x'.repeat(4000) };
      if (payloadUtf8ByteLength(candidate) > EVENT_ENVELOPE_LIMITS.maxInlinePayloadUtf8Bytes) {
        break;
      }
      payload[nextKey] = 'x'.repeat(4000);
      index += 1;
    }
    expect(Object.keys(payload).length).toBeGreaterThan(0);
    expect(payloadUtf8ByteLength(payload)).toBeLessThanOrEqual(
      EVENT_ENVELOPE_LIMITS.maxInlinePayloadUtf8Bytes,
    );
    expect(parseEventEnvelopeInput(baseEnvelope({ payload })).payload).toEqual(payload);
  });

  it('rejects non-finite numbers, invalid timestamps, unknown fields, and acceptedAt', () => {
    expect(() => parseEventEnvelopeInput(baseEnvelope({ payload: { count: Number.NaN } }))).toThrow(
      'validation_failed',
    );
    expect(() =>
      parseEventEnvelopeInput(baseEnvelope({ payload: { ratio: Number.POSITIVE_INFINITY } })),
    ).toThrow('validation_failed');
    expect(() =>
      parseEventEnvelopeInput(baseEnvelope({ occurredAt: '2026-01-02T03:04:05+00:00' })),
    ).toThrow('validation_failed');
    expect(() =>
      parseEventEnvelopeInput(baseEnvelope({ occurredAt: '2026-02-30T00:00:00Z' })),
    ).toThrow('validation_failed');
    expect(() => parseEventEnvelopeInput(baseEnvelope({ extraField: true }))).toThrow(
      'validation_failed',
    );
    expect(() =>
      parseEventEnvelopeInput(baseEnvelope({ acceptedAt: '2026-01-02T03:04:05.006Z' })),
    ).toThrow('validation_failed');
    expect(() =>
      parseEventEnvelopeInput(
        baseEnvelope({
          classification: {
            classification: 'internal',
            classificationRegistryVersion: 1,
            surprise: true,
          },
        }),
      ),
    ).toThrow('validation_failed');
  });
});
