import { AGENTDB_ID } from './primitives.js';
import { responseObject, strictRequestOptional, type JsonSchema } from './types.js';

const SET_KEY: JsonSchema = {
  type: 'string',
  pattern: '^[a-z][a-z0-9._-]{1,127}$',
  minLength: 2,
  maxLength: 128,
};
const EFFECT: JsonSchema = {
  type: 'string',
  enum: ['deny', 'require_review', 'require_decision', 'decide_and_report', 'allow', 'signal'],
};
const SCOPE: JsonSchema = {
  type: 'string',
  enum: ['system', 'tenant', 'agent_group', 'agent', 'agent_user'],
};
const FREE_OBJECT: JsonSchema = { type: 'object', additionalProperties: true, maxProperties: 256 };
const FINGERPRINT: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    agentVersionId: { type: 'string', maxLength: 256 },
    modelId: { type: 'string', maxLength: 256 },
    promptDigest: { type: 'string', maxLength: 256 },
  },
};
const ETAG: JsonSchema = { type: 'string', minLength: 1, maxLength: 80 };

export const BUSINESS_RULE_SCHEMAS = {
  BusinessRulePublishRequest: strictRequestOptional(
    {
      setKey: SET_KEY,
      displayName: { type: 'string', minLength: 1, maxLength: 128 },
      system: { type: 'boolean' },
      factsSchema: FREE_OBJECT,
      ruleAst: FREE_OBJECT,
      effect: EFFECT,
      isWall: { type: 'boolean' },
      rationale: { type: 'string', minLength: 1, maxLength: 2048 },
    },
    ['setKey', 'factsSchema', 'ruleAst', 'effect', 'rationale'],
  ),
  BusinessRuleBindRequest: strictRequestOptional(
    {
      setKey: SET_KEY,
      version: { type: 'integer', minimum: 1, maximum: 2147483647 },
      system: { type: 'boolean' },
      scopeLevel: SCOPE,
      scopeGroupId: AGENTDB_ID,
      scopeAgentId: AGENTDB_ID,
      scopeUserId: AGENTDB_ID,
    },
    ['setKey', 'scopeLevel'],
  ),
  BusinessRuleEvaluateRequest: strictRequestOptional(
    {
      requestId: { type: 'string', minLength: 1, maxLength: 128 },
      setKey: SET_KEY,
      agentId: AGENTDB_ID,
      userId: AGENTDB_ID,
      groupIds: { type: 'array', items: AGENTDB_ID, maxItems: 64 },
      facts: FREE_OBJECT,
      fingerprint: FINGERPRINT,
    },
    ['requestId', 'facts'],
  ),
  BusinessRulePublishResource: responseObject(
    { setKey: SET_KEY, version: { type: 'integer', minimum: 1 } },
    ['setKey', 'version'],
  ),
  BusinessRuleBindResource: responseObject({ setKey: SET_KEY }, ['setKey']),
  BusinessRuleEvaluationResource: responseObject(
    {
      requestId: { type: 'string', maxLength: 128 },
      outcome: {
        type: 'string',
        enum: ['deny', 'require_review', 'require_decision', 'decide_and_report', 'allow'],
      },
      etag: ETAG,
      matchedRules: { type: 'array', items: FREE_OBJECT, maxItems: 4096 },
      signals: { type: 'array', items: FREE_OBJECT, maxItems: 4096 },
    },
    ['requestId', 'outcome', 'etag', 'matchedRules', 'signals'],
  ),
  ActiveBusinessRulesResource: responseObject(
    { etag: ETAG, rules: { type: 'array', items: FREE_OBJECT, maxItems: 4096 } },
    ['etag', 'rules'],
  ),
} satisfies Record<string, JsonSchema>;
