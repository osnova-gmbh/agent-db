import { AGENTDB_ID, NON_NEGATIVE_INT, SHA256_SCHEMA } from './primitives.js';
import { ref, responseObject, strictRequest, type ContractSchemaRegistry } from './types.js';

const bounded = (maxLength: number) => ({ type: 'string', minLength: 1, maxLength });
const checkpointState = { type: 'object', additionalProperties: true, maxProperties: 256 };

export const MAILBOX_QUEUE_SCHEMAS: ContractSchemaRegistry = {
  RegisterMailboxSourceRequest: strictRequest(
    {
      source: { type: 'string', pattern: '^gmail:[0-9a-f]{64}$' },
      namespace: bounded(128),
      checkpointKey: bounded(256),
      scannerPrincipalId: AGENTDB_ID,
    },
    ['source', 'namespace', 'checkpointKey', 'scannerPrincipalId'],
  ),
  MailboxSourceResource: responseObject(
    {
      sourceId: AGENTDB_ID,
      source: bounded(512),
      namespace: bounded(128),
      checkpointKey: bounded(256),
    },
    ['sourceId', 'source', 'namespace', 'checkpointKey'],
  ),
  MailboxClaimRequest: strictRequest({}, []),
  MailboxScanClaim: responseObject(
    {
      tenantId: AGENTDB_ID,
      sourceId: AGENTDB_ID,
      source: bounded(512),
      namespace: bounded(128),
      checkpointKey: bounded(256),
      kind: { type: 'string', const: 'scan' },
      jobId: AGENTDB_ID,
      deliveryGeneration: NON_NEGATIVE_INT,
      checkpointVersion: NON_NEGATIVE_INT,
      checkpointState,
    },
    [
      'tenantId',
      'sourceId',
      'source',
      'namespace',
      'checkpointKey',
      'kind',
      'jobId',
      'deliveryGeneration',
      'checkpointVersion',
      'checkpointState',
    ],
  ),
  MailboxAttachmentClaim: responseObject(
    {
      tenantId: AGENTDB_ID,
      sourceId: AGENTDB_ID,
      source: bounded(512),
      namespace: bounded(128),
      kind: { type: 'string', const: 'attachment' },
      jobId: AGENTDB_ID,
      deliveryGeneration: NON_NEGATIVE_INT,
      eventId: SHA256_SCHEMA,
      messageId: bounded(512),
      attachmentRef: bounded(512),
    },
    [
      'tenantId',
      'sourceId',
      'source',
      'namespace',
      'kind',
      'jobId',
      'deliveryGeneration',
      'eventId',
      'messageId',
      'attachmentRef',
    ],
  ),
  MailboxAttachmentTarget: strictRequest(
    {
      eventId: SHA256_SCHEMA,
      messageId: bounded(512),
      attachmentRef: bounded(512),
    },
    ['eventId', 'messageId', 'attachmentRef'],
  ),
  CompleteMailboxScanRequest: strictRequest(
    {
      jobId: AGENTDB_ID,
      deliveryGeneration: NON_NEGATIVE_INT,
      expectedVersion: NON_NEGATIVE_INT,
      state: checkpointState,
      attachments: { type: 'array', maxItems: 500, items: ref('MailboxAttachmentTarget') },
    },
    ['jobId', 'deliveryGeneration', 'expectedVersion', 'state', 'attachments'],
  ),
  MailboxScanResult: responseObject(
    {
      sourceId: AGENTDB_ID,
      checkpointVersion: NON_NEGATIVE_INT,
      attachmentJobsQueued: NON_NEGATIVE_INT,
    },
    ['sourceId', 'checkpointVersion', 'attachmentJobsQueued'],
  ),
  CompleteMailboxAttachmentRequest: strictRequest(
    {
      deliveryGeneration: NON_NEGATIVE_INT,
    },
    ['deliveryGeneration'],
  ),
  AdmitMailboxAttachmentRequest: strictRequest(
    {
      deliveryGeneration: NON_NEGATIVE_INT,
      admission: ref('AdmitProcessingIntakeRequest'),
    },
    ['deliveryGeneration', 'admission'],
  ),
  MailboxHeartbeatRequest: strictRequest(
    {
      deliveryGeneration: NON_NEGATIVE_INT,
    },
    ['deliveryGeneration'],
  ),
  MailboxHeartbeatResult: responseObject(
    {
      jobId: AGENTDB_ID,
      deliveryGeneration: NON_NEGATIVE_INT,
    },
    ['jobId', 'deliveryGeneration'],
  ),
  MailboxAttachmentResult: responseObject(
    {
      sourceId: AGENTDB_ID,
      eventId: SHA256_SCHEMA,
      intakeId: AGENTDB_ID,
      processingId: AGENTDB_ID,
    },
    ['sourceId', 'eventId', 'intakeId', 'processingId'],
  ),
};
