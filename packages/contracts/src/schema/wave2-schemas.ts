import { AGENTDB_ID, ISO_TIMESTAMP, NON_EMPTY_STRING } from './primitives.js';
import { responseObject, strictRequest, strictRequestOptional } from './types.js';
import type { ContractSchemaRegistry, JsonSchema } from './types.js';

/** Free-form bounded JSON object validated by the shared parsers. */
const OPEN_OBJECT: JsonSchema = { type: 'object', additionalProperties: true, maxProperties: 256 };
const NULLABLE_STRING: JsonSchema = { oneOf: [NON_EMPTY_STRING(256), { enum: [null] }] };
/** Bounded free-form decision answer (string, bounded number, boolean or small object). */
const ANSWER: JsonSchema = {
  oneOf: [
    { type: 'string', maxLength: 65536 },
    { type: 'number', minimum: -1e15, maximum: 1e15 },
    { type: 'boolean' },
    OPEN_OBJECT,
  ],
};
const ID_LIST: JsonSchema = { type: 'array', maxItems: 64, items: AGENTDB_ID };
const DIGEST: JsonSchema = { type: 'string', pattern: '^sha256:[0-9a-f]{64}$' };
const HEX64: JsonSchema = { type: 'string', pattern: '^[0-9a-f]{64}$' };
const HOOK_FINGERPRINT: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    agentVersionId: NON_EMPTY_STRING(256),
    modelId: NON_EMPTY_STRING(256),
    promptDigest: NON_EMPTY_STRING(256),
  },
};
const GATE_OUTCOME: JsonSchema = {
  type: 'string',
  enum: ['deny', 'require_review', 'require_decision', 'decide_and_report', 'allow'],
};
const RULE_EFFECT: JsonSchema = {
  type: 'string',
  enum: ['deny', 'require_review', 'require_decision', 'decide_and_report', 'allow', 'signal'],
};
/** Four-eyes state of a rule change (versions publish, bindings are approved). */
const CHANGE_STATE: JsonSchema = {
  type: 'string',
  enum: ['pending_approval', 'published', 'approved', 'rejected', 'retired'],
};
const SCOPE_LEVEL: JsonSchema = {
  type: 'string',
  enum: ['system', 'tenant', 'agent_group', 'agent', 'agent_user'],
};
const SIGNAL_RECEIPT: JsonSchema = responseObject(
  {
    signalId: AGENTDB_ID,
    typeKey: NON_EMPTY_STRING(128),
    ruleId: NULLABLE_STRING,
    sourceIdentity: NON_EMPTY_STRING(256),
    deduplicated: { type: 'boolean' },
  },
  ['signalId', 'typeKey', 'sourceIdentity', 'deduplicated'],
);

/** Mirrors GOVERNANCE_ENFORCEMENT_POINT and core.governance_enforcement_points_valid. */
const ENFORCEMENT_POINT: JsonSchema = {
  type: 'string',
  minLength: 1,
  maxLength: 160,
  pattern:
    '^(?:action\\.[a-z0-9][a-z0-9_-]*\\.[a-z0-9][a-z0-9_.-]*|tool\\.[a-z0-9][a-z0-9_.-]*|llm\\.call|agent\\.run|checkpoint(?:\\.[a-z0-9][a-z0-9_.-]*)?)$',
};

const HOOK_REQUEST_PROPERTIES: Record<string, JsonSchema> = {
  requestId: NON_EMPTY_STRING(128),
  enforcementPoint: ENFORCEMENT_POINT,
  subjectId: AGENTDB_ID,
  agentId: AGENTDB_ID,
  userId: AGENTDB_ID,
  groupIds: ID_LIST,
  facts: OPEN_OBJECT,
  fingerprint: HOOK_FINGERPRINT,
  reservationRequestId: NON_EMPTY_STRING(128),
  usage: {
    type: 'object',
    additionalProperties: false,
    properties: {
      currency: { type: 'string', enum: ['EUR', 'USD'] },
      tokens: { type: 'integer', minimum: 0 },
      costMicros: { type: 'integer', minimum: 0 },
      actualTokens: { type: 'integer', minimum: 0 },
      actualCostMicros: { type: 'integer', minimum: 0 },
    },
  },
};

