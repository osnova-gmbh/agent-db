import { AGENTDB_ID, NON_EMPTY_STRING, SHA256_SCHEMA, VERSION_INT } from './primitives.js';
import {
  ref,
  responseObject,
  strictRequest,
  strictRequestOptional,
  type ContractSchemaRegistry,
} from './types.js';
export const SPECIALIZATION_SCHEMAS: ContractSchemaRegistry = {
  AgentSpecializationCatalogResource: responseObject(
    {
      specialization: ref('AgentSpecializationResource'),
      moduleContract: { type: 'object', maxProperties: 16, additionalProperties: true },
      tables: {
        type: 'array',
        maxItems: 16,
        items: responseObject(
          {
            schemaName: { type: 'string', pattern: '^tenant_t_[0-9a-f]{32}$' },
            tableName: NON_EMPTY_STRING(64),
            purpose: NON_EMPTY_STRING(1024),
            mutability: { type: 'string', const: 'module_managed' },
            columns: {
              type: 'object',
              maxProperties: 64,
              additionalProperties: responseObject(
                {
                  sqlType: NON_EMPTY_STRING(64),
                  nullable: { type: 'boolean' },
                  meaning: NON_EMPTY_STRING(1024),
                },
                ['sqlType', 'nullable', 'meaning'],
              ),
            },
          },
          ['schemaName', 'tableName', 'purpose', 'mutability', 'columns'],
        ),
      },
    },
    ['specialization', 'moduleContract', 'tables'],
  ),
  SpecializationExtensionField: {
    oneOf: [
      strictRequest(
        {
          name: { type: 'string', pattern: '^[a-z][a-z0-9_]{0,63}$' },
          type: { type: 'string', const: 'string' },
          maxLength: { type: 'integer', minimum: 1, maximum: 512 },
        },
        ['name', 'type', 'maxLength'],
      ),
      strictRequest(
        {
          name: { type: 'string', pattern: '^[a-z][a-z0-9_]{0,63}$' },
          type: { type: 'string', enum: ['integer', 'boolean'] },
        },
        ['name', 'type'],
      ),
    ],
  },
  PutAgentSpecializationRequest: strictRequest(
    {
      installationId: AGENTDB_ID,
      specializationKey: { type: 'string', pattern: '^[a-z][a-z0-9._-]{1,95}$' },
      moduleKey: { type: 'string', const: 'cogit.invoice.v1' },
      expectedVersion: { type: 'integer', minimum: 0, maximum: 999999999 },
      extensionFields: { type: 'array', maxItems: 32, items: ref('SpecializationExtensionField') },
    },
    ['installationId', 'specializationKey', 'moduleKey', 'expectedVersion', 'extensionFields'],
  ),
  LookupAgentSpecializationRequest: strictRequest({ installationId: AGENTDB_ID }, [
    'installationId',
  ]),
  AgentSpecializationContract: strictRequest(
    {
      schemaVersion: { type: 'integer', const: 1 },
      moduleKey: { type: 'string', const: 'cogit.invoice.v1' },
      specializationKey: NON_EMPTY_STRING(96),
      extensionFields: { type: 'array', maxItems: 32, items: ref('SpecializationExtensionField') },
    },
    ['schemaVersion', 'moduleKey', 'specializationKey', 'extensionFields'],
  ),
  AgentSpecializationResource: responseObject(
    {
      installationId: AGENTDB_ID,
      specializationVersionId: AGENTDB_ID,
      specializationKey: NON_EMPTY_STRING(96),
      moduleKey: NON_EMPTY_STRING(64),
      version: VERSION_INT,
      schemaName: { type: 'string', pattern: '^tenant_t_[0-9a-f]{32}$' },
      contentSha256: SHA256_SCHEMA,
      contract: ref('AgentSpecializationContract'),
    },
    [
      'installationId',
      'specializationVersionId',
      'version',
      'schemaName',
      'contentSha256',
      'contract',
    ],
  ),
};
export const INVOICE_DOMAIN_SCHEMAS: ContractSchemaRegistry = {
  InvoiceDomainFields: strictRequestOptional(
    {
      supplier: NON_EMPTY_STRING(256),
      invoiceNumber: NON_EMPTY_STRING(128),
      invoiceDate: { type: 'string', format: 'date', maxLength: 10 },
      dueDate: { type: 'string', format: 'date', maxLength: 10 },
      grossAmount: { type: 'string', pattern: '^(0|[1-9][0-9]{0,13})(\\.[0-9]{1,4})?$' },
      netAmount: { type: 'string', pattern: '^(0|[1-9][0-9]{0,13})(\\.[0-9]{1,4})?$' },
      taxAmount: { type: 'string', pattern: '^(0|[1-9][0-9]{0,13})(\\.[0-9]{1,4})?$' },
      currency: { type: 'string', pattern: '^[A-Z]{3}$' },
      vatId: NON_EMPTY_STRING(64),
      iban: NON_EMPTY_STRING(64),
      purchaseOrderReference: NON_EMPTY_STRING(128),
    },
    ['supplier', 'invoiceNumber', 'invoiceDate', 'grossAmount', 'currency'],
  ),
  PutInvoiceDocumentRequest: strictRequest(
    {
      generation: VERSION_INT,
      processingId: AGENTDB_ID,
      specializationVersionId: AGENTDB_ID,
      expectedVersion: { type: 'integer', minimum: 0, maximum: 999999999 },
      resultArtifactId: AGENTDB_ID,
      resultSha256: SHA256_SCHEMA,
      invoice: ref('InvoiceDomainFields'),
      status: { type: 'string', enum: ['interpreted', 'matched', 'review_required'] },
      extensions: {
        type: 'object',
        maxProperties: 32,
        additionalProperties: {
          anyOf: [
            { type: 'string', maxLength: 512 },
            { type: 'integer', minimum: -9007199254740991, maximum: 9007199254740991 },
            { type: 'boolean' },
          ],
        },
      },
    },
    [
      'generation',
      'processingId',
      'specializationVersionId',
      'expectedVersion',
      'resultArtifactId',
      'resultSha256',
      'invoice',
      'status',
      'extensions',
    ],
  ),
  VerifyInvoiceBookingRequest: strictRequest(
    {
      generation: VERSION_INT,
      expectedVersion: VERSION_INT,
      actionId: AGENTDB_ID,
      evidenceArtifactId: AGENTDB_ID,
      provider: { type: 'string', const: 'lexware' },
      organizationId: NON_EMPTY_STRING(128),
      accountId: NON_EMPTY_STRING(128),
      transactionId: NON_EMPTY_STRING(128),
      voucherId: NON_EMPTY_STRING(128),
      amount: { type: 'string', pattern: '^(0|[1-9][0-9]{0,13})(\\.[0-9]{1,4})?$' },
      currency: { type: 'string', pattern: '^[A-Z]{3}$' },
    },
    [
      'generation',
      'expectedVersion',
      'actionId',
      'evidenceArtifactId',
      'provider',
      'organizationId',
      'accountId',
      'transactionId',
      'voucherId',
      'amount',
      'currency',
    ],
  ),
  LookupInvoiceDocumentRequest: strictRequest(
    { installationId: AGENTDB_ID, contentSha256: SHA256_SCHEMA },
    ['installationId', 'contentSha256'],
  ),
  WorkerInvoiceLookupRequest: strictRequest({ generation: VERSION_INT, processingId: AGENTDB_ID }, [
    'generation',
    'processingId',
  ]),
  InvoiceBookingResource: responseObject({
    actionId: AGENTDB_ID,
    providerAttemptId: AGENTDB_ID,
    evidenceArtifactId: AGENTDB_ID,
    evidenceSha256: SHA256_SCHEMA,
    provider: NON_EMPTY_STRING(32),
    organizationId: NON_EMPTY_STRING(128),
    accountId: NON_EMPTY_STRING(128),
    transactionId: NON_EMPTY_STRING(128),
    voucherId: NON_EMPTY_STRING(128),
    amount: NON_EMPTY_STRING(32),
    currency: NON_EMPTY_STRING(3),
    verifiedAt: { type: 'string', format: 'date-time' },
  }),
  InvoiceDocumentResource: responseObject(
    {
      invoiceId: AGENTDB_ID,
      installationId: AGENTDB_ID,
      specializationVersionId: AGENTDB_ID,
      processingId: AGENTDB_ID,
      sourceArtifactId: AGENTDB_ID,
      contentSha256: SHA256_SCHEMA,
      resultArtifactId: AGENTDB_ID,
      resultSha256: SHA256_SCHEMA,
      status: { type: 'string', enum: ['interpreted', 'matched', 'review_required', 'booked'] },
      version: VERSION_INT,
      invoice: ref('InvoiceDomainFields'),
      extensions: { type: 'object', maxProperties: 32, additionalProperties: true },
      booking: ref('InvoiceBookingResource'),
    },
    [
      'invoiceId',
      'installationId',
      'specializationVersionId',
      'processingId',
      'status',
      'version',
      'invoice',
    ],
  ),
  WorkerInvoiceLookupResource: responseObject(
    { invoice: { oneOf: [ref('InvoiceDocumentResource'), { type: 'null' }] } },
    ['invoice'],
  ),
  InvoiceDocumentHistoryRequest: strictRequestOptional(
    {
      afterRevision: { type: 'integer', minimum: 0, maximum: 2147483647 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
    [],
  ),
  InvoiceDocumentHistoryResource: responseObject(
    {
      invoiceId: AGENTDB_ID,
      hasMore: { type: 'boolean' },
      nextAfterRevision: { type: ['integer', 'null'], minimum: 1, maximum: 2147483647 },
      observations: {
        type: 'array',
        maxItems: 100,
        items: responseObject({
          revision: VERSION_INT,
          specializationVersionId: AGENTDB_ID,
          resultArtifactId: AGENTDB_ID,
          resultSha256: SHA256_SCHEMA,
          attemptId: AGENTDB_ID,
          createdAt: { type: 'string', format: 'date-time' },
          fields: { type: 'object', maxProperties: 3, additionalProperties: true },
        }),
      },
    },
    ['invoiceId', 'observations', 'hasMore', 'nextAfterRevision'],
  ),
};
