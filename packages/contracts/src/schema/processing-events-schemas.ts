import {
  PROCESSING_EVENT_COUNT_FIELDS,
  PROCESSING_EVENT_CODE_FIELDS,
  PROCESSING_EVENT_HASH_FIELDS,
  PROCESSING_EVENT_IDENTITY_FIELDS,
} from '../processing-events.js';
import { AGENTDB_ID, NON_NEGATIVE_INT, SHA256_SCHEMA, VERSION_INT } from './primitives.js';
import {
  responseObject,
  strictRequestOptional,
  type ContractSchemaRegistry,
  type JsonSchema,
} from './types.js';

const code: JsonSchema = {
  type: 'string',
  pattern: '^[a-z][a-z0-9._]{0,127}$',
  minLength: 1,
  maxLength: 128,
};
const details: Record<string, JsonSchema> = {
  contentHashPrefix: { type: 'string', pattern: '^[0-9a-f]{16}$' },
  margin: { type: 'string', pattern: '^-?[0-9](\\.[0-9]{1,8})?$' },
  elapsedSeconds: { type: 'number', minimum: 0, maximum: 86400 },
};
for (const key of PROCESSING_EVENT_COUNT_FIELDS)
  details[key] = { ...NON_NEGATIVE_INT, maximum: 1000000 };
for (const key of PROCESSING_EVENT_CODE_FIELDS) details[key] = code;
for (const key of PROCESSING_EVENT_IDENTITY_FIELDS)
  details[key] = {
    type: 'string',
    pattern: '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$',
    maxLength: 256,
  };
for (const key of PROCESSING_EVENT_HASH_FIELDS) details[key] = SHA256_SCHEMA;

export const PROCESSING_EVENTS_SCHEMAS: ContractSchemaRegistry = {
  RecordProcessingEventRequest: strictRequestOptional(
    {
      generation: VERSION_INT,
      stageKey: code,
      stageOrder: { type: 'integer', minimum: 1, maximum: 1000000 },
      status: { type: 'string', enum: ['started', 'completed', 'failed', 'recorded'] },
      reasonCode: code,
      details: { type: 'object', properties: details, additionalProperties: false },
      evidence: {
        type: 'array',
        maxItems: 8,
        items: { $ref: '#/components/schemas/InputAttachment' },
      },
    },
    ['generation', 'stageKey', 'stageOrder', 'status'],
  ),
  ProcessingEventReceipt: responseObject(
    {
      eventId: AGENTDB_ID,
      executionId: AGENTDB_ID,
      stageKey: code,
      stageOrder: VERSION_INT,
      status: { type: 'string', enum: ['started', 'completed', 'failed', 'recorded'] },
      replayed: { type: 'boolean' },
    },
    ['eventId', 'executionId', 'stageKey', 'stageOrder', 'status', 'replayed'],
  ),
};
