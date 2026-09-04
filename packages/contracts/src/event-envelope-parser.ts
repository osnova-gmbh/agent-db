import { EVENT_ENVELOPE_LIMITS, EVENT_ENVELOPE_VERSION } from './schema/event-schemas.js';
import type { EventEnvelopeInput } from './event-envelope-types.js';
import {
  assertEnvelopeTopLevelKeys,
  parseClassification,
  parseInlinePayload,
  parseNullableString,
  parseObjectLinks,
  parsePayloadArtifact,
  parseRetention,
  parseStreamMemberships,
  requireEnvelopeVersion,
  requireTypeKey,
} from './event-envelope-parse-parts.js';
import {
  asRecord,
  optionalUuid,
  requirePositiveInt,
  requireUtcTimestamp,
  requireUuid,
} from './event-parse-primitives.js';

export function parseEventEnvelopeInput(value: unknown): EventEnvelopeInput {
  const record = asRecord(value);
  assertEnvelopeTopLevelKeys(record);
  requireEnvelopeVersion(record);

  const envelope: EventEnvelopeInput = {
    envelopeVersion: EVENT_ENVELOPE_VERSION,
    eventId: requireUuid(record, 'eventId'),
    tenantId: optionalUuid(record, 'tenantId'),
    typeKey: requireTypeKey(record),
    typeVersion: requirePositiveInt(record, 'typeVersion'),
    actorPrincipalId: requireUuid(record, 'actorPrincipalId'),
    effectivePrincipalId: requireUuid(record, 'effectivePrincipalId'),
    occurredAt: requireUtcTimestamp(record, 'occurredAt'),
    correlationId: requireUuid(record, 'correlationId'),
    causationId: optionalUuid(record, 'causationId'),
    sourceIdentity: parseNullableString(
      record,
      'sourceIdentity',
      EVENT_ENVELOPE_LIMITS.maxSourceIdentityLength,
    ),
    idempotencyKey: parseNullableString(
      record,
      'idempotencyKey',
      EVENT_ENVELOPE_LIMITS.maxIdempotencyKeyLength,
    ),
    classification: parseClassification(record['classification']),
    retention: parseRetention(record['retention']),
    payload: parseInlinePayload(record['payload']),
    objectLinks: parseObjectLinks(record['objectLinks']),
    streamMemberships: parseStreamMemberships(record['streamMemberships']),
  };

  if (record['payloadArtifact'] !== undefined) {
    envelope.payloadArtifact = parsePayloadArtifact(record['payloadArtifact']);
  }

  return envelope;
}
