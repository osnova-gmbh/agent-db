import { AGENTDB_ID, NON_EMPTY_STRING, SHA256_SCHEMA, VERSION_INT } from './primitives.js';
import { ref, responseObject, strictRequest, type ContractSchemaRegistry } from './types.js';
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
      moduleKey: {
        type: 'string',
        pattern: '^[a-z][a-z0-9._-]{1,95}$',
        minLength: 2,
        maxLength: 96,
      },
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
      moduleKey: {
        type: 'string',
        pattern: '^[a-z][a-z0-9._-]{1,95}$',
        minLength: 2,
        maxLength: 96,
      },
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
