import {
  AGENTDB_ID,
  CLASSIFICATION,
  NON_EMPTY_STRING,
  POSITIVE_INT,
  RUN_PERMISSION,
  SHA256_SCHEMA,
  VERSION_INT,
  EXECUTION_LIFECYCLE,
} from './primitives.js';
import {
  EVENT_ENVELOPE_LIMITS,
  EVENT_PAYLOAD_OBJECT,
  EVENT_TYPE_KEY_PATTERN,
  RFC3339_UTC_TIMESTAMP,
} from './event-schemas.js';
import type { ContractSchemaRegistry, JsonSchema } from './types.js';
import { responseObject, strictRequest, strictRequestOptional } from './types.js';
import { SETTLEMENT_KIND, QUERY_ACCEPT_PARENT_SHAPE } from './work-lineage-schemas.js';

const QUERY_INPUT: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    text: { type: 'string', minLength: 1, maxLength: 65536 },
    sha256: SHA256_SCHEMA,
  },
  anyOf: [{ required: ['text'] }, { required: ['sha256'] }],
};

const CHECKPOINT_PAYLOAD: JsonSchema = {
  oneOf: [
    {
      type: 'object',
      additionalProperties: { $ref: '#/components/schemas/CaseBoundedStateValue' },
      maxProperties: 64,
      properties: {
        format: { type: 'string', const: 'agentdb.checkpoint.v1' },
      },
      required: ['format'],
    },
    {
      type: 'object',
      additionalProperties: { $ref: '#/components/schemas/CaseBoundedStateValue' },
      maxProperties: 32,
      properties: {
        format: { type: 'string', const: 'agentdb.checkpoint.v2' },
        cursor: {
          type: 'object',
          additionalProperties: false,
          properties: {
            kind: NON_EMPTY_STRING(128),
            value: NON_EMPTY_STRING(4096),
          },
          required: ['kind', 'value'],
        },
        completedActions: {
          type: 'array',
          items: { $ref: '#/components/schemas/CaseBoundedStateValue' },
          maxItems: 4096,
        },
        pendingWaits: {
          type: 'array',
          items: { $ref: '#/components/schemas/CaseBoundedStateValue' },
          maxItems: 4096,
        },
        pendingActions: {
          type: 'array',
          items: { $ref: '#/components/schemas/CaseBoundedStateValue' },
          maxItems: 4096,
        },
        resumeFormat: { type: 'string', const: 'agentdb.checkpoint.v2' },
      },
      required: [
        'format',
        'cursor',
        'completedActions',
        'pendingWaits',
        'pendingActions',
        'resumeFormat',
      ],
    },
  ],
};

