import { AGENTDB_ID, SHA256_SCHEMA } from './primitives.js';
import {
  strictRequest,
  responseObject,
  type ContractSchemaRegistry,
  type JsonSchema,
} from './types.js';
const KEY: JsonSchema = {
  type: 'string',
  pattern: '^[a-z][a-z0-9._-]{1,95}$',
  minLength: 2,
  maxLength: 96,
};
const VERSION: JsonSchema = {
  type: 'string',
  pattern: '^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)$',
  maxLength: 32,
};
const JSON_OBJECT: JsonSchema = { type: 'object', additionalProperties: true, maxProperties: 128 };
const SEMANTIC_CONTRACT: JsonSchema = responseObject(
  {
    formatVersion: { type: 'integer', enum: [1] },
    source: responseObject({ modelKey: KEY, modelVersion: VERSION, sha256: SHA256_SCHEMA }, [
      'modelKey',
      'modelVersion',
      'sha256',
    ]),
    constraints: {
      type: 'array',
      maxItems: 128,
      items: responseObject(
        {
          id: KEY,
          kind: {
            type: 'string',
            enum: [
              'enum',
              'nullability',
              'required',
              'bound',
              'arithmetic',
              'date',
              'pattern',
              'cross_field',
            ],
          },
          sourcePointer: { type: 'string', maxLength: 512 },
        },
        ['id', 'kind', 'sourcePointer'],
      ),
    },
    structural: {
      type: 'array',
      maxItems: 128,
      description:
        'Structural witness objects are closed and verified against package assertions at installation. Their expected value is a JSON scalar or bounded array.',
      items: JSON_OBJECT,
    },
    omissions: {
      type: 'array',
      maxItems: 128,
      items: responseObject(
        {
          constraintId: KEY,
          reason: { type: 'string', enum: ['runtime_rule', 'validation_query'] },
          enforcementExportKey: KEY,
          ruleId: KEY,
        },
        ['constraintId', 'reason', 'enforcementExportKey', 'ruleId'],
      ),
    },
    validationQuery: responseObject({ exportKey: KEY }, ['exportKey']),
  },
  ['formatVersion', 'source', 'constraints', 'structural', 'omissions'],
);
export const MODULE_SCHEMAS: ContractSchemaRegistry = {
  ModuleInput: JSON_OBJECT,
  ModuleEnvelopeRequest: strictRequest(
    {
      generation: { type: 'integer', minimum: 1, maximum: 2147483647 },
      executionId: AGENTDB_ID,
      moduleVersion: VERSION,
      artifactSha256: SHA256_SCHEMA,
      exportVersion: VERSION,
      contractId: KEY,
      input: JSON_OBJECT,
      workerRequestId: { type: 'string', minLength: 1, maxLength: 256 },
    },
    [
      'generation',
      'executionId',
      'moduleVersion',
      'artifactSha256',
      'exportVersion',
      'contractId',
      'input',
    ],
  ),
  TenantModuleQueryRequest: strictRequest(
    {
      moduleVersion: VERSION,
      artifactSha256: SHA256_SCHEMA,
      exportVersion: VERSION,
      contractId: KEY,
      input: JSON_OBJECT,
    },
    ['input'],
  ),
  ModuleResult: {
    ...JSON_OBJECT,
    description:
      'Tenant command replay requires an unchanged request and exact stored module version, artifact SHA256, export version and contract ID after current authority checks. Changed input returns idempotency_conflict; changed immutable pins return version_conflict (HTTP 409). The original receipt and effect are preserved.',
  },
  ModuleCatalog: responseObject(
    {
      formatVersion: { type: 'integer', enum: [1] },
      resources: { type: 'array', maxItems: 64, items: JSON_OBJECT },
      packageContracts: {
        type: 'array',
        maxItems: 128,
        items: responseObject(
          {
            moduleKey: KEY,
            moduleVersion: VERSION,
            artifactSha256: SHA256_SCHEMA,
            contractKind: { type: 'string', enum: ['package_semantic_v1'] },
            structuralDialect: { type: 'string', enum: ['agentdb-assertion-v1'] },
            semanticContract: SEMANTIC_CONTRACT,
          },
          [
            'moduleKey',
            'moduleVersion',
            'artifactSha256',
            'contractKind',
            'structuralDialect',
            'semanticContract',
          ],
        ),
      },
    },
    ['formatVersion', 'resources', 'packageContracts'],
  ),
  ModuleDependencies: responseObject(
    {
      agentVersionId: AGENTDB_ID,
      runId: AGENTDB_ID,
      installationId: AGENTDB_ID,
      databasePackages: { type: 'array', maxItems: 64, items: JSON_OBJECT },
    },
    ['agentVersionId', 'runId', 'installationId', 'databasePackages'],
  ),
  ModuleReadiness: responseObject(
    {
      ready: { type: 'boolean' },
      installationId: AGENTDB_ID,
      agentVersionId: AGENTDB_ID,
      deploymentId: AGENTDB_ID,
      poolId: AGENTDB_ID,
      cohortStatus: { type: 'string', enum: ['active', 'retained'] },
      runtimeContinuationFormats: {
        type: 'array',
        minItems: 1,
        maxItems: 2,
        uniqueItems: true,
        items: {
          type: 'string',
          enum: ['cogit.runtime.continuation.v1', 'cogit.runtime.continuation.v2'],
        },
      },
      databasePackages: { type: 'array', maxItems: 64, items: JSON_OBJECT },
      failures: {
        type: 'array',
        maxItems: 128,
        items: responseObject(
          {
            moduleKey: KEY,
            code: { type: 'string', maxLength: 96 },
            message: { type: 'string', maxLength: 256 },
          },
          ['moduleKey', 'code', 'message'],
        ),
      },
    },
    [
      'ready',
      'installationId',
      'agentVersionId',
      'deploymentId',
      'poolId',
      'cohortStatus',
      'databasePackages',
      'failures',
    ],
  ),
  ModuleSettingsRequest: strictRequest(
    {
      expectedRevision: { type: 'integer', minimum: 0, maximum: 2147483647 },
      installationId: AGENTDB_ID,
      values: JSON_OBJECT,
    },
    ['expectedRevision', 'values'],
  ),
};