export const WAVE2_SCHEMAS: ContractSchemaRegistry = {
  ApplyTenantModuleRequest: strictRequestOptional(
    {
      moduleKey: NON_EMPTY_STRING(96),
      version: NON_EMPTY_STRING(64),
      sql: { type: 'string', minLength: 1, maxLength: 1048576 },
      maxSchema: { type: 'string', enum: ['closed', 'open'] },
      installationIds: ID_LIST,
    },
    ['moduleKey', 'version', 'sql'],
  ),
  ApplyTenantModuleResponse: responseObject(
    {
      status: { type: 'string', enum: ['applied', 'unchanged'] },
      moduleKey: NON_EMPTY_STRING(96),
      version: NON_EMPTY_STRING(64),
      schemaName: NON_EMPTY_STRING(128),
      revision: { type: 'integer', minimum: 0 },
      artifactSha256: HEX64,
      grantedCapability: NON_EMPTY_STRING(128),
      grantedPrincipalIds: ID_LIST,
    },
    ['status', 'moduleKey', 'version', 'schemaName', 'revision', 'artifactSha256'],
  ),
  TenantModuleSummary: responseObject(
    {
      moduleKey: NON_EMPTY_STRING(96),
      version: NON_EMPTY_STRING(64),
      schemaName: NON_EMPTY_STRING(128),
      artifactSha256: HEX64,
      status: NON_EMPTY_STRING(32),
      maxSchema: NON_EMPTY_STRING(16),
      revision: { type: 'integer', minimum: 0 },
    },
    ['moduleKey', 'version', 'schemaName', 'status', 'revision'],
  ),
  ListTenantModulesResponse: responseObject(
    {
      modules: {
        type: 'array',
        maxItems: 1024,
        items: { $ref: '#/components/schemas/TenantModuleSummary' },
      },
    },
    ['modules'],
  ),
  PublishModelPriceRequest: strictRequest(
    {
      priceVersion: NON_EMPTY_STRING(128),
      currency: { type: 'string', enum: ['EUR', 'USD'] },
      rates: {
        type: 'object',
        maxProperties: 256,
        additionalProperties: {
          type: 'object',
          additionalProperties: false,
          properties: {
            inputPerMillionTokens: NON_EMPTY_STRING(32),
            outputPerMillionTokens: NON_EMPTY_STRING(32),
            cachedInputPerMillionTokens: NON_EMPTY_STRING(32),
          },
          required: ['inputPerMillionTokens', 'outputPerMillionTokens'],
        },
      },
      reviewedBy: NON_EMPTY_STRING(128),
    },
    ['priceVersion', 'currency', 'rates', 'reviewedBy'],
  ),
  PublishModelPriceResponse: responseObject(
    {
      priceVersion: NON_EMPTY_STRING(128),
      currency: { type: 'string', enum: ['EUR', 'USD'] },
      contentSha256: HEX64,
      reviewedBy: NON_EMPTY_STRING(128),
      reviewedAt: ISO_TIMESTAMP,
      deduplicated: { type: 'boolean' },
    },
    ['priceVersion', 'currency', 'contentSha256', 'deduplicated'],
  ),
  SucceedInstallationRequest: strictRequestOptional(
    {
      semanticVersion: NON_EMPTY_STRING(64),
      artifactDigest: HEX64,
      manifestSha256: HEX64,
      policySetDigest: DIGEST,
      hookSpecDigest: DIGEST,
      modelId: NON_EMPTY_STRING(128),
      promptDigest: DIGEST,
      workerTokens: {
        type: 'array',
        maxItems: 1024,
        items: strictRequest({ workerName: NON_EMPTY_STRING(128), tokenSha256: HEX64 }, [
          'workerName',
          'tokenSha256',
        ]),
      },
      principalId: AGENTDB_ID,
    },
    [
      'semanticVersion',
      'policySetDigest',
      'hookSpecDigest',
      'modelId',
      'promptDigest',
      'workerTokens',
    ],
  ),
  InstallationSuccessorResponse: responseObject(
    {
      predecessorInstallationId: AGENTDB_ID,
      installationId: AGENTDB_ID,
      definitionId: AGENTDB_ID,
      versionId: AGENTDB_ID,
      queueName: NON_EMPTY_STRING(128),
      deploymentId: AGENTDB_ID,
      configFingerprint: OPEN_OBJECT,
      rotatedWorkers: { type: 'array', maxItems: 1024, items: NON_EMPTY_STRING(128) },
      handedOffProcessingItems: { type: 'integer', minimum: 0 },
      carriedGrants: { type: 'integer', minimum: 0 },
      carriedBudgetCounters: { type: 'integer', minimum: 0 },
      predecessorLifecycle: { type: 'string', enum: ['draining', 'retired'] },
    },
    ['predecessorInstallationId', 'installationId', 'configFingerprint', 'predecessorLifecycle'],
  ),
  GovernanceHookRequest: strictRequestOptional(HOOK_REQUEST_PROPERTIES, ['requestId']),
  GovernanceHookResult: responseObject(
    {
      hook: {
        type: 'string',
        enum: ['pre-agent', 'post-agent', 'pre-llm', 'post-llm', 'pre-tool', 'post-tool'],
      },
      requestId: NON_EMPTY_STRING(128),
      outcome: GATE_OUTCOME,
      winningRuleId: NULLABLE_STRING,
      winningScope: { oneOf: [SCOPE_LEVEL, { enum: [null] }] },
      reason: {
        oneOf: [{ enum: ['budget_exceeded', 'cost_unbounded', 'coverage_gap'] }, { enum: [null] }],
      },
      matchedRules: {
        type: 'array',
        maxItems: 1024,
        items: responseObject(
          {
            ruleId: NON_EMPTY_STRING(128),
            scopeLevel: SCOPE_LEVEL,
            status: { type: 'string', enum: ['trial', 'active', 'retired'] },
            effect: RULE_EFFECT,
            isWall: { type: 'boolean' },
          },
          ['ruleId', 'scopeLevel', 'effect', 'isWall'],
        ),
      },
      signals: { type: 'array', maxItems: 1024, items: SIGNAL_RECEIPT },
      decisions: {
        type: 'array',
        maxItems: 1024,
        items: responseObject(
          {
            decisionId: AGENTDB_ID,
            ruleId: NON_EMPTY_STRING(128),
            effect: GATE_OUTCOME,
            auditSampled: { type: 'boolean' },
          },
          ['decisionId', 'ruleId', 'effect', 'auditSampled'],
        ),
      },
      budget: { oneOf: [OPEN_OBJECT, { enum: [null] }] },
      configFingerprint: OPEN_OBJECT,
    },
    ['hook', 'requestId', 'outcome', 'matchedRules', 'signals', 'decisions', 'configFingerprint'],
  ),
  GovernanceDecisionRequest: {
    ...strictRequestOptional({
      decisionId: AGENTDB_ID,
      requestId: NON_EMPTY_STRING(128),
      ruleId: NON_EMPTY_STRING(128),
      enforcementPoint: ENFORCEMENT_POINT,
      subjectId: AGENTDB_ID,
      predictedAnswer: ANSWER,
      predictedConfidence: { type: 'number', minimum: 0, maximum: 1 },
      verdictReceipt: OPEN_OBJECT,
      signatureHex: { type: 'string', pattern: '^(?:[0-9a-f]{2})+$', maxLength: 9254 },
      signatureAlg: { type: 'string', enum: ['ML-DSA-65', 'ML-DSA-87'] },
      humanResolution: strictRequestOptional({ answer: ANSWER, note: NON_EMPTY_STRING(4096) }, [
        'answer',
      ]),
      waitId: AGENTDB_ID,
    }),
    maxProperties: 16,
  },
  GovernanceDecisionResource: responseObject(
    {
      decisionId: AGENTDB_ID,
      requestId: NON_EMPTY_STRING(128),
      ruleId: NON_EMPTY_STRING(128),
      status: { type: 'string', enum: ['pending', 'resolved'] },
      auditSampled: { type: 'boolean' },
      auditMiss: { oneOf: [{ type: 'boolean' }, { enum: [null] }] },
      waitSatisfied: { type: 'boolean' },
      signals: { type: 'array', maxItems: 1024, items: SIGNAL_RECEIPT },
      sampleRatePpm: { type: 'integer', minimum: 0 },
      humanResolution: {
        oneOf: [responseObject({ answer: ANSWER, note: NON_EMPTY_STRING(4096) }), { enum: [null] }],
      },
      resolvedAt: { oneOf: [ISO_TIMESTAMP, { enum: [null] }] },
    },
    ['decisionId', 'requestId', 'ruleId', 'status'],
  ),
  PublishBusinessRuleRequest: strictRequestOptional(
    {
      setKey: NON_EMPTY_STRING(128),
      displayName: NON_EMPTY_STRING(256),
      system: { type: 'boolean' },
      factsSchema: OPEN_OBJECT,
      ruleAst: OPEN_OBJECT,
      effect: RULE_EFFECT,
      isWall: { type: 'boolean' },
      rationale: NON_EMPTY_STRING(4096),
    },
    ['setKey', 'factsSchema', 'ruleAst', 'effect', 'rationale'],
  ),
  BusinessRuleVersionResource: responseObject(
    {
      setKey: NON_EMPTY_STRING(128),
      versionId: AGENTDB_ID,
      version: { type: 'integer', minimum: 1 },
      etag: NON_EMPTY_STRING(128),
      effect: RULE_EFFECT,
      isWall: { type: 'boolean' },
      status: CHANGE_STATE,
      created: { type: 'boolean' },
    },
    ['setKey', 'versionId', 'version', 'etag', 'effect', 'isWall', 'status', 'created'],
  ),
  BindBusinessRuleRequest: strictRequestOptional(
    {
      setKey: NON_EMPTY_STRING(128),
      version: { type: 'integer', minimum: 1 },
      system: { type: 'boolean' },
      scopeLevel: SCOPE_LEVEL,
      scopeGroupId: AGENTDB_ID,
      scopeAgentId: AGENTDB_ID,
      scopeUserId: AGENTDB_ID,
    },
    ['setKey', 'scopeLevel'],
  ),
  BusinessRuleBindingResource: responseObject(
    {
      bindingId: AGENTDB_ID,
      setKey: NON_EMPTY_STRING(128),
      version: { type: 'integer', minimum: 1 },
      versionId: AGENTDB_ID,
      scopeLevel: SCOPE_LEVEL,
      approval: { type: 'string', enum: ['pending_approval', 'approved'] },
      supersededBindingIds: { type: 'array', maxItems: 64, items: AGENTDB_ID },
      created: { type: 'boolean' },
    },
    ['bindingId', 'setKey', 'version', 'versionId', 'scopeLevel', 'approval', 'created'],
  ),
  // Exactly one of versionId and bindingId (the parser refuses none or both).
  DecideBusinessRuleChangeRequest: strictRequestOptional({
    versionId: AGENTDB_ID,
    bindingId: AGENTDB_ID,
  }),
  BusinessRuleDecisionResource: responseObject(
    {
      kind: { type: 'string', enum: ['version', 'binding'] },
      versionId: AGENTDB_ID,
      bindingId: AGENTDB_ID,
      version: { type: 'integer', minimum: 1 },
      state: CHANGE_STATE,
      proposedBy: AGENTDB_ID,
      proposedAt: ISO_TIMESTAMP,
      decidedBy: AGENTDB_ID,
      decidedAt: ISO_TIMESTAMP,
      supersededBindingIds: { type: 'array', maxItems: 64, items: AGENTDB_ID },
    },
    ['kind', 'versionId', 'version', 'state', 'proposedBy', 'proposedAt', 'decidedBy', 'decidedAt'],
  ),
  EvaluateBusinessRulesRequest: strictRequestOptional(
    {
      requestId: NON_EMPTY_STRING(128),
      setKey: NON_EMPTY_STRING(128),
      agentId: AGENTDB_ID,
      userId: AGENTDB_ID,
      groupIds: ID_LIST,
      facts: OPEN_OBJECT,
      fingerprint: HOOK_FINGERPRINT,
    },
    ['requestId', 'facts'],
  ),
  BusinessRuleEvaluation: responseObject(
    {
      requestId: NON_EMPTY_STRING(128),
      outcome: GATE_OUTCOME,
      winningRuleId: NULLABLE_STRING,
      winningScope: { oneOf: [SCOPE_LEVEL, { enum: [null] }] },
      etag: NON_EMPTY_STRING(128),
      matchedRules: { type: 'array', maxItems: 1024, items: OPEN_OBJECT },
      signals: { type: 'array', maxItems: 1024, items: SIGNAL_RECEIPT },
      configFingerprint: OPEN_OBJECT,
    },
    ['requestId', 'outcome', 'etag', 'matchedRules', 'signals', 'configFingerprint'],
  ),
  ActiveBusinessRules: responseObject(
    {
      etag: NON_EMPTY_STRING(128),
      rules: { type: 'array', maxItems: 4096, items: OPEN_OBJECT },
      ruleSets: { type: 'array', maxItems: 4096, items: OPEN_OBJECT },
    },
    ['etag', 'rules', 'ruleSets'],
  ),
  AttemptBusinessRules: responseObject(
    {
      attemptId: AGENTDB_ID,
      runId: AGENTDB_ID,
      etag: NON_EMPTY_STRING(128),
      rules: { type: 'array', maxItems: 4096, items: OPEN_OBJECT },
      ruleSets: { type: 'array', maxItems: 4096, items: OPEN_OBJECT },
    },
    ['attemptId', 'runId', 'etag', 'rules', 'ruleSets'],
  ),
};
