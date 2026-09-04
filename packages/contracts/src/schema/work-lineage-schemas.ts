import { AGENTDB_ID } from './primitives.js';
import type { JsonSchema } from './types.js';

export const WORK_PARENT_SHAPE: JsonSchema = {
  type: 'string',
  enum: ['run', 'task', 'run_plus_task'],
};

export const QUERY_ACCEPT_PARENT_SHAPE: JsonSchema = {
  type: 'string',
  enum: ['run', 'run_plus_task'],
};

export const SETTLEMENT_KIND: JsonSchema = {
  type: 'string',
  enum: ['succeeded', 'failed', 'cancelled', 'superseded', 'continued'],
};

export const WORK_LINEAGE_FIELDS: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    rootWorkItemId: AGENTDB_ID,
    supersedesWorkItemId: AGENTDB_ID,
    settlementKind: SETTLEMENT_KIND,
  },
};
