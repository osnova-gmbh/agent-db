import {
  EVENT_ENVELOPE_LIMITS,
  EVENT_ENVELOPE_VERSION,
  EVENT_OBJECT_LINK_ROLE_PATTERN,
} from './schema/event-schemas.js';
import type {
  EventObjectLink,
  EventPayloadArtifactRef,
  EventStreamMembership,
} from './event-envelope-types.js';
import { assertInlinePayloadSize } from './event-payload-validate.js';
import {
  SHA256,
  TYPE_KEY,
  asRecord,
  assertExactKeys,
  optionalString,
  requireClassification,
  requireNonNegativeInt,
  requirePositiveInt,
  requireString,
  requireUuid,
} from './event-parse-primitives.js';

const ROLE_NAME = new RegExp(EVENT_OBJECT_LINK_ROLE_PATTERN);

export const ENVELOPE_KEYS = [
  'envelopeVersion',
  'eventId',
  'tenantId',
  'typeKey',
  'typeVersion',
  'actorPrincipalId',
  'effectivePrincipalId',
  'occurredAt',
  'correlationId',
  'causationId',
  'sourceIdentity',
  'idempotencyKey',
  'classification',
  'retention',
  'payload',
  'payloadArtifact',
  'objectLinks',
  'streamMemberships',
] as const;

const CLASSIFICATION_KEYS = ['classification', 'classificationRegistryVersion'] as const;
const RETENTION_KEYS = ['retentionRegistryVersion', 'retentionProfileVersion'] as const;
const OBJECT_LINK_KEYS = ['objectId', 'roleName'] as const;
const STREAM_KEYS = ['streamId', 'streamKey'] as const;
const ARTIFACT_KEYS = ['artifactId', 'sha256', 'byteLength', 'mediaType'] as const;

export function parseObjectLink(value: unknown): EventObjectLink {
  const record = asRecord(value);
  assertExactKeys(record, OBJECT_LINK_KEYS);
  const roleName = requireString(record, 'roleName', 63);
  if (!ROLE_NAME.test(roleName)) throw new Error('validation_failed');
  return { objectId: requireUuid(record, 'objectId'), roleName };
}

export function parseStreamMembership(value: unknown): EventStreamMembership {
  const record = asRecord(value);
  assertExactKeys(record, STREAM_KEYS);
  return {
    streamId: requireUuid(record, 'streamId'),
    streamKey: requireString(record, 'streamKey', EVENT_ENVELOPE_LIMITS.maxStreamKeyLength),
  };
}

export function parsePayloadArtifact(value: unknown): EventPayloadArtifactRef {
  const record = asRecord(value);
  for (const key of Object.keys(record)) {
    if (!ARTIFACT_KEYS.includes(key as (typeof ARTIFACT_KEYS)[number])) {
      throw new Error('validation_failed');
    }
  }
  const sha256 = requireString(record, 'sha256', 64);
  if (!SHA256.test(sha256)) throw new Error('validation_failed');
  const artifact: EventPayloadArtifactRef = {
    artifactId: requireUuid(record, 'artifactId'),
    sha256,
    byteLength: requireNonNegativeInt(record, 'byteLength'),
  };
  const mediaType = optionalString(record, 'mediaType', 128);
  if (mediaType !== undefined) artifact.mediaType = mediaType;
  return artifact;
}

export function assertUniqueObjectLinks(links: EventObjectLink[]): void {
  const seen = new Set<string>();
  for (const link of links) {
    const key = `${link.objectId}\0${link.roleName}`;
    if (seen.has(key)) throw new Error('validation_failed');
    seen.add(key);
  }
}

export function assertUniqueStreamMemberships(memberships: EventStreamMembership[]): void {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  for (const membership of memberships) {
    if (seenIds.has(membership.streamId) || seenKeys.has(membership.streamKey)) {
      throw new Error('validation_failed');
    }
    seenIds.add(membership.streamId);
    seenKeys.add(membership.streamKey);
  }
}

export function parseNullableString(
  record: Record<string, unknown>,
  key: string,
  maxLength: number,
): string | null {
  const raw = record[key];
  if (raw === null) return null;
  if (raw === undefined) throw new Error('validation_failed');
  return requireString(record, key, maxLength);
}

export function parseClassification(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, CLASSIFICATION_KEYS);
  return {
    classification: requireClassification(record, 'classification'),
    classificationRegistryVersion: requirePositiveInt(record, 'classificationRegistryVersion'),
  };
}

export function parseRetention(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, RETENTION_KEYS);
  return {
    retentionRegistryVersion: requirePositiveInt(record, 'retentionRegistryVersion'),
    retentionProfileVersion: requirePositiveInt(record, 'retentionProfileVersion'),
  };
}

export function parseObjectLinks(value: unknown): EventObjectLink[] {
  if (!Array.isArray(value)) throw new Error('validation_failed');
  if (
    value.length < EVENT_ENVELOPE_LIMITS.minObjectLinks ||
    value.length > EVENT_ENVELOPE_LIMITS.maxObjectLinks
  ) {
    throw new Error('validation_failed');
  }
  const links = value.map(parseObjectLink);
  assertUniqueObjectLinks(links);
  return links;
}

export function parseStreamMemberships(value: unknown): EventStreamMembership[] {
  if (!Array.isArray(value)) throw new Error('validation_failed');
  if (
    value.length < EVENT_ENVELOPE_LIMITS.minStreamMemberships ||
    value.length > EVENT_ENVELOPE_LIMITS.maxStreamMemberships
  ) {
    throw new Error('validation_failed');
  }
  const memberships = value.map(parseStreamMembership);
  assertUniqueStreamMemberships(memberships);
  return memberships;
}

export function assertEnvelopeTopLevelKeys(record: Record<string, unknown>): void {
  const allowed =
    record['payloadArtifact'] === undefined
      ? ENVELOPE_KEYS.filter((key) => key !== 'payloadArtifact')
      : [...ENVELOPE_KEYS];
  assertExactKeys(record, allowed);
}

export function requireEnvelopeVersion(record: Record<string, unknown>): void {
  const envelopeVersion = requireString(record, 'envelopeVersion', 64);
  if (envelopeVersion !== EVENT_ENVELOPE_VERSION) throw new Error('validation_failed');
}

export function requireTypeKey(record: Record<string, unknown>): string {
  const typeKey = requireString(record, 'typeKey', EVENT_ENVELOPE_LIMITS.maxTypeKeyLength);
  if (!TYPE_KEY.test(typeKey)) throw new Error('validation_failed');
  return typeKey;
}

export function parseInlinePayload(value: unknown): Record<string, unknown> {
  const payload = asRecord(value);
  assertInlinePayloadSize(payload);
  return payload;
}
