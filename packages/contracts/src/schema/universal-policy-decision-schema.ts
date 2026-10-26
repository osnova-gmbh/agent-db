import { AGENTDB_ID, SHA256_SCHEMA, NON_EMPTY_STRING } from './primitives.js';
import { responseObject, type JsonSchema } from './types.js';
const VERSION: JsonSchema = { type: 'string', enum: ['universal-policy.v1'] };
const NULL_ID: JsonSchema = { type: ['string', 'null'], format: 'uuid' };
const TIME: JsonSchema = { type: 'string', format: 'date-time' };
const NULL_TIME: JsonSchema = { type: ['string', 'null'], format: 'date-time' };
const NULL_SHA: JsonSchema = { type: ['string', 'null'], pattern: '^[0-9a-f]{64}$' };
const SCOPE: JsonSchema = {
  type: 'string',
  enum: ['platform', 'organization', 'agent', 'agent_user'],
};
const OUTCOME: JsonSchema = { type: 'string', enum: ['allow', 'deny', 'review', 'unavailable'] };
const EVALUATOR: JsonSchema = {
  type: 'string',
  enum: ['deny.v1', 'required_capability.v1', 'required_review.v1', 'semantic.v1'],
};
const REQUIREMENT = responseObject(
  {
    bindingId: AGENTDB_ID,
    policyId: AGENTDB_ID,
    policyVersionId: AGENTDB_ID,
    scope: SCOPE,
    evaluatorKey: EVALUATOR,
    evaluatorVersion: { type: 'integer', enum: [1] },
    criteriaSha256: NULL_SHA,
  },
  [
    'bindingId',
    'policyId',
    'policyVersionId',
    'scope',
    'evaluatorKey',
    'evaluatorVersion',
    'criteriaSha256',
  ],
);
const EVALUATION = responseObject(
  {
    bindingId: AGENTDB_ID,
    policyVersionId: AGENTDB_ID,
    evaluationId: AGENTDB_ID,
    outcome: { type: 'string', enum: ['pass', 'deny', 'review', 'unavailable'] },
    evidenceId: NULL_ID,
    observedAt: TIME,
    expiresAt: NULL_TIME,
  },
  [
    'bindingId',
    'policyVersionId',
    'evaluationId',
    'outcome',
    'evidenceId',
    'observedAt',
    'expiresAt',
  ],
);
const SUBJECT = responseObject(
  {
    actionId: AGENTDB_ID,
    tenantId: AGENTDB_ID,
    actorPrincipalId: AGENTDB_ID,
    agentId: NULL_ID,
    representedUserPrincipalId: NULL_ID,
    installationId: NULL_ID,
    action: { type: 'string', enum: ['invoice.approve'] },
    operationKey: SHA256_SCHEMA,
    target: responseObject(
      { kind: { type: 'string', enum: ['action'] }, id: AGENTDB_ID, version: NON_EMPTY_STRING(32) },
      ['kind', 'id', 'version'],
    ),
    payloadSha256: SHA256_SCHEMA,
  },
  [
    'actionId',
    'tenantId',
    'actorPrincipalId',
    'agentId',
    'representedUserPrincipalId',
    'installationId',
    'action',
    'operationKey',
    'target',
    'payloadSha256',
  ],
);
export const universalPolicyDecisionSchema = responseObject(
  {
    contractVersion: VERSION,
    operationId: AGENTDB_ID,
    decisionId: AGENTDB_ID,
    outcome: OUTCOME,
    applicability: { type: 'string', enum: ['policies', 'no_applicable_policy'] },
    subject: SUBJECT,
    policySet: responseObject(
      {
        revision: SHA256_SCHEMA,
        sha256: SHA256_SCHEMA,
        requirements: { type: 'array', items: REQUIREMENT, maxItems: 1024 },
      },
      ['revision', 'sha256', 'requirements'],
    ),
    factsRevision: SHA256_SCHEMA,
    evaluations: { type: 'array', items: EVALUATION, maxItems: 1024 },
    reviews: {
      type: 'array',
      maxItems: 1024,
      items: responseObject(
        {
          requirementKey: NON_EMPTY_STRING(128),
          policyVersionId: AGENTDB_ID,
          decisionId: NULL_ID,
          status: { type: 'string', enum: ['pending', 'approved', 'rejected', 'expired'] },
        },
        ['requirementKey', 'policyVersionId', 'decisionId', 'status'],
      ),
    },
    evaluatedAt: TIME,
    expiresAt: NULL_TIME,
  },
  [
    'contractVersion',
    'operationId',
    'decisionId',
    'outcome',
    'applicability',
    'subject',
    'policySet',
    'factsRevision',
    'evaluations',
    'reviews',
    'evaluatedAt',
    'expiresAt',
  ],
);
