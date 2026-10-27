import { universalPolicyDecisionSchema } from './universal-policy-decision-schema.js';
export { universalPolicyDecisionSchema } from './universal-policy-decision-schema.js';
import { AGENTDB_ID, SHA256_SCHEMA, NON_EMPTY_STRING } from './primitives.js';
import { strictRequest, responseObject, type JsonSchema } from './types.js';
import {
  universalPolicyReviewRequestSchema,
  universalPolicyReviewResourceSchema,
} from './universal-policy-review-schemas.js';
export { universalPolicyReviewRequestSchema } from './universal-policy-review-schemas.js';

const VERSION: JsonSchema = { type: 'string', enum: ['universal-policy.v1'] };
const KEY: JsonSchema = { type: 'string', pattern: '^[a-z][a-z0-9._-]{1,95}$', maxLength: 96 };
const NULL_ID: JsonSchema = { type: ['string', 'null'], format: 'uuid' };
const TIME: JsonSchema = { type: 'string', format: 'date-time' };
const SCOPE: JsonSchema = {
  type: 'string',
  enum: ['platform', 'organization', 'agent', 'agent_user'],
};
const EVALUATOR: JsonSchema = {
  type: 'string',
  enum: ['deny.v1', 'required_capability.v1', 'required_review.v1', 'semantic.v1'],
};
const PARAMETERS: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    capability: KEY,
    reviewerPrincipalId: AGENTDB_ID,
    producerPrincipalId: AGENTDB_ID,
    modelId: NON_EMPTY_STRING(128),
    modelVersion: NON_EMPTY_STRING(128),
    question: NON_EMPTY_STRING(4096),
    criteriaSha256: SHA256_SCHEMA,
    labels: { type: 'array', items: KEY, minItems: 2, maxItems: 32, uniqueItems: true },
    outcomes: {
      type: 'array',
      items: { type: 'string', enum: ['pass', 'deny', 'review'] },
      minItems: 2,
      maxItems: 32,
    },
    minimumProbability: { type: 'number', minimum: 0, maximum: 1 },
    maxAgeSeconds: { type: 'integer', minimum: 1, maximum: 31536000 },
    deadlineSeconds: { type: 'integer', minimum: 1, maximum: 2592000 },
  },
};
export const universalPolicyEvaluationRequestSchema = strictRequest(
  { contractVersion: VERSION, actionId: AGENTDB_ID },
  ['contractVersion', 'actionId'],
);
export const universalPolicyPublishRequestSchema = strictRequest(
  {
    contractVersion: VERSION,
    scope: { type: 'string', enum: ['platform', 'organization'] },
    policyKey: KEY,
    evaluatorKey: EVALUATOR,
    parameters: PARAMETERS,
  },
  ['contractVersion', 'scope', 'policyKey', 'evaluatorKey', 'parameters'],
);
export const universalPolicyBindRequestSchema = strictRequest(
  {
    contractVersion: VERSION,
    scope: SCOPE,
    policyVersionId: AGENTDB_ID,
    agentId: NULL_ID,
    representedUserPrincipalId: NULL_ID,
    expectedVersion: { type: 'integer', minimum: 0, maximum: 2147483646 },
    active: { type: 'boolean' },
  },
  [
    'contractVersion',
    'scope',
    'policyVersionId',
    'agentId',
    'representedUserPrincipalId',
    'expectedVersion',
    'active',
  ],
);
export const universalPolicyEvidenceRequestSchema = strictRequest(
  {
    contractVersion: VERSION,
    actionId: AGENTDB_ID,
    policyVersionId: AGENTDB_ID,
    criteriaSha256: SHA256_SCHEMA,
    modelId: NON_EMPTY_STRING(128),
    modelVersion: NON_EMPTY_STRING(128),
    inputSha256: SHA256_SCHEMA,
    factsRevision: SHA256_SCHEMA,
    labels: { type: 'array', items: KEY, minItems: 2, maxItems: 32, uniqueItems: true },
    probabilities: {
      type: 'array',
      items: { type: 'number', minimum: 0, maximum: 1 },
      minItems: 2,
      maxItems: 32,
    },
    confidence: { type: ['number', 'null'], minimum: 0, maximum: 1 },
    observedAt: TIME,
    expiresAt: TIME,
  },
  [
    'contractVersion',
    'actionId',
    'policyVersionId',
    'criteriaSha256',
    'modelId',
    'modelVersion',
    'inputSha256',
    'factsRevision',
    'labels',
    'probabilities',
    'confidence',
    'observedAt',
    'expiresAt',
  ],
);
export const universalPolicyDelegationRequestSchema = strictRequest(
  {
    contractVersion: VERSION,
    executionId: AGENTDB_ID,
    representedUserPrincipalId: AGENTDB_ID,
    expiresAt: TIME,
    active: { type: 'boolean' },
    expectedVersion: { type: 'integer', minimum: 0, maximum: 2147483646 },
  },
  [
    'contractVersion',
    'executionId',
    'representedUserPrincipalId',
    'expiresAt',
    'active',
    'expectedVersion',
  ],
);
export const universalPolicyTargetRequestSchema = strictRequest(
  {
    contractVersion: VERSION,
    actionId: AGENTDB_ID,
    businessKey: NON_EMPTY_STRING(256),
    targetVersion: NON_EMPTY_STRING(128),
    payloadSha256: SHA256_SCHEMA,
  },
  ['contractVersion', 'actionId', 'businessKey', 'targetVersion', 'payloadSha256'],
);

