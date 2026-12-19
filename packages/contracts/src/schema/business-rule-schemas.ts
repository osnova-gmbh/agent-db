import { AGENTDB_ID, SHA256_SCHEMA } from './primitives.js';
import { responseObject, strictRequest, strictRequestOptional, type JsonSchema } from './types.js';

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

export const BUSINESS_RULE_SCHEMAS = {
  BusinessRulePublishRequest: strictRequestOptional(
    {
      setKey: SET_KEY,
      displayName: { type: 'string', minLength: 1, maxLength: 128 },
      factsSchema: { ...FREE_OBJECT, maxProperties: 64 },
      ruleAst: { ...FREE_OBJECT, maxProperties: 8 },
      effect: EFFECT,
      isWall: { type: 'boolean' },
      rationale: { type: 'string', minLength: 1, maxLength: 2048 },
    },
    ['setKey', 'factsSchema', 'ruleAst', 'effect', 'rationale'],
  ),
  BusinessRuleVersionResource: responseObject(
    {
      setId: AGENTDB_ID,
      setKey: SET_KEY,
      versionId: AGENTDB_ID,
      version: { type: 'integer', minimum: 1 },
      effect: EFFECT,
      isWall: { type: 'boolean' },
      etag: SHA256_SCHEMA,
      contentSha256: SHA256_SCHEMA,
      replayed: { type: 'boolean' },
    },
    [
      'setId',
      'setKey',
      'versionId',
      'version',
      'effect',
      'isWall',
      'etag',
      'contentSha256',
      'replayed',
    ],
  ),
  BusinessRuleBindRequest: strictRequestOptional(
    {
      versionId: AGENTDB_ID,
      scopeLevel: SCOPE,
      groupId: AGENTDB_ID,
      agentId: AGENTDB_ID,
      userId: AGENTDB_ID,
      active: { type: 'boolean' },
    },
    ['versionId', 'scopeLevel'],
  ),
  BusinessRuleBindingResource: responseObject(
    {
      bindingId: { type: ['string', 'null'], format: 'uuid' },
      versionId: AGENTDB_ID,
      setKey: SET_KEY,
      scopeLevel: SCOPE,
      active: { type: 'boolean' },
      replaced: { type: 'array', items: AGENTDB_ID, maxItems: 64 },
    },
    ['bindingId', 'versionId', 'setKey', 'scopeLevel', 'active', 'replaced'],
  ),
  BusinessRuleEvaluateRequest: strictRequest(
    {
      setKey: SET_KEY,
      agentId: AGENTDB_ID,
      userId: AGENTDB_ID,
      groupIds: { type: 'array', items: AGENTDB_ID, maxItems: 64 },
      facts: FREE_OBJECT,
    },
    ['facts'],
  ),
  BusinessRuleEvaluationResource: responseObject(
    {
      outcome: {
        type: 'string',
        enum: ['deny', 'require_review', 'require_decision', 'decide_and_report', 'allow'],
      },
      decidedBy: {
        type: ['object', 'null'],
        additionalProperties: true,
        properties: { setKey: SET_KEY, versionId: AGENTDB_ID },
      },
      items: { type: 'array', items: FREE_OBJECT, maxItems: 4096 },
      signals: { type: 'array', items: FREE_OBJECT, maxItems: 4096 },
      etag: SHA256_SCHEMA,
    },
    ['outcome', 'decidedBy', 'items', 'signals', 'etag'],
  ),
  ActiveBusinessRulesResource: responseObject(
    {
      etag: SHA256_SCHEMA,
      items: { type: 'array', items: FREE_OBJECT, maxItems: 4096 },
    },
    ['etag', 'items'],
  ),
} satisfies Record<string, JsonSchema>;