export const QUERY_RUN_SCHEMAS: ContractSchemaRegistry = {
  AcceptQueryRequest: strictRequestOptional(
    {
      installationId: AGENTDB_ID,
      caseId: AGENTDB_ID,
      taskId: AGENTDB_ID,
      input: QUERY_INPUT,
      inputAttachments: {
        type: 'array',
        items: { $ref: '#/components/schemas/InputAttachment' },
        maxItems: 32,
      },
      modelSpend: {
        type: 'object',
        additionalProperties: false,
        properties: {
          currency: { type: 'string', pattern: '^[A-Z]{3}$' },
          maxCost: { type: 'string', pattern: '^(0|[1-9][0-9]{0,11})(\\.[0-9]{1,12})?$' },
        },
        required: ['currency', 'maxCost'],
      },
    },
    ['input'],
  ),
  CancelRunRequest: strictRequest({ expectedVersion: VERSION_INT }, ['expectedVersion']),
  GrantRunAccessRequest: strictRequest(
    {
      principalId: AGENTDB_ID,
      permissions: {
        type: 'array',
        items: RUN_PERMISSION,
        minItems: 1,
        maxItems: 8,
        uniqueItems: true,
      },
    },
    ['principalId', 'permissions'],
  ),
  ClaimWorkRequest: {
    ...strictRequestOptional({ poolId: AGENTDB_ID }),
    description:
      'Current workers send poolId. An empty request is supported only for a legacy worker when the API has an explicit legacy default pool configured.',
  },
  WorkerAttemptRequest: strictRequest({ generation: POSITIVE_INT }, ['generation']),
  FailAttemptRequest: strictRequest(
    {
      generation: POSITIVE_INT,
      retryable: {
        type: 'boolean',
        description:
          "False ends the item at once: it is dead-lettered and its run fails. Omitted or true returns it to the queue with backoff until the queue's max_attempts is reached.",
      },
    },
    ['generation'],
  ),
  ParkAttemptRequest: strictRequest({ generation: POSITIVE_INT, checkpointId: AGENTDB_ID }, [
    'generation',
    'checkpointId',
  ]),
  CompleteAttemptRequest: strictRequest(
    {
      generation: POSITIVE_INT,
      resultSha256: SHA256_SCHEMA,
    },
    ['generation', 'resultSha256'],
  ),
  EvidenceRequest: strictRequest(
    {
      generation: POSITIVE_INT,
      sha256: SHA256_SCHEMA,
    },
    ['generation', 'sha256'],
  ),
  FinishExecutionRequest: strictRequest(
    {
      generation: POSITIVE_INT,
      lifecycle: EXECUTION_LIFECYCLE,
    },
    ['generation', 'lifecycle'],
  ),
  CreateCheckpointRequest: strictRequest(
    {
      generation: POSITIVE_INT,
      payload: CHECKPOINT_PAYLOAD,
    },
    ['generation', 'payload'],
  ),
  QueryAccepted: responseObject(
    {
      runId: AGENTDB_ID,
      status: { type: 'string', enum: ['queued'] },
      version: VERSION_INT,
      parentShape: QUERY_ACCEPT_PARENT_SHAPE,
      workItemId: AGENTDB_ID,
      dispatchId: AGENTDB_ID,
      rootWorkItemId: AGENTDB_ID,
      links: {
        type: 'object',
        additionalProperties: false,
        properties: {
          self: NON_EMPTY_STRING(256),
          events: NON_EMPTY_STRING(256),
          result: NON_EMPTY_STRING(256),
        },
        required: ['self', 'events', 'result'],
      },
    },
    ['runId', 'status', 'version', 'rootWorkItemId'],
  ),
  RunResource: responseObject(
    {
      runId: AGENTDB_ID,
      lifecycle: {
        type: 'string',
        enum: ['accepted', 'queued', 'running', 'succeeded', 'failed', 'cancelled'],
      },
      version: VERSION_INT,
      installationId: AGENTDB_ID,
      versionId: AGENTDB_ID,
    },
    ['runId', 'lifecycle', 'version'],
  ),
  RunResult: responseObject(
    {
      runId: AGENTDB_ID,
      lifecycle: {
        type: 'string',
        enum: ['accepted', 'queued', 'running', 'succeeded', 'failed', 'cancelled'],
      },
      resultArtifactId: AGENTDB_ID,
      sha256: SHA256_SCHEMA,
    },
    ['runId', 'lifecycle', 'resultArtifactId', 'sha256'],
  ),
  RunGrantResource: responseObject(
    {
      grantId: AGENTDB_ID,
      principalId: AGENTDB_ID,
      permissions: {
        type: 'array',
        items: RUN_PERMISSION,
        minItems: 1,
        maxItems: 8,
      },
      revoked: { type: 'boolean' },
    },
    ['grantId'],
  ),
  AttemptResource: responseObject(
    {
      attemptId: AGENTDB_ID,
      generation: POSITIVE_INT,
      lifecycle: {
        type: 'string',
        enum: ['active', 'completed', 'succeeded', 'failed', 'parked', 'expired', 'superseded'],
      },
      alive: { type: 'boolean' },
      settlementKind: SETTLEMENT_KIND,
      rootWorkItemId: AGENTDB_ID,
      runId: AGENTDB_ID,
      resultArtifactId: AGENTDB_ID,
      jobId: { type: 'string', minLength: 1, maxLength: 128 },
    },
    ['attemptId'],
  ),
  ParkAttemptResource: responseObject(
    {
      attemptId: AGENTDB_ID,
      lifecycle: { type: 'string', const: 'parked' },
      checkpointId: AGENTDB_ID,
      priorExecutionId: AGENTDB_ID,
      waiting: { type: 'boolean' },
      successorDispatchId: AGENTDB_ID,
    },
    ['attemptId', 'lifecycle', 'checkpointId', 'priorExecutionId', 'waiting'],
  ),
  ExecutionResource: responseObject(
    {
      executionId: AGENTDB_ID,
      attemptId: AGENTDB_ID,
      lifecycle: {
        type: 'string',
        enum: ['running', 'succeeded', 'failed', 'interrupted'],
      },
      checkpointId: AGENTDB_ID,
      priorExecutionId: AGENTDB_ID,
    },
    ['executionId', 'attemptId', 'lifecycle'],
  ),
  EvidenceResource: responseObject(
    {
      executionId: AGENTDB_ID,
      artifactId: AGENTDB_ID,
      sha256: SHA256_SCHEMA,
    },
    ['executionId', 'artifactId', 'sha256'],
  ),
  CheckpointResource: responseObject(
    {
      checkpointId: AGENTDB_ID,
      executionId: AGENTDB_ID,
      format: {
        type: 'string',
        enum: ['agentdb.checkpoint.v1', 'agentdb.checkpoint.v2'],
      },
    },
    ['checkpointId', 'executionId', 'format'],
  ),
  EventTimelineRedaction: responseObject(
    {
      policyVersion: VERSION_INT,
      payloadRedacted: { type: 'boolean' },
      linksRedacted: { type: 'boolean' },
      payloadArtifactRedacted: { type: 'boolean' },
      digest: SHA256_SCHEMA,
    },
    ['policyVersion', 'payloadRedacted', 'linksRedacted', 'payloadArtifactRedacted', 'digest'],
  ),
  EventTimelineItem: responseObject(
    {
      eventId: AGENTDB_ID,
      typeKey: {
        type: 'string',
        pattern: EVENT_TYPE_KEY_PATTERN,
        minLength: 1,
        maxLength: EVENT_ENVELOPE_LIMITS.maxTypeKeyLength,
      },
      typeVersion: POSITIVE_INT,
      occurredAt: RFC3339_UTC_TIMESTAMP,
      classification: CLASSIFICATION,
      classificationRegistryVersion: VERSION_INT,
      retentionRegistryVersion: VERSION_INT,
      retentionProfileVersion: VERSION_INT,
      payload: EVENT_PAYLOAD_OBJECT,
      payloadArtifact: { $ref: '#/components/schemas/EventPayloadArtifactRef' },
      objectLinks: {
        type: 'array',
        items: { $ref: '#/components/schemas/EventObjectLink' },
        maxItems: EVENT_ENVELOPE_LIMITS.maxObjectLinks,
      },
      streamKey: NON_EMPTY_STRING(256),
      position: { type: 'integer', minimum: 1 },
      redaction: { $ref: '#/components/schemas/EventTimelineRedaction' },
    },
    [
      'eventId',
      'typeKey',
      'typeVersion',
      'occurredAt',
      'classification',
      'classificationRegistryVersion',
      'retentionRegistryVersion',
      'retentionProfileVersion',
      'payload',
      'objectLinks',
      'streamKey',
      'position',
      'redaction',
    ],
  ),
  EventPage: responseObject(
    {
      scopeKind: {
        type: 'string',
        enum: ['tenant', 'case', 'task', 'run', 'execution', 'object'],
      },
      scopeId: AGENTDB_ID,
      redactionPolicyVersion: VERSION_INT,
      items: {
        type: 'array',
        maxItems: 4096,
        items: { $ref: '#/components/schemas/EventTimelineItem' },
      },
      after: { type: 'string', minLength: 1, maxLength: 512 },
    },
    ['scopeKind', 'scopeId', 'redactionPolicyVersion', 'items'],
  ),
};
