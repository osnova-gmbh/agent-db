import { AGENTDB_ID, SHA256_SCHEMA, NON_EMPTY_STRING, VERSION_INT } from './primitives.js';
import {
  strictRequest,
  responseObject,
  ref,
  type ContractSchemaRegistry,
  type JsonSchema,
} from './types.js';
const BOOL: JsonSchema = { type: 'boolean' };
const CAS: JsonSchema = { type: 'integer', minimum: 0, maximum: 2147483647 };
const POINT: JsonSchema = {
  type: 'string',
  pattern: '^[a-z][a-z0-9._-]{1,95}$',
  minLength: 2,
  maxLength: 96,
};
const PARAMETERS: JsonSchema = { type: 'object', maxProperties: 128, additionalProperties: true };
const POLICY = responseObject(
  {
    bindingId: AGENTDB_ID,
    bindingVersion: VERSION_INT,
    policyKey: NON_EMPTY_STRING(128),
    policyVersionId: AGENTDB_ID,
    enforcementPoint: POINT,
    evaluatorKey: NON_EMPTY_STRING(128),
    evaluatorVersion: VERSION_INT,
    parameters: PARAMETERS,
    required: BOOL,
  },
  [
    'bindingId',
    'bindingVersion',
    'policyKey',
    'policyVersionId',
    'enforcementPoint',
    'evaluatorKey',
    'evaluatorVersion',
    'parameters',
    'required',
  ],
);
const EVALUATION = responseObject(
  {
    evaluationId: AGENTDB_ID,
    bindingId: AGENTDB_ID,
    policyVersionId: AGENTDB_ID,
    evaluatorKey: NON_EMPTY_STRING(128),
    evaluatorVersion: VERSION_INT,
    outcome: { type: 'string', enum: ['allowed', 'denied', 'not_applicable'] },
    reasonCode: NON_EMPTY_STRING(128),
  },
  [
    'evaluationId',
    'bindingId',
    'policyVersionId',
    'evaluatorKey',
    'evaluatorVersion',
    'outcome',
    'reasonCode',
  ],
);
export const GOVERNANCE_SCHEMAS: ContractSchemaRegistry = {
  PutAgentSettingsRequest: strictRequest(
    {
      installationId: AGENTDB_ID,
      settingsKey: NON_EMPTY_STRING(128),
      schemaKey: POINT,
      expectedVersion: CAS,
      values: PARAMETERS,
    },
    ['installationId', 'settingsKey', 'schemaKey', 'expectedVersion', 'values'],
  ),
  LookupAgentSettingsRequest: strictRequest(
    { installationId: AGENTDB_ID, settingsKey: NON_EMPTY_STRING(128) },
    ['installationId', 'settingsKey'],
  ),
  AgentSettingsResource: responseObject(
    {
      tenantId: AGENTDB_ID,
      installationId: AGENTDB_ID,
      settingsKey: NON_EMPTY_STRING(128),
      schemaKey: NON_EMPTY_STRING(128),
      settingsVersionId: AGENTDB_ID,
      version: VERSION_INT,
      values: PARAMETERS,
      contentSha256: SHA256_SCHEMA,
      actorPrincipalId: AGENTDB_ID,
      createdAt: { type: 'string', format: 'date-time' },
    },
    [
      'tenantId',
      'installationId',
      'settingsKey',
      'schemaKey',
      'settingsVersionId',
      'version',
      'values',
      'contentSha256',
    ],
  ),
  CreateGovernanceSnapshotRequest: strictRequest(
    {
      installationId: AGENTDB_ID,
      settingsKey: NON_EMPTY_STRING(128),
      expectedSettingsVersion: VERSION_INT,
    },
    ['installationId', 'settingsKey', 'expectedSettingsVersion'],
  ),
  GovernanceSnapshotResource: responseObject(
    {
      snapshotId: AGENTDB_ID,
      settings: ref('AgentSettingsResource'),
      policies: { type: 'array', maxItems: 64, items: POLICY },
      contentSha256: SHA256_SCHEMA,
      createdAt: { type: 'string', format: 'date-time' },
      governed: BOOL,
    },
    ['snapshotId', 'settings', 'policies', 'contentSha256'],
  ),
  ActionGovernanceSnapshotResource: {
    oneOf: [
      ref('GovernanceSnapshotResource'),
      responseObject({ governed: { type: 'boolean', enum: [false] } }, ['governed']),
    ],
  },
  PublishPolicyRequest: strictRequest(
    {
      installationId: AGENTDB_ID,
      policyKey: NON_EMPTY_STRING(128),
      evaluatorKey: POINT,
      evaluatorVersion: VERSION_INT,
      enforcementPoint: POINT,
      parameters: PARAMETERS,
    },
    [
      'installationId',
      'policyKey',
      'evaluatorKey',
      'evaluatorVersion',
      'enforcementPoint',
      'parameters',
    ],
  ),
  PolicyVersionResource: responseObject(
    {
      policyId: AGENTDB_ID,
      policyKey: NON_EMPTY_STRING(128),
      policyVersionId: AGENTDB_ID,
      version: VERSION_INT,
      evaluatorKey: NON_EMPTY_STRING(128),
      evaluatorVersion: VERSION_INT,
      enforcementPoint: POINT,
      parameters: PARAMETERS,
      contentSha256: SHA256_SCHEMA,
    },
    [
      'policyId',
      'policyKey',
      'policyVersionId',
      'version',
      'evaluatorKey',
      'evaluatorVersion',
      'enforcementPoint',
      'parameters',
      'contentSha256',
    ],
  ),
  BindPolicyRequest: strictRequest(
    {
      installationId: AGENTDB_ID,
      policyVersionId: AGENTDB_ID,
      expectedVersion: CAS,
      required: BOOL,
      active: BOOL,
    },
    ['installationId', 'policyVersionId', 'expectedVersion', 'required', 'active'],
  ),
  PolicyBindingResource: responseObject(
    {
      installationId: AGENTDB_ID,
      bindingId: AGENTDB_ID,
      policyVersionId: AGENTDB_ID,
      version: VERSION_INT,
      required: BOOL,
      active: BOOL,
    },
    ['installationId', 'bindingId', 'policyVersionId', 'version', 'required', 'active'],
  ),
  EvaluateGovernanceRequest: strictRequest(
    {
      generation: VERSION_INT,
      enforcementPoint: POINT,
      inputArtifactId: AGENTDB_ID,
      inputSha256: SHA256_SCHEMA,
      evidenceArtifactId: AGENTDB_ID,
      evidenceSha256: SHA256_SCHEMA,
      facts: PARAMETERS,
    },
    [
      'generation',
      'enforcementPoint',
      'inputArtifactId',
      'inputSha256',
      'evidenceArtifactId',
      'evidenceSha256',
      'facts',
    ],
  ),
  GovernanceEvaluationResource: responseObject(
    {
      snapshotId: AGENTDB_ID,
      enforcementPoint: POINT,
      inputSha256: SHA256_SCHEMA,
      evaluations: { type: 'array', maxItems: 64, items: EVALUATION },
    },
    ['snapshotId', 'enforcementPoint', 'inputSha256', 'evaluations'],
  ),
  GovernanceCoverageRequest: strictRequest(
    { generation: VERSION_INT, enforcementPoint: POINT, inputSha256: SHA256_SCHEMA },
    ['generation', 'enforcementPoint', 'inputSha256'],
  ),
  GovernanceCoverageResource: responseObject(
    {
      snapshotId: AGENTDB_ID,
      enforcementPoint: POINT,
      inputSha256: SHA256_SCHEMA,
      complete: BOOL,
      allowed: BOOL,
      missingBindingIds: { type: 'array', items: AGENTDB_ID, maxItems: 64 },
      deniedBindingIds: { type: 'array', items: AGENTDB_ID, maxItems: 64 },
      unknownBindingIds: { type: 'array', items: AGENTDB_ID, maxItems: 64 },
      policies: {
        type: 'array',
        maxItems: 64,
        items: responseObject(
          {
            bindingId: AGENTDB_ID,
            policyVersionId: AGENTDB_ID,
            required: BOOL,
            outcome: NON_EMPTY_STRING(128),
            reasonCode: { type: ['string', 'null'], maxLength: 128 },
            evaluationId: { type: ['string', 'null'], format: 'uuid' },
          },
          ['bindingId', 'policyVersionId', 'required', 'outcome'],
        ),
      },
    },
    [
      'snapshotId',
      'enforcementPoint',
      'inputSha256',
      'complete',
      'allowed',
      'missingBindingIds',
      'deniedBindingIds',
      'unknownBindingIds',
      'policies',
    ],
  ),
};
