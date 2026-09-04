import { forbiddenPayloadKeyPatterns } from '../event-payload-rules.js';
import {
  AGENTDB_ID,
  CLASSIFICATION,
  NON_EMPTY_STRING,
  NON_NEGATIVE_INT,
  POSITIVE_INT,
  SHA256_SCHEMA,
  VERSION_INT,
} from './primitives.js';
import type { ContractSchemaRegistry, JsonSchema } from './types.js';
import { strictRequest } from './types.js';

export const EVENT_ENVELOPE_VERSION = 'agentdb.event.envelope.v1' as const;

export const EVENT_OBJECT_LINK_ROLE_PATTERN = '^[a-z][a-z0-9_]{0,62}$';
export const EVENT_TYPE_KEY_PATTERN = '^[a-z][a-z0-9._]{0,127}$';

export const RFC3339_UTC_TIMESTAMP: JsonSchema = {
  type: 'string',
  format: 'date-time',
  pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,9})?Z$',
  minLength: 20,
  maxLength: 40,
};

export const EVENT_ENVELOPE_LIMITS = {
  maxObjectLinks: 32,
  minObjectLinks: 1,
  maxStreamMemberships: 16,
  minStreamMemberships: 1,
  maxPayloadProperties: 64,
  maxPayloadStringLength: 4096,
  maxPayloadDepth: 8,
  maxInlinePayloadUtf8Bytes: 65_536,
  maxTypeKeyLength: 128,
  maxSourceIdentityLength: 256,
  maxIdempotencyKeyLength: 256,
  maxStreamKeyLength: 256,
} as const;

export const EVENT_PAYLOAD_PROPERTY_NAMES: JsonSchema = {
  type: 'string',
  pattern: '^[a-z][a-zA-Z0-9]*$',
  not: {
    anyOf: forbiddenPayloadKeyPatterns(),
  },
};

export const EVENT_PAYLOAD_OBJECT: JsonSchema = {
  type: 'object',
  propertyNames: EVENT_PAYLOAD_PROPERTY_NAMES,
  additionalProperties: { $ref: '#/components/schemas/EventBoundedPayloadValue' },
  maxProperties: EVENT_ENVELOPE_LIMITS.maxPayloadProperties,
};

const FINITE_NUMBER: JsonSchema = {
  type: 'number',
  minimum: -1.7976931348623157e308,
  maximum: 1.7976931348623157e308,
};

/** Bounded JSON value allowed inside ordinary event payload fields. */
export const EVENT_BOUNDED_PAYLOAD_VALUE: JsonSchema = {
  anyOf: [
    { enum: [null] },
    { type: 'boolean' },
    { type: 'integer', minimum: -9007199254740991, maximum: 9007199254740991 },
    FINITE_NUMBER,
    {
      type: 'string',
      minLength: 0,
      maxLength: EVENT_ENVELOPE_LIMITS.maxPayloadStringLength,
    },
    {
      type: 'array',
      maxItems: 64,
      items: { $ref: '#/components/schemas/EventBoundedPayloadValue' },
    },
    {
      type: 'object',
      propertyNames: EVENT_PAYLOAD_PROPERTY_NAMES,
      additionalProperties: { $ref: '#/components/schemas/EventBoundedPayloadValue' },
      maxProperties: EVENT_ENVELOPE_LIMITS.maxPayloadProperties,
    },
  ],
};

const NULL_SCHEMA: JsonSchema = { enum: [null] };

export const EVENT_SCHEMAS: ContractSchemaRegistry = {
  EventObjectLink: strictRequest(
    {
      objectId: AGENTDB_ID,
      roleName: {
        type: 'string',
        pattern: EVENT_OBJECT_LINK_ROLE_PATTERN,
        minLength: 1,
        maxLength: 63,
      },
    },
    ['objectId', 'roleName'],
  ),
  EventStreamMembership: strictRequest(
    {
      streamId: AGENTDB_ID,
      streamKey: NON_EMPTY_STRING(EVENT_ENVELOPE_LIMITS.maxStreamKeyLength),
    },
    ['streamId', 'streamKey'],
  ),
  EventPayloadArtifactRef: strictRequest(
    {
      artifactId: AGENTDB_ID,
      sha256: SHA256_SCHEMA,
      byteLength: NON_NEGATIVE_INT,
      mediaType: NON_EMPTY_STRING(128),
    },
    ['artifactId', 'sha256', 'byteLength'],
  ),
  EventClassificationCommitment: strictRequest(
    {
      classification: CLASSIFICATION,
      classificationRegistryVersion: VERSION_INT,
    },
    ['classification', 'classificationRegistryVersion'],
  ),
  EventRetentionCommitment: strictRequest(
    {
      retentionRegistryVersion: VERSION_INT,
      retentionProfileVersion: VERSION_INT,
    },
    ['retentionRegistryVersion', 'retentionProfileVersion'],
  ),
  EventBoundedPayloadValue: EVENT_BOUNDED_PAYLOAD_VALUE,
  EventEnvelopeInput: strictRequest(
    {
      envelopeVersion: { type: 'string', const: EVENT_ENVELOPE_VERSION },
      eventId: AGENTDB_ID,
      tenantId: { oneOf: [AGENTDB_ID, NULL_SCHEMA] },
      typeKey: {
        type: 'string',
        pattern: EVENT_TYPE_KEY_PATTERN,
        minLength: 1,
        maxLength: EVENT_ENVELOPE_LIMITS.maxTypeKeyLength,
      },
      typeVersion: POSITIVE_INT,
      actorPrincipalId: AGENTDB_ID,
      effectivePrincipalId: AGENTDB_ID,
      occurredAt: RFC3339_UTC_TIMESTAMP,
      correlationId: AGENTDB_ID,
      causationId: { oneOf: [AGENTDB_ID, NULL_SCHEMA] },
      sourceIdentity: {
        oneOf: [NON_EMPTY_STRING(EVENT_ENVELOPE_LIMITS.maxSourceIdentityLength), NULL_SCHEMA],
      },
      idempotencyKey: {
        oneOf: [NON_EMPTY_STRING(EVENT_ENVELOPE_LIMITS.maxIdempotencyKeyLength), NULL_SCHEMA],
      },
      classification: { $ref: '#/components/schemas/EventClassificationCommitment' },
      retention: { $ref: '#/components/schemas/EventRetentionCommitment' },
      payload: EVENT_PAYLOAD_OBJECT,
      payloadArtifact: { $ref: '#/components/schemas/EventPayloadArtifactRef' },
      objectLinks: {
        type: 'array',
        items: { $ref: '#/components/schemas/EventObjectLink' },
        minItems: EVENT_ENVELOPE_LIMITS.minObjectLinks,
        maxItems: EVENT_ENVELOPE_LIMITS.maxObjectLinks,
      },
      streamMemberships: {
        type: 'array',
        items: { $ref: '#/components/schemas/EventStreamMembership' },
        minItems: EVENT_ENVELOPE_LIMITS.minStreamMemberships,
        maxItems: EVENT_ENVELOPE_LIMITS.maxStreamMemberships,
      },
    },
    [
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
      'objectLinks',
      'streamMemberships',
    ],
  ),
};
