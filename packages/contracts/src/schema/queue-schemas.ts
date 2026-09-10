import { AGENTDB_ID, ISO_TIMESTAMP, POSITIVE_INT } from './primitives.js';
import { SETTLEMENT_KIND, WORK_PARENT_SHAPE } from './work-lineage-schemas.js';
import type { ContractSchemaRegistry, JsonSchema } from './types.js';
import { responseObject } from './types.js';

const WORK_LIFECYCLE: JsonSchema = {
  type: 'string',
  enum: ['ready', 'queued', 'claimed', 'parked', 'settled', 'dead'],
};

const DISPATCH_LIFECYCLE: JsonSchema = {
  type: 'string',
  enum: ['pending', 'published', 'obsolete', 'settled'],
};

const STARTED_WORK: JsonSchema = {
  type: 'object',
  additionalProperties: true,
  properties: {
    taskId: AGENTDB_ID,
    runId: AGENTDB_ID,
    workItemId: AGENTDB_ID,
    dispatchId: AGENTDB_ID,
    rootWorkItemId: AGENTDB_ID,
  },
  required: ['taskId', 'runId', 'workItemId', 'dispatchId', 'rootWorkItemId'],
};

const QUEUE_ITEM: JsonSchema = responseObject(
  {
    workItemId: AGENTDB_ID,
    rootWorkItemId: AGENTDB_ID,
    supersedesWorkItemId: AGENTDB_ID,
    parentShape: WORK_PARENT_SHAPE,
    runId: AGENTDB_ID,
    caseId: AGENTDB_ID,
    taskId: AGENTDB_ID,
    intakeId: AGENTDB_ID,
    triageRunId: AGENTDB_ID,
    startedWork: STARTED_WORK,
    lifecycle: WORK_LIFECYCLE,
    generation: POSITIVE_INT,
    settlementKind: SETTLEMENT_KIND,
    dispatchId: AGENTDB_ID,
    dispatchLifecycle: DISPATCH_LIFECYCLE,
    attemptId: AGENTDB_ID,
    leaseExpiresAt: ISO_TIMESTAMP,
    updatedAt: ISO_TIMESTAMP,
  },
  [
    'workItemId',
    'rootWorkItemId',
    'parentShape',
    'lifecycle',
    'generation',
    'dispatchId',
    'dispatchLifecycle',
    'updatedAt',
  ],
);

const PAGE_PROPERTIES: Record<string, JsonSchema> = {
  items: {
    type: 'array',
    items: { $ref: '#/components/schemas/QueueItemResource' },
    maxItems: 1000,
  },
  after: { type: 'string', minLength: 1, maxLength: 64 },
};

export const QUEUE_SCHEMAS: ContractSchemaRegistry = {
  QueueItemResource: QUEUE_ITEM,
  QueueItemPage: responseObject(PAGE_PROPERTIES, ['items']),
  DeadLetterPage: responseObject(PAGE_PROPERTIES, ['items']),
  RedriveWorkResult: responseObject(
    {
      workItemId: AGENTDB_ID,
      dispatchId: AGENTDB_ID,
      rootWorkItemId: AGENTDB_ID,
      supersedesWorkItemId: AGENTDB_ID,
      generation: POSITIVE_INT,
      lifecycle: { type: 'string', const: 'queued' },
      taskReopened: { type: 'boolean' },
    },
    [
      'workItemId',
      'dispatchId',
      'rootWorkItemId',
      'supersedesWorkItemId',
      'generation',
      'lifecycle',
    ],
  ),
};
