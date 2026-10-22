import { AGENTDB_ID, ISO_TIMESTAMP } from './primitives.js';
import { ref, responseObject, strictRequest, type ContractSchemaRegistry } from './types.js';

export const PROCESSING_BATCH_SCHEMAS: ContractSchemaRegistry = {
  ProcessingBatchRequest: strictRequest(
    {
      processingIds: {
        type: 'array',
        minItems: 1,
        maxItems: 50,
        uniqueItems: true,
        items: AGENTDB_ID,
      },
    },
    ['processingIds'],
  ),
  ProcessingBatchRun: responseObject(
    { runId: AGENTDB_ID, installationId: AGENTDB_ID, versionId: AGENTDB_ID },
    ['runId', 'installationId', 'versionId'],
  ),
  ProcessingBatchItem: responseObject(
    {
      processingId: AGENTDB_ID,
      status: { type: 'string', enum: ['available', 'unavailable'] },
      processing: { anyOf: [ref('ProcessingItemResource'), { type: 'null' }] },
      run: { anyOf: [ref('ProcessingBatchRun'), { type: 'null' }] },
    },
    ['processingId', 'status', 'processing', 'run'],
  ),
  ProcessingBatchResponse: responseObject(
    {
      contractVersion: { type: 'integer', enum: [1] },
      items: { type: 'array', minItems: 1, maxItems: 50, items: ref('ProcessingBatchItem') },
      generatedAt: ISO_TIMESTAMP,
    },
    ['contractVersion', 'items', 'generatedAt'],
  ),
};
