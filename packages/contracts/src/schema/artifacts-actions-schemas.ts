import {
  ACTION_CALLBACK_RESULT,
  AGENTDB_ID,
  AUTHORITY_CLASS,
  CLASSIFICATION,
  NON_EMPTY_STRING,
  NON_NEGATIVE_INT,
  POSITIVE_INT,
  SHA256_SCHEMA,
  VERSION_INT,
} from './primitives.js';
import type { ContractSchemaRegistry } from './types.js';
import { responseObject, strictRequest, strictRequestOptional } from './types.js';

const ACTION_PREPARE_FIELDS = {
  provider: NON_EMPTY_STRING(64),
  credentialAccount: NON_EMPTY_STRING(128),
  operation: NON_EMPTY_STRING(64),
  idempotencyKey: NON_EMPTY_STRING(256),
  inputSha256: SHA256_SCHEMA,
  inputArtifactId: AGENTDB_ID,
  inputAttachments: {
    type: 'array',
    maxItems: 32,
    items: { $ref: '#/components/schemas/InputAttachment' },
  },
  caseId: AGENTDB_ID,
} as const;

export const ARTIFACTS_ACTIONS_SCHEMAS: ContractSchemaRegistry = {
  LookupWorkerActionRequest: strictRequest(
    {
      provider: NON_EMPTY_STRING(64),
      credentialAccount: NON_EMPTY_STRING(128),
      operation: NON_EMPTY_STRING(64),
      idempotencyKey: NON_EMPTY_STRING(256),
    },
    ['provider', 'credentialAccount', 'operation', 'idempotencyKey'],
  ),
  InputAttachment: strictRequest(
    {
      artifactId: AGENTDB_ID,
      sha256: SHA256_SCHEMA,
      byteLength: { type: 'integer', minimum: 0, maximum: 5000000 },
      mediaType: NON_EMPTY_STRING(128),
    },
    ['artifactId', 'sha256', 'byteLength', 'mediaType'],
  ),
  AllocateExecutionArtifactUploadRequest: strictRequest(
    {
      generation: POSITIVE_INT,
      mediaType: NON_EMPTY_STRING(128),
      sha256: SHA256_SCHEMA,
      byteLength: { type: 'integer', minimum: 0, maximum: 5000000 },
    },
    ['generation', 'mediaType', 'sha256', 'byteLength'],
  ),
  FinalizeExecutionArtifactUploadRequest: strictRequest(
    {
      generation: POSITIVE_INT,
      sha256: SHA256_SCHEMA,
      byteLength: { type: 'integer', minimum: 0, maximum: 5000000 },
    },
    ['generation', 'sha256', 'byteLength'],
  ),
  WorkerArtifactUploadResource: responseObject(
    {
      uploadId: AGENTDB_ID,
      generation: POSITIVE_INT,
      expiresAt: { type: 'string', format: 'date-time' },
    },
    ['uploadId', 'generation', 'expiresAt'],
  ),
  ArtifactBytes: { type: 'string', format: 'binary' },
  StoreExecutionArtifactRequest: strictRequest(
    {
      generation: POSITIVE_INT,
      mediaType: { type: 'string', enum: ['application/json', 'text/plain'] },
      content: {
        type: 'string',
        maxLength: 65536,
        description:
          'At most 65536 UTF-8 bytes; valid Unicode without NUL. JSON media requires valid JSON.',
      },
    },
    ['generation', 'mediaType', 'content'],
  ),
  AllocateArtifactUploadRequest: strictRequestOptional(
    {
      mediaType: NON_EMPTY_STRING(128),
      classification: CLASSIFICATION,
      sha256: SHA256_SCHEMA,
      byteLength: NON_NEGATIVE_INT,
    },
    ['mediaType', 'classification'],
  ),
  FinalizeArtifactUploadRequest: strictRequest(
    {
      sha256: SHA256_SCHEMA,
      byteLength: NON_NEGATIVE_INT,
    },
    ['sha256', 'byteLength'],
  ),
  CreateContextItemRequest: strictRequest(
    {
      authorityClass: AUTHORITY_CLASS,
      provenance: NON_EMPTY_STRING(256),
      classification: CLASSIFICATION,
      purpose: NON_EMPTY_STRING(128),
      slot: NON_EMPTY_STRING(128),
      content: { type: 'string', minLength: 1, maxLength: 65536 },
      artifactId: AGENTDB_ID,
      itemId: AGENTDB_ID,
    },
    ['authorityClass', 'provenance', 'classification'],
  ),
  CreateContextManifestRequest: strictRequestOptional(
    {
      caseId: AGENTDB_ID,
      maxClassification: CLASSIFICATION,
      purpose: NON_EMPTY_STRING(128),
      budgetBytes: { type: 'integer', minimum: 1, maximum: 65536 },
      budgetItems: { type: 'integer', minimum: 1, maximum: 256 },
      budgetTokens: { type: 'integer', minimum: 1, maximum: 8192 },
      itemIds: {
        type: 'array',
        items: AGENTDB_ID,
        maxItems: 256,
      },
    },
    ['maxClassification'],
  ),
  PrepareActionRequest: strictRequest(ACTION_PREPARE_FIELDS, [
    'provider',
    'credentialAccount',
    'operation',
    'idempotencyKey',
    'inputSha256',
  ]),
  ProviderCallbackRequest: strictRequest(
    {
      credentialAccount: NON_EMPTY_STRING(128),
      operation: NON_EMPTY_STRING(64),
      idempotencyKey: NON_EMPTY_STRING(256),
      deliveryId: NON_EMPTY_STRING(256),
      result: ACTION_CALLBACK_RESULT,
    },
    ['credentialAccount', 'operation', 'idempotencyKey', 'deliveryId', 'result'],
  ),
  WorkerPrepareActionRequest: strictRequest(
    {
      ...ACTION_PREPARE_FIELDS,
      generation: POSITIVE_INT,
      governanceSnapshotId: AGENTDB_ID,
      evidenceArtifactId: AGENTDB_ID,
      evidenceSha256: SHA256_SCHEMA,
      governanceFacts: { type: 'object', maxProperties: 128, additionalProperties: true },
    },
    ['provider', 'credentialAccount', 'operation', 'idempotencyKey', 'inputSha256', 'generation'],
  ),
  CompensateActionRequest: strictRequest(
    {
      expectedVersion: VERSION_INT,
      inputSha256: SHA256_SCHEMA,
    },
    ['expectedVersion', 'inputSha256'],
  ),
  UploadResource: responseObject(
    {
      uploadId: AGENTDB_ID,
      handle: NON_EMPTY_STRING(512),
      generation: POSITIVE_INT,
      expiresAt: { type: 'string', format: 'date-time', minLength: 20, maxLength: 40 },
    },
    ['uploadId', 'handle', 'generation', 'expiresAt'],
  ),
  ArtifactUploadContentResult: responseObject(
    {
      uploadId: AGENTDB_ID,
      sha256: SHA256_SCHEMA,
      size: NON_NEGATIVE_INT,
    },
    ['uploadId', 'sha256', 'size'],
  ),
  ArtifactResource: responseObject(
    {
      artifactId: AGENTDB_ID,
      sha256: SHA256_SCHEMA,
      byteLength: NON_NEGATIVE_INT,
      mediaType: NON_EMPTY_STRING(128),
      classification: CLASSIFICATION,
      handle: NON_EMPTY_STRING(512),
      classificationRegistryVersion: VERSION_INT,
    },
    ['artifactId', 'sha256', 'byteLength', 'mediaType', 'classification'],
  ),
  ArtifactContent: responseObject(
    {
      artifactId: AGENTDB_ID,
      sha256: SHA256_SCHEMA,
      byteLength: NON_NEGATIVE_INT,
      mediaType: NON_EMPTY_STRING(128),
      classification: CLASSIFICATION,
      handle: NON_EMPTY_STRING(512),
      classificationRegistryVersion: VERSION_INT,
      content: { type: 'string', maxLength: 65536 },
    },
    ['artifactId', 'sha256', 'content'],
  ),
  ContextItemResource: responseObject(
    {
      itemId: AGENTDB_ID,
      itemVersion: VERSION_INT,
      authorityClass: AUTHORITY_CLASS,
      classification: CLASSIFICATION,
      sha256: SHA256_SCHEMA,
      byteLength: NON_NEGATIVE_INT,
      classificationRegistryVersion: VERSION_INT,
    },
    ['itemId', 'itemVersion', 'authorityClass', 'classification', 'sha256', 'byteLength'],
  ),
  ContextManifestResource: responseObject(
    {
      manifestId: AGENTDB_ID,
      maxClassification: CLASSIFICATION,
      classificationRegistryVersion: VERSION_INT,
      itemCount: NON_NEGATIVE_INT,
      byteLength: NON_NEGATIVE_INT,
      items: {
        type: 'array',
        maxItems: 256,
        items: {
          type: 'object',
          additionalProperties: true,
          properties: {
            itemId: AGENTDB_ID,
            itemVersion: VERSION_INT,
            authorityClass: AUTHORITY_CLASS,
            position: NON_NEGATIVE_INT,
          },
          required: ['itemId', 'itemVersion', 'authorityClass', 'position'],
        },
      },
    },
    ['manifestId', 'maxClassification', 'itemCount', 'byteLength'],
  ),
  ContextSnapshot: responseObject(
    {
      snapshotId: AGENTDB_ID,
      manifestId: AGENTDB_ID,
      sha256: SHA256_SCHEMA,
      byteLength: NON_NEGATIVE_INT,
      canonicalUtf8: { type: 'string', maxLength: 65536 },
      itemVersions: {
        type: 'array',
        maxItems: 256,
        items: {
          type: 'object',
          additionalProperties: true,
          properties: {
            itemId: AGENTDB_ID,
            itemVersion: VERSION_INT,
            authorityClass: AUTHORITY_CLASS,
            sha256: SHA256_SCHEMA,
          },
          required: ['itemId', 'itemVersion', 'authorityClass', 'sha256'],
        },
      },
    },
    ['snapshotId', 'manifestId', 'sha256', 'byteLength'],
  ),
  ActionResource: responseObject(
    {
      actionId: AGENTDB_ID,
      lifecycle: {
        type: 'string',
        enum: [
          'prepared',
          'awaiting_approval',
          'retry_authorized',
          'approved',
          'rejected',
          'dispatching',
          'succeeded',
          'failed',
          'unknown',
          'reconciliation_required',
          'review_required',
          'cancelled',
          'compensating',
        ],
      },
      version: VERSION_INT,
      caseId: AGENTDB_ID,
      provider: NON_EMPTY_STRING(64),
      credentialAccount: NON_EMPTY_STRING(128),
      operation: NON_EMPTY_STRING(64),
      idempotencyKey: NON_EMPTY_STRING(256),
      requiresApproval: { type: 'boolean' },
      riskClass: { type: 'string', maxLength: 64 },
      inputSha256: SHA256_SCHEMA,
      inputArtifact: { $ref: '#/components/schemas/InputAttachment' },
      inputAttachments: {
        type: 'array',
        maxItems: 32,
        items: { $ref: '#/components/schemas/InputAttachment' },
      },
      evidenceArtifacts: {
        type: 'array',
        maxItems: 128,
        items: { $ref: '#/components/schemas/InputAttachment' },
      },
      compensatesActionId: AGENTDB_ID,
    },
    ['actionId', 'lifecycle', 'version'],
  ),
  ActionReviewClaimRequest: strictRequestOptional({}),
  ActionReviewClaimResource: responseObject(
    {
      tenantId: AGENTDB_ID,
      actionId: AGENTDB_ID,
      transitionVersion: VERSION_INT,
      jobId: AGENTDB_ID,
      deliveryGeneration: NON_NEGATIVE_INT,
    },
    ['tenantId', 'actionId', 'transitionVersion', 'jobId', 'deliveryGeneration'],
  ),
  ActionReviewDecisionRequest: strictRequest(
    {
      deliveryGeneration: NON_NEGATIVE_INT,
      decision: { type: 'string', enum: ['approve', 'reject', 'ignore'] },
    },
    ['deliveryGeneration', 'decision'],
  ),
  RecoveryResource: responseObject(
    {
      mode: { type: 'string', enum: ['active', 'freeze'] },
    },
    ['mode'],
  ),
};
