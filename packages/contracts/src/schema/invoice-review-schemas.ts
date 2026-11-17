import { AGENTDB_ID, SHA256_SCHEMA } from './primitives.js';
import { responseObject, strictRequest, type ContractSchemaRegistry } from './types.js';
const route = {
  namespace: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$' },
  installationId: AGENTDB_ID,
  sourceId: AGENTDB_ID,
  configurationSha256: SHA256_SCHEMA,
  scanGeneration: { type: 'integer', minimum: 1, maximum: 2147483647 },
};
const required = Object.keys(route);
const invocationIdentity = {
  invocationId: AGENTDB_ID,
  receiptId: SHA256_SCHEMA,
  requestId: AGENTDB_ID,
};
const delivery = {
  jobId: AGENTDB_ID,
  deliveryGeneration: { type: 'integer', minimum: 0, maximum: 2147483647 },
};
const reviewVersion = {
  expectedVersion: { type: 'integer', minimum: 1, maximum: 2147483647 },
  targetSha256: SHA256_SCHEMA,
};
const localDecision = { enum: ['correct', 'resume'] };
const decimal = { type: 'string', pattern: '^(0|[1-9][0-9]{0,13})(\\.[0-9]{1,4})?$' };
const correctionFields = strictRequest(
  {
    supplier: { type: 'string', minLength: 1, maxLength: 256 },
    invoiceNumber: { type: 'string', minLength: 1, maxLength: 128 },
    invoiceDate: { type: 'string', format: 'date' },
    dueDate: { type: 'string', format: 'date' },
    grossAmount: decimal,
    netAmount: decimal,
    taxAmount: decimal,
    currency: { type: 'string', pattern: '^[A-Z]{3}$' },
  },
  ['supplier', 'invoiceNumber', 'invoiceDate', 'grossAmount', 'currency'],
);
export const INVOICE_REVIEW_SCHEMAS: ContractSchemaRegistry = {
  LocalInvoiceReview: responseObject(
    {
      review: {
        anyOf: [
          { type: 'null' },
          responseObject(
            {
              ...reviewVersion,
              allowedDecisions: {
                type: 'array',
                minItems: 1,
                maxItems: 2,
                uniqueItems: true,
                items: localDecision,
              },
              invoice: correctionFields,
            },
            [...Object.keys(reviewVersion), 'allowedDecisions'],
          ),
        ],
      },
    },
    ['review'],
  ),
  LocalInvoiceReviewDecision: strictRequest(
    {
      ...reviewVersion,
      decision: localDecision,
      corrections: correctionFields,
    },
    [...Object.keys(reviewVersion), 'decision'],
  ),
  InvoiceReviewRedriveRequest: strictRequest(
    { ...delivery, reasonCode: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$' } },
    [...Object.keys(delivery), 'reasonCode'],
  ),
  InvoiceReviewRedrive: responseObject(
    {
      ...invocationIdentity,
      ...delivery,
      state: { const: 'pending' },
      redriveNumber: { type: 'integer', minimum: 1 },
    },
    [...Object.keys(invocationIdentity), ...Object.keys(delivery), 'state', 'redriveNumber'],
  ),
  InvoiceReviewQueueRoute: strictRequest(route, required),
  InvoiceReviewDeliveryRequest: strictRequest(delivery, Object.keys(delivery)),
  InvoiceReviewInvocation: responseObject(
    {
      ...invocationIdentity,
      attestationSha256: SHA256_SCHEMA,
      state: { enum: ['pending', 'decided'] },
    },
    [...Object.keys(invocationIdentity), 'attestationSha256', 'state'],
  ),
  InvoiceReviewInvocationClaim: responseObject(
    {
      ...invocationIdentity,
      attestationSha256: SHA256_SCHEMA,
      ...delivery,
      bodyBase64: { type: 'string', minLength: 1, maxLength: 30000 },
    },
    [
      ...Object.keys(invocationIdentity),
      'attestationSha256',
      ...Object.keys(delivery),
      'bodyBase64',
    ],
  ),
  InvoiceReviewDeliveryResult: responseObject(
    {
      ...invocationIdentity,
      state: { enum: ['active', 'retry', 'failed', 'decided'] },
      reviewId: AGENTDB_ID,
      disposition: { enum: ['applied', 'rejected'] },
      reasonCode: { type: 'string', minLength: 1, maxLength: 128 },
    },
    [...Object.keys(invocationIdentity), 'state'],
  ),
  InvoiceReviewQueueHealth: responseObject(
    {
      pending: { type: 'integer', minimum: 0 },
      active: { type: 'integer', minimum: 0 },
      retry: { type: 'integer', minimum: 0 },
      failed: { type: 'integer', minimum: 0 },
      oldestPendingAt: { type: ['string', 'null'], format: 'date-time' },
    },
    ['pending', 'active', 'retry', 'failed', 'oldestPendingAt'],
  ),

  PrepareInvoiceReviewRequest: strictRequest({ ...route, eventId: AGENTDB_ID }, [
    ...required,
    'eventId',
  ]),
  QueryInvoiceReviewsRequest: {
    ...strictRequest(
      {
        ...route,
        processingId: AGENTDB_ID,
        checkpointKey: { type: 'string', minLength: 1, maxLength: 256 },
        pendingIntake: { const: true },
      },
      required,
    ),
    oneOf: [
      { required: ['processingId'] },
      { required: ['checkpointKey'] },
      { required: ['pendingIntake'] },
    ],
  },
  InvoiceReviewAttestation: strictRequest(
    {
      schema: { const: 'teams.review.attestation.v1' },
      key_id: { type: 'string', pattern: '^[A-Za-z0-9._-]{1,64}$' },
      payload: { type: 'string', minLength: 1, maxLength: 16384, pattern: '^[A-Za-z0-9_-]+$' },
      signature: { type: 'string', pattern: '^[A-Za-z0-9_-]{86}$' },
    },
    ['schema', 'key_id', 'payload', 'signature'],
  ),
  InvoiceReviewRequest: responseObject(
    {
      requestId: AGENTDB_ID,
      offerEventId: AGENTDB_ID,
      nonce: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
      expectedVersion: { type: 'integer', minimum: 1 },
      expiresAt: { type: 'string', format: 'date-time' },
      targetKind: { enum: ['processing', 'intake'] },
      allowedVerbs: {
        type: 'array',
        maxItems: 3,
        items: { enum: ['approve', 'correct', 'resume'] },
      },
      context: { type: 'object' },
    },
    [
      'requestId',
      'offerEventId',
      'nonce',
      'expectedVersion',
      'expiresAt',
      'targetKind',
      'allowedVerbs',
      'context',
    ],
  ),
  InvoiceReviewPage: responseObject(
    { reviews: { type: 'array', maxItems: 25, items: { type: 'object' } } },
    ['reviews'],
  ),
  InvoiceReviewOutcome: responseObject(
    {
      reviewId: AGENTDB_ID,
      requestId: AGENTDB_ID,
      disposition: { enum: ['applied', 'rejected'] },
      reasonCode: { type: 'string', minLength: 1, maxLength: 128 },
      decision: { enum: ['approve', 'correct', 'resume'] },
      decidedAt: { type: 'string', format: 'date-time' },
    },
    ['reviewId', 'requestId', 'disposition', 'reasonCode', 'decision', 'decidedAt'],
  ),
};
