import type { ContractSchemaRegistry, JsonSchema } from './types.js';
import { responseObject, strictRequestOptional } from './types.js';
import { AGENTDB_ID, SHA256_SCHEMA, VERSION_INT } from './primitives.js';

const code: JsonSchema = {
  type: 'string',
  minLength: 1,
  maxLength: 128,
  pattern: '^[a-z][a-z0-9._-]{0,127}$',
};
const identity: JsonSchema = {
  type: 'string',
  minLength: 1,
  maxLength: 256,
  pattern: '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$',
};
const count: JsonSchema = { type: 'integer', minimum: 0, maximum: 1_000_000_000 };

export const RUNTIME_AUDIT_SCHEMAS: ContractSchemaRegistry = {
  RecordRuntimeAuditRequest: strictRequestOptional(
    {
      generation: VERSION_INT,
      eventKey: code,
      kind: { type: 'string', enum: ['lifecycle', 'model', 'tool', 'decision'] },
      phase: {
        type: 'string',
        enum: [
          'started',
          'completed',
          'failed',
          'parked',
          'requested',
          'succeeded',
          'uncertain',
          'observed',
          'expired',
        ],
      },
      details: {
        type: 'object',
        properties: {
          operation: code,
          model: identity,
          provider: identity,
          tool: code,
          decisionId: AGENTDB_ID,
          requestSha256: SHA256_SCHEMA,
          resultSha256: SHA256_SCHEMA,
          inputTokens: count,
          outputTokens: count,
          reasonCode: code,
          elapsedMs: { type: 'integer', minimum: 0, maximum: 86_400_000 },
        },
        additionalProperties: false,
      },
      payloadArtifact: {
        type: 'object',
        properties: {
          artifactId: AGENTDB_ID,
          sha256: SHA256_SCHEMA,
          byteLength: { type: 'integer', minimum: 1, maximum: 5_000_000 },
          mediaType: {
            type: 'string',
            minLength: 3,
            maxLength: 128,
            pattern: '^[a-zA-Z0-9!#$&^_.+-]+/[a-zA-Z0-9!#$&^_.+-]+$',
          },
        },
        required: ['artifactId', 'sha256', 'byteLength', 'mediaType'],
        additionalProperties: false,
      },
    },
    ['generation', 'eventKey', 'kind', 'phase'],
  ),
  RuntimeAuditReceipt: responseObject(
    {
      eventId: AGENTDB_ID,
      executionId: AGENTDB_ID,
      eventKey: code,
      kind: { type: 'string', enum: ['lifecycle', 'model', 'tool', 'decision'] },
      phase: {
        type: 'string',
        enum: [
          'started',
          'completed',
          'failed',
          'parked',
          'requested',
          'succeeded',
          'uncertain',
          'observed',
          'expired',
        ],
      },
      replayed: { type: 'boolean' },
    },
    ['eventId', 'executionId', 'eventKey', 'kind', 'phase', 'replayed'],
  ),
};
