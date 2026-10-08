import { AGENTDB_ID, ISO_TIMESTAMP, POSITIVE_INT, SHA256_SCHEMA } from './primitives.js';
import { responseObject, strictRequest } from './types.js';
import type { ContractSchemaRegistry } from './types.js';

const OPERATION_ID = {
  type: 'string',
  pattern: '^[a-z][a-z0-9._-]{1,127}$',
  minLength: 2,
  maxLength: 128,
} as const;

export const HUMAN_DECISION_SCHEMAS: ContractSchemaRegistry = {
  RequestHumanDecisionRequest: strictRequest(
    {
      generation: POSITIVE_INT,
      operationId: OPERATION_ID,
      payloadSha256: SHA256_SCHEMA,
      authorizedDeciderId: AGENTDB_ID,
      expiresAt: ISO_TIMESTAMP,
    },
    ['generation', 'operationId', 'payloadSha256', 'authorizedDeciderId', 'expiresAt'],
  ),
  DecideHumanRequest: strictRequest(
    {
      decision: { type: 'string', enum: ['approve', 'reject'] },
      operationId: OPERATION_ID,
      payloadSha256: SHA256_SCHEMA,
      agentVersionId: AGENTDB_ID,
      packagePinsSha256: SHA256_SCHEMA,
    },
    ['decision', 'operationId', 'payloadSha256', 'agentVersionId', 'packagePinsSha256'],
  ),
  HumanDecisionResource: responseObject(
    {
      requestId: AGENTDB_ID,
      workItemId: AGENTDB_ID,
      attemptId: AGENTDB_ID,
      generation: POSITIVE_INT,
      runId: AGENTDB_ID,
      caseId: AGENTDB_ID,
      taskId: AGENTDB_ID,
      operationId: OPERATION_ID,
      payloadSha256: SHA256_SCHEMA,
      authorizedDeciderId: AGENTDB_ID,
      expiresAt: ISO_TIMESTAMP,
      agentVersionId: AGENTDB_ID,
      agentManifestSha256: SHA256_SCHEMA,
      packagePins: {
        type: 'array',
        maxItems: 256,
        items: responseObject(
          {
            moduleKey: { type: 'string', maxLength: 96 },
            version: { type: 'string', maxLength: 128 },
            artifactSha256: SHA256_SCHEMA,
          },
          ['moduleKey', 'version', 'artifactSha256'],
        ),
      },
      packagePinsSha256: SHA256_SCHEMA,
      waitId: AGENTDB_ID,
      attentionId: AGENTDB_ID,
      state: {
        type: 'string',
        enum: ['pending', 'approved', 'rejected', 'expired', 'cancelled', 'continued'],
      },
      successorWorkItemId: AGENTDB_ID,
      successorDispatchId: AGENTDB_ID,
      decision: { type: 'string', enum: ['approve', 'reject'] },
    },
    [
      'requestId',
      'workItemId',
      'attemptId',
      'generation',
      'operationId',
      'payloadSha256',
      'authorizedDeciderId',
      'expiresAt',
      'agentVersionId',
      'packagePinsSha256',
      'waitId',
      'attentionId',
      'state',
    ],
  ),
};
