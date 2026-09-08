import { EXACT_UNPADDED_STRING } from './signal-type-schemas.js';
import { AGENTDB_ID, SHA256_SCHEMA, VERSION_INT } from './primitives.js';
import { EVENT_OBJECT_LINK_ROLE_PATTERN, RFC3339_UTC_TIMESTAMP } from './event-schemas.js';
import { ifThen } from './conditional-schema.js';
import { SIGNAL_BOUNDED_DETAILS_VALUE, SIGNAL_DETAILS_OBJECT } from './signal-details-schemas.js';
import {
  NORMALIZED_CODE_SCHEMA,
  SIGNAL_RECOVERABILITY,
  SIGNAL_SEVERITY,
  SIGNAL_TYPE_KEY_SCHEMA,
} from './signal-type-schemas.js';
import type { ContractSchemaRegistry, JsonSchema } from './types.js';
import { strictRequest } from './types.js';
import {
  SIGNAL_INSTANCE_CONTRACT_VERSION,
  SIGNAL_INSTANCE_LIMITS,
} from '../signal-instance-types.js';

export { SIGNAL_INSTANCE_CONTRACT_VERSION, SIGNAL_INSTANCE_LIMITS };

const NULL_SCHEMA: JsonSchema = { enum: [null] };
const NULLABLE_UUID: JsonSchema = { oneOf: [AGENTDB_ID, NULL_SCHEMA] };

export const SIGNAL_STATUS = {
  type: 'string',
  enum: ['active', 'resolved', 'superseded'],
} as const;

const INSTANCE_CORE_PROPERTIES: Record<string, JsonSchema> = {
  contractVersion: { type: 'string', const: SIGNAL_INSTANCE_CONTRACT_VERSION },
  signalId: AGENTDB_ID,
  tenantId: AGENTDB_ID,
  sourceIdentity: EXACT_UNPADDED_STRING(SIGNAL_INSTANCE_LIMITS.maxSourceIdentityLength),
  signalTypeKey: SIGNAL_TYPE_KEY_SCHEMA,
  typeVersion: VERSION_INT,
  severity: SIGNAL_SEVERITY,
  recoverability: SIGNAL_RECOVERABILITY,
  relatedObjects: {
    type: 'array',
    items: { $ref: '#/components/schemas/SignalRelatedObjectRef' },
    minItems: 1,
    maxItems: SIGNAL_INSTANCE_LIMITS.maxRelatedObjects,
  },
  scopeRefs: { $ref: '#/components/schemas/SignalScopeRefs' },
  sourceEvidence: { $ref: '#/components/schemas/SignalSourceEvidenceRef' },
  normalizedCode: NORMALIZED_CODE_SCHEMA,
  details: SIGNAL_DETAILS_OBJECT,
  provenance: { $ref: '#/components/schemas/SignalProvenanceCommitments' },
  classification: { $ref: '#/components/schemas/EventClassificationCommitment' },
  retention: { $ref: '#/components/schemas/EventRetentionCommitment' },
  status: SIGNAL_STATUS,
  resolutionEventId: NULLABLE_UUID,
  supersededSignalId: NULLABLE_UUID,
  supersededBySignalId: NULLABLE_UUID,
  occurredAt: RFC3339_UTC_TIMESTAMP,
  recordedAt: RFC3339_UTC_TIMESTAMP,
};

const INSTANCE_CORE_REQUIRED = [
  'contractVersion',
  'signalId',
  'tenantId',
  'sourceIdentity',
  'signalTypeKey',
  'typeVersion',
  'severity',
  'recoverability',
  'relatedObjects',
  'scopeRefs',
  'sourceEvidence',
  'normalizedCode',
  'details',
  'provenance',
  'classification',
  'retention',
  'status',
  'occurredAt',
  'recordedAt',
] as const;

const STATUS_STATUS_ONLY: JsonSchema = {
  oneOf: [
    { properties: { status: { const: 'active' } }, required: ['status'] },
    { properties: { status: { const: 'resolved' } }, required: ['status'] },
    { properties: { status: { const: 'superseded' } }, required: ['status'] },
  ],
};

export const SIGNAL_INSTANCE_SCHEMAS: ContractSchemaRegistry = {
  SignalBoundedDetailsValue: SIGNAL_BOUNDED_DETAILS_VALUE,
  SignalRelatedObjectRef: strictRequest(
    {
      objectId: AGENTDB_ID,
      roleName: {
        type: 'string',
        pattern: EVENT_OBJECT_LINK_ROLE_PATTERN,
        minLength: 1,
        maxLength: SIGNAL_INSTANCE_LIMITS.maxRelatedObjectRoleLength,
      },
    },
    ['objectId', 'roleName'],
  ),
  SignalScopeRefs: strictRequest(
    {
      caseId: NULLABLE_UUID,
      taskId: NULLABLE_UUID,
      attemptId: NULLABLE_UUID,
      executionId: NULLABLE_UUID,
      actionId: NULLABLE_UUID,
    },
    [],
  ),
  SignalSourceEvidenceRef: strictRequest(
    {
      eventId: AGENTDB_ID,
      payloadArtifact: { $ref: '#/components/schemas/EventPayloadArtifactRef' },
    },
    ['eventId'],
  ),
  SignalProvenanceCommitments: strictRequest(
    {
      sourceInputHash: SHA256_SCHEMA,
      normalizerKey: SIGNAL_TYPE_KEY_SCHEMA,
      normalizerVersion: VERSION_INT,
      normalizerDigest: SHA256_SCHEMA,
      configurationDigest: SHA256_SCHEMA,
      outputHash: SHA256_SCHEMA,
    },
    [
      'sourceInputHash',
      'normalizerKey',
      'normalizerVersion',
      'normalizerDigest',
      'configurationDigest',
      'outputHash',
    ],
  ),
  NormalizedSignalInstanceInput: {
    type: 'object',
    additionalProperties: false,
    properties: INSTANCE_CORE_PROPERTIES,
    required: [...INSTANCE_CORE_REQUIRED],
    allOf: [
      STATUS_STATUS_ONLY,
      ifThen(
        { properties: { status: { const: 'active' } }, required: ['status'] },
        {
          properties: {
            resolutionEventId: { oneOf: [NULL_SCHEMA] },
            supersededBySignalId: { oneOf: [NULL_SCHEMA] },
          },
        },
      ),
      ifThen(
        { properties: { status: { const: 'resolved' } }, required: ['status'] },
        {
          required: ['resolutionEventId'],
          properties: {
            resolutionEventId: AGENTDB_ID,
            supersededBySignalId: { oneOf: [NULL_SCHEMA] },
          },
        },
      ),
      ifThen(
        { properties: { status: { const: 'superseded' } }, required: ['status'] },
        {
          required: ['supersededBySignalId'],
          properties: {
            supersededBySignalId: AGENTDB_ID,
            resolutionEventId: { oneOf: [NULL_SCHEMA] },
          },
        },
      ),
    ],
  },
};
