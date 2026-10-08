import { AGENTDB_ID, SHA256_SCHEMA } from './primitives.js';
import { ref, responseObject, strictRequest, type ContractSchemaRegistry } from './types.js';

const GENERATION = { type: 'integer', minimum: 1, maximum: 2147483647 } as const;
const TOKENS = { type: 'integer', minimum: 0, maximum: 1000000000 } as const;
const MONEY = { type: 'string', pattern: '^(0|[1-9][0-9]*)(\\.[0-9]{1,12})?$' } as const;
const CURRENCY = { type: 'string', pattern: '^[A-Z]{3}$' } as const;
const PRICE = { type: 'string', pattern: '^[a-z0-9][a-z0-9._-]{0,127}$' } as const;

export const MODEL_SPEND_SCHEMAS: ContractSchemaRegistry = {
  ClaimModelSpend: responseObject(
    {
      runId: AGENTDB_ID,
      installationId: AGENTDB_ID,
      settingsVersionId: { type: ['string', 'null'], format: 'uuid' },
      settingsSha256: { type: ['string', 'null'], pattern: '^[0-9a-f]{64}$' },
      priceVersion: { type: ['string', 'null'], pattern: '^[a-z0-9][a-z0-9._-]{0,127}$' },
      currency: { type: ['string', 'null'], pattern: '^[A-Z]{3}$' },
      cap: MONEY,
      spent: MONEY,
      outstanding: MONEY,
      available: { type: 'string', pattern: '^-?[0-9]+(\\.[0-9]{1,12})?$' },
    },
    [
      'runId',
      'installationId',
      'settingsVersionId',
      'settingsSha256',
      'priceVersion',
      'currency',
      'cap',
      'spent',
      'outstanding',
      'available',
    ],
  ),
  ReserveModelSpendRequest: strictRequest(
    {
      generation: GENERATION,
      callId: AGENTDB_ID,
      requestId: { type: 'string', pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$' },
      requestSha256: SHA256_SCHEMA,
      modelKey: { type: 'string', pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$' },
      priceVersion: PRICE,
      currency: CURRENCY,
      maxInputTokens: TOKENS,
      maxOutputTokens: TOKENS,
    },
    [
      'generation',
      'callId',
      'requestId',
      'requestSha256',
      'modelKey',
      'priceVersion',
      'currency',
      'maxInputTokens',
      'maxOutputTokens',
    ],
  ),
  SettleModelSpendRequest: strictRequest(
    {
      generation: GENERATION,
      actualInputTokens: TOKENS,
      actualOutputTokens: TOKENS,
      evidenceSha256: SHA256_SCHEMA,
    },
    ['generation', 'actualInputTokens', 'actualOutputTokens', 'evidenceSha256'],
  ),
  MarkModelSpendUncertainRequest: strictRequest(
    { generation: GENERATION, reasonSha256: SHA256_SCHEMA },
    ['generation', 'reasonSha256'],
  ),
  ReconcileModelSpendRequest: strictRequest(
    {
      attemptId: AGENTDB_ID,
      generation: GENERATION,
      expectedReasonSha256: SHA256_SCHEMA,
      outcome: { type: 'string', enum: ['charged', 'not_charged'] },
      actualInputTokens: TOKENS,
      actualOutputTokens: TOKENS,
      evidenceArtifactId: AGENTDB_ID,
      evidenceSha256: SHA256_SCHEMA,
    },
    [
      'attemptId',
      'generation',
      'expectedReasonSha256',
      'outcome',
      'actualInputTokens',
      'actualOutputTokens',
      'evidenceArtifactId',
      'evidenceSha256',
    ],
  ),
  ModelSpendBalanceResource: responseObject(
    {
      runId: AGENTDB_ID,
      currency: CURRENCY,
      priceVersion: PRICE,
      cap: MONEY,
      spent: MONEY,
      outstanding: MONEY,
      available: { type: 'string', pattern: '^-?[0-9]+(\\.[0-9]{1,12})?$' },
      settingsVersionId: AGENTDB_ID,
    },
    [
      'runId',
      'currency',
      'priceVersion',
      'cap',
      'spent',
      'outstanding',
      'available',
      'settingsVersionId',
    ],
  ),
  ModelSpendReservationResource: responseObject(
    {
      callId: AGENTDB_ID,
      reservedCost: MONEY,
      currency: CURRENCY,
      priceVersion: PRICE,
      balance: ref('ModelSpendBalanceResource'),
    },
    ['callId', 'reservedCost', 'currency', 'priceVersion', 'balance'],
  ),
  ModelSpendSettlementResource: responseObject(
    { callId: AGENTDB_ID, actualCost: MONEY, balance: ref('ModelSpendBalanceResource') },
    ['callId', 'actualCost', 'balance'],
  ),
  ModelSpendUncertaintyResource: responseObject(
    {
      callId: AGENTDB_ID,
      state: { type: 'string', enum: ['uncertain'] },
      balance: ref('ModelSpendBalanceResource'),
    },
    ['callId', 'state', 'balance'],
  ),
  ModelSpendReconciliationResource: responseObject(
    {
      callId: AGENTDB_ID,
      outcome: { type: 'string', enum: ['charged', 'not_charged'] },
      actualCost: MONEY,
      balance: ref('ModelSpendBalanceResource'),
    },
    ['callId', 'outcome', 'actualCost', 'balance'],
  ),
};
