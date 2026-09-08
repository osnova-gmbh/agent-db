import type { AgentDbId, IsoTimestamp } from './ids.js';
import type { EventEnvelopeInput } from './event-envelope-types.js';

export type {
  EventClassificationCommitment,
  EventEnvelopeInput,
  EventObjectLink,
  EventPayloadArtifactRef,
  EventRetentionCommitment,
  EventStreamMembership,
} from './event-envelope-types.js';
export {
  CAMEL_CASE_PAYLOAD_KEY,
  FORBIDDEN_EVENT_PAYLOAD_KEYS,
  assertCamelCasePayloadKey,
  forbiddenPayloadKeyPattern,
  forbiddenPayloadKeyPatterns,
  isForbiddenPayloadKey,
  normalizePayloadKey,
  payloadUtf8ByteLength,
  type ForbiddenEventPayloadKey,
} from './event-payload-rules.js';
export { parseEventEnvelopeInput } from './event-envelope-parser.js';

/** Maps the envelope to the agentdb-event-v1 hash input without attribution tables. */
export function eventEnvelopeToRecord(
  envelope: EventEnvelopeInput,
  acceptedAt: IsoTimestamp,
): import('./events.js').EventRecord {
  return {
    acceptedAt,
    actorPrincipalId: envelope.actorPrincipalId,
    causationId: envelope.causationId,
    correlationId: envelope.correlationId,
    effectivePrincipalId: envelope.effectivePrincipalId,
    eventId: envelope.eventId,
    idempotencyKey: envelope.idempotencyKey,
    occurredAt: envelope.occurredAt,
    payload: envelope.payload,
    sourceIdentity: envelope.sourceIdentity,
    tenantId: envelope.tenantId,
    typeKey: envelope.typeKey,
    typeVersion: envelope.typeVersion,
  };
}

export function collectEventStreamKeys(envelope: EventEnvelopeInput): string[] {
  return envelope.streamMemberships.map((membership) => membership.streamKey);
}

export function collectEventObjectIds(envelope: EventEnvelopeInput): AgentDbId[] {
  return envelope.objectLinks.map((link) => link.objectId);
}