export const UNIVERSAL_POLICY_SCHEMAS = {
  UniversalPolicyReviewRequest: universalPolicyReviewRequestSchema,
  UniversalPolicyReviewResource: universalPolicyReviewResourceSchema,
  EvaluateUniversalPolicyRequest: universalPolicyEvaluationRequestSchema,
  PublishUniversalPolicyRequest: universalPolicyPublishRequestSchema,
  BindUniversalPolicyRequest: universalPolicyBindRequestSchema,
  UniversalPolicyEvidenceRequest: universalPolicyEvidenceRequestSchema,
  UniversalPolicyDelegationRequest: universalPolicyDelegationRequestSchema,
  UniversalPolicyTargetRequest: universalPolicyTargetRequestSchema,
  UniversalPolicyDecision: universalPolicyDecisionSchema,
  UniversalPolicyVersionResource: responseObject(
    {
      contractVersion: VERSION,
      policyId: AGENTDB_ID,
      policyVersionId: AGENTDB_ID,
      policyKey: KEY,
      version: { type: 'integer', minimum: 1 },
      evaluatorKey: EVALUATOR,
      contentSha256: SHA256_SCHEMA,
    },
    [
      'contractVersion',
      'policyId',
      'policyVersionId',
      'policyKey',
      'version',
      'evaluatorKey',
      'contentSha256',
    ],
  ),
  UniversalPolicyBindingResource: responseObject(
    {
      contractVersion: VERSION,
      bindingId: AGENTDB_ID,
      policyVersionId: AGENTDB_ID,
      version: { type: 'integer', minimum: 1 },
      scope: SCOPE,
      active: { type: 'boolean' },
    },
    ['contractVersion', 'bindingId', 'policyVersionId', 'version', 'scope', 'active'],
  ),
  UniversalPolicyEvidenceResource: responseObject(
    {
      contractVersion: VERSION,
      evidenceId: AGENTDB_ID,
      actionId: AGENTDB_ID,
      policyVersionId: AGENTDB_ID,
      observedAt: TIME,
      expiresAt: TIME,
    },
    ['contractVersion', 'evidenceId', 'actionId', 'policyVersionId', 'observedAt', 'expiresAt'],
  ),
  UniversalPolicyDelegationResource: responseObject(
    {
      contractVersion: VERSION,
      executionId: AGENTDB_ID,
      representedUserPrincipalId: AGENTDB_ID,
      agentId: AGENTDB_ID,
      version: { type: 'integer', minimum: 1 },
      active: { type: 'boolean' },
      expiresAt: TIME,
    },
    [
      'contractVersion',
      'executionId',
      'representedUserPrincipalId',
      'agentId',
      'version',
      'active',
      'expiresAt',
    ],
  ),
  UniversalPolicyTargetResource: responseObject(
    {
      contractVersion: VERSION,
      actionId: AGENTDB_ID,
      operationKey: SHA256_SCHEMA,
      targetVersion: NON_EMPTY_STRING(128),
      payloadSha256: SHA256_SCHEMA,
    },
    ['contractVersion', 'actionId', 'operationKey', 'targetVersion', 'payloadSha256'],
  ),
};
