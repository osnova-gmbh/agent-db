import {
  AGENTDB_ID,
  ISO_TIMESTAMP,
  NON_EMPTY_STRING,
  NON_NEGATIVE_INT,
  SHA256_SCHEMA,
  VERSION_INT,
} from './primitives.js';
import {
  ref,
  responseObject,
  strictRequest,
  strictRequestOptional,
  type ContractSchemaRegistry,
} from './types.js';

const namespace = NON_EMPTY_STRING(128);
const reasonCode = NON_EMPTY_STRING(128);
const checkpointKey = NON_EMPTY_STRING(256);
const state = { type: 'object', additionalProperties: true, maxProperties: 256 } as const;

export const PROCESSING_SCHEMAS: ContractSchemaRegistry = {
  AdmitProcessingIntakeRequest: strictRequestOptional(
    {
      namespace,
      sourceArtifactId: AGENTDB_ID,
      contentSha256: SHA256_SCHEMA,
      configurationSha256: SHA256_SCHEMA,
      governanceSnapshotId: AGENTDB_ID,
      intake: ref('AcceptCaseIntakeRequest'),
      installationId: AGENTDB_ID,
      inputAttachments: { type: 'array', maxItems: 32, items: ref('InputAttachment') },
      maxAttempts: { type: 'integer', minimum: 1, maximum: 10 },
      retryDelaySeconds: { type: 'integer', minimum: 1, maximum: 86400 },
    },
    [
      'namespace',
      'sourceArtifactId',
      'contentSha256',
      'configurationSha256',
      'intake',
      'inputAttachments',
    ],
  ),
  ImportProcessingItemRequest: strictRequest(
    {
      admission: ref('AdmitProcessingIntakeRequest'),
      state: { type: 'string', enum: ['completed', 'review_required'] },
      reasonCode,
      resultArtifactId: AGENTDB_ID,
      attempts: { type: 'integer', minimum: 0, maximum: 10 },
      legacyId: NON_EMPTY_STRING(256),
    },
    ['admission', 'state', 'reasonCode', 'resultArtifactId', 'attempts', 'legacyId'],
  ),
  ProcessingClaim: responseObject(
    {
      processingId: AGENTDB_ID,
      namespace,
      contentSha256: SHA256_SCHEMA,
      configurationSha256: SHA256_SCHEMA,
      sourceArtifactId: AGENTDB_ID,
      attempts: NON_NEGATIVE_INT,
      maxAttempts: VERSION_INT,
    },
    [
      'processingId',
      'namespace',
      'contentSha256',
      'configurationSha256',
      'sourceArtifactId',
      'attempts',
      'maxAttempts',
    ],
  ),
  ProcessingItemResource: responseObject(
    {
      processingId: AGENTDB_ID,
      namespace,
      contentSha256: SHA256_SCHEMA,
      configurationSha256: SHA256_SCHEMA,
      governanceSnapshotId: AGENTDB_ID,
      sourceArtifactId: AGENTDB_ID,
      inputArtifactId: AGENTDB_ID,
      intakeId: AGENTDB_ID,
      runId: AGENTDB_ID,
      workItemId: AGENTDB_ID,
      dispatchId: AGENTDB_ID,
      state: {
        type: 'string',
        enum: ['queued', 'processing', 'retry', 'completed', 'review_required', 'paused'],
      },
      attempts: NON_NEGATIVE_INT,
      maxAttempts: VERSION_INT,
      retryDelaySeconds: VERSION_INT,
      version: VERSION_INT,
      retryAt: ISO_TIMESTAMP,
      reasonCode,
      resultArtifactId: AGENTDB_ID,
      awaitedActionId: AGENTDB_ID,
    },
    [
      'processingId',
      'namespace',
      'contentSha256',
      'configurationSha256',
      'sourceArtifactId',
      'intakeId',
      'runId',
      'workItemId',
      'dispatchId',
      'state',
      'attempts',
      'maxAttempts',
      'retryDelaySeconds',
      'version',
    ],
  ),
  SettleProcessingAttemptRequest: strictRequestOptional(
    {
      generation: VERSION_INT,
      outcome: { type: 'string', enum: ['completed', 'retry', 'review_required', 'paused'] },
      reasonCode,
      resultArtifactId: AGENTDB_ID,
      awaitedActionId: AGENTDB_ID,
      checkpointId: AGENTDB_ID,
    },
    ['generation', 'outcome', 'reasonCode', 'resultArtifactId'],
  ),
  RequeueProcessingItemRequest: strictRequest({ expectedVersion: VERSION_INT, reasonCode }, [
    'expectedVersion',
    'reasonCode',
  ]),
  LookupProcessingItemRequest: strictRequest({ namespace, contentSha256: SHA256_SCHEMA }, [
    'namespace',
    'contentSha256',
  ]),
  LookupCaseIntakeRequest: strictRequest(
    { source: NON_EMPTY_STRING(128), externalEventId: NON_EMPTY_STRING(256) },
    ['source', 'externalEventId'],
  ),
  IntakeReceiptResource: responseObject(
    {
      intakeId: AGENTDB_ID,
      source: NON_EMPTY_STRING(128),
      externalEventId: NON_EMPTY_STRING(256),
      artifactId: AGENTDB_ID,
      processingId: AGENTDB_ID,
      artifact: responseObject(
        {
          sha256: SHA256_SCHEMA,
          byteLength: NON_NEGATIVE_INT,
          mediaType: NON_EMPTY_STRING(128),
          classification: NON_EMPTY_STRING(64),
        },
        ['sha256', 'byteLength', 'mediaType', 'classification'],
      ),
      sourceMetadata: state,
    },
    ['intakeId', 'source', 'externalEventId', 'artifactId', 'sourceMetadata'],
  ),
  LookupDiscoveryCheckpointRequest: strictRequest({ namespace, key: checkpointKey }, [
    'namespace',
    'key',
  ]),
  PutDiscoveryCheckpointRequest: strictRequest(
    { namespace, key: checkpointKey, expectedVersion: NON_NEGATIVE_INT, state },
    ['namespace', 'key', 'expectedVersion', 'state'],
  ),
  DiscoveryCheckpointResource: responseObject(
    { namespace, key: checkpointKey, version: VERSION_INT, state },
    ['namespace', 'key', 'version', 'state'],
  ),
};
