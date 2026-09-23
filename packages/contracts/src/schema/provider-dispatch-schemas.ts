import { AGENTDB_ID, NON_EMPTY_STRING, POSITIVE_INT, SHA256_SCHEMA } from './primitives.js';
import { responseObject, strictRequest, type ContractSchemaRegistry } from './types.js';
export const PROVIDER_DISPATCH_SCHEMAS: ContractSchemaRegistry = {
  ProviderDispatchRequest: strictRequest({ generation: POSITIVE_INT, inputSha256: SHA256_SCHEMA }, [
    'generation',
    'inputSha256',
  ]),
  ProviderEvidenceRequest: strictRequest(
    {
      generation: POSITIVE_INT,
      mediaType: { type: 'string', enum: ['application/json'] },
      sha256: SHA256_SCHEMA,
      content: { type: 'string', maxLength: 1000000 },
    },
    ['generation', 'mediaType', 'sha256', 'content'],
  ),
  ProviderDispatchResource: {
    allOf: [
      { $ref: '#/components/schemas/ActionResource' },
      responseObject(
        {
          attemptId: AGENTDB_ID,
          tenantId: AGENTDB_ID,
          principalId: AGENTDB_ID,
          generation: POSITIVE_INT,
          kind: { type: 'string', enum: ['dispatch', 'reconciliation'] },
          resourceKey: NON_EMPTY_STRING(256),
          expiresAt: { type: 'string', format: 'date-time' },
          consumed: { type: 'boolean' },
          operationConsumed: { type: 'boolean' },
        },
        [
          'attemptId',
          'tenantId',
          'principalId',
          'generation',
          'kind',
          'resourceKey',
          'expiresAt',
          'consumed',
          'operationConsumed',
        ],
      ),
    ],
  },
  ProviderValidationResource: responseObject(
    { valid: { type: 'boolean' }, consumed: { type: 'boolean' }, receiptId: AGENTDB_ID },
    ['valid', 'consumed', 'receiptId'],
  ),
  ProviderConsumeResource: responseObject(
    { consumed: { type: 'boolean' }, receiptId: AGENTDB_ID },
    ['consumed', 'receiptId'],
  ),
};
