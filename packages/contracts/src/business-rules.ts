import { asRecord } from './parse.js';
import { assertExactKeys } from './event-parse-primitives.js';

/**
 * Slice 3B contracts: typed deterministic business rules. A rule set is published as immutable
 * versions `(factsSchema, ruleAst, effect)`, bound to a scope target, evaluated deterministically
 * and read back as an ETag-cached effective-rules document. Structural validation lives here;
 * type-checking the AST against the facts schema happens in the database package's engine.
 */
export const BUSINESS_RULE_EFFECTS = [
  'deny',
  'require_review',
  'require_decision',
  'decide_and_report',
  'allow',
  'signal',
] as const;
export type BusinessRuleEffect = (typeof BUSINESS_RULE_EFFECTS)[number];
export const BUSINESS_RULE_SCOPE_LEVELS = [
  'system',
  'tenant',
  'agent_group',
  'agent',
  'agent_user',
] as const;
export type BusinessRuleScopeLevel = (typeof BUSINESS_RULE_SCOPE_LEVELS)[number];

export const BUSINESS_RULE_PATHS = {
  versions: '/v1/business-rules/versions',
  bindings: '/v1/business-rules/bindings',
  evaluations: '/v1/business-rules/evaluations',
  adminVersions: '/v1/admin/business-rules/versions',
  adminBindings: '/v1/admin/business-rules/bindings',
} as const;
export const MAX_FACTS_SCHEMA_BYTES = 65536;
export const MAX_RULE_AST_BYTES = 262144;
export const MAX_RULE_FACTS_BYTES = 65536;

export interface PublishBusinessRuleRequest {
  readonly setKey: string;
  readonly displayName?: string;
  readonly factsSchema: Readonly<Record<string, unknown>>;
  readonly ruleAst: Readonly<Record<string, unknown>>;
  readonly effect: BusinessRuleEffect;
  readonly isWall?: boolean;
  readonly rationale: string;
}
export interface BindBusinessRuleRequest {
  readonly versionId: string;
  readonly scopeLevel: BusinessRuleScopeLevel;
  readonly groupId?: string;
  readonly agentId?: string;
  readonly userId?: string;
  readonly active?: boolean;
}
export interface EvaluateBusinessRulesRequest {
  readonly setKey?: string;
  readonly agentId?: string;
  readonly userId?: string;
  readonly groupIds?: readonly string[];
  readonly facts: Readonly<Record<string, unknown>>;
}
export interface ActiveBusinessRulesQuery {
  readonly setKey: string;
  readonly agentId?: string;
  readonly userId?: string;
  readonly groupIds?: readonly string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SET_KEY = /^[a-z][a-z0-9._-]{1,127}$/;

function fail(): never {
  throw new Error('validation_failed');
}
function uuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) fail();
  return value;
}
function setKey(value: unknown): string {
  if (typeof value !== 'string' || !SET_KEY.test(value)) fail();
  return value;
}
function boundedObject(value: unknown, maxBytes: number): Record<string, unknown> {
  const record = asRecord(value);
  if (Buffer.byteLength(JSON.stringify(record), 'utf8') > maxBytes) fail();
  return record;
}
function groupIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 64) fail();
  return value.map(uuid);
}

export function parsePublishBusinessRuleRequest(value: unknown): PublishBusinessRuleRequest {
  const r = asRecord(value);
  assertExactKeys(r, [
    'setKey',
    'displayName',
    'factsSchema',
    'ruleAst',
    'effect',
    'isWall',
    'rationale',
  ]);
  const out: Record<string, unknown> = { setKey: setKey(r['setKey']) };
  if (r['displayName'] !== undefined) {
    const name = r['displayName'];
    if (typeof name !== 'string' || name.length < 1 || name.length > 128 || name !== name.trim())
      fail();
    out['displayName'] = name;
  }
  out['factsSchema'] = boundedObject(r['factsSchema'], MAX_FACTS_SCHEMA_BYTES);
  out['ruleAst'] = boundedObject(r['ruleAst'], MAX_RULE_AST_BYTES);
  const effect = r['effect'];
  if (typeof effect !== 'string' || !(BUSINESS_RULE_EFFECTS as readonly string[]).includes(effect))
    fail();
  out['effect'] = effect;
  if (r['isWall'] !== undefined) {
    if (typeof r['isWall'] !== 'boolean') fail();
    out['isWall'] = r['isWall'];
  }
  const rationale = r['rationale'];
  if (typeof rationale !== 'string' || rationale.length < 1 || rationale.length > 2048) fail();
  out['rationale'] = rationale;
  return out as unknown as PublishBusinessRuleRequest;
}

/** `platform` routes have no tenant, so they can only bind at the system scope. */
export function parseBindBusinessRuleRequest(
  value: unknown,
  options: { readonly platform?: boolean } = {},
): BindBusinessRuleRequest {
  const r = asRecord(value);
  assertExactKeys(r, ['versionId', 'scopeLevel', 'groupId', 'agentId', 'userId', 'active']);
  const level = r['scopeLevel'];
  if (
    typeof level !== 'string' ||
    !(BUSINESS_RULE_SCOPE_LEVELS as readonly string[]).includes(level)
  )
    fail();
  if (options.platform === true && level !== 'system') fail();
  if (options.platform !== true && level === 'system') fail();
  const wants: Record<string, readonly string[]> = {
    system: [],
    tenant: [],
    agent_group: ['groupId'],
    agent: ['agentId'],
    agent_user: ['agentId', 'userId'],
  };
  const required = wants[level] ?? [];
  const out: Record<string, unknown> = { versionId: uuid(r['versionId']), scopeLevel: level };
  for (const key of ['groupId', 'agentId', 'userId']) {
    const present = r[key] !== undefined;
    if (present !== required.includes(key)) fail();
    if (present) out[key] = uuid(r[key]);
  }
  if (r['active'] !== undefined) {
    if (typeof r['active'] !== 'boolean') fail();
    out['active'] = r['active'];
  }
  return out as unknown as BindBusinessRuleRequest;
}

export function parseEvaluateBusinessRulesRequest(value: unknown): EvaluateBusinessRulesRequest {
  const r = asRecord(value);
  assertExactKeys(r, ['setKey', 'agentId', 'userId', 'groupIds', 'facts']);
  const out: Record<string, unknown> = { facts: boundedObject(r['facts'], MAX_RULE_FACTS_BYTES) };
  if (r['setKey'] !== undefined) out['setKey'] = setKey(r['setKey']);
  if (r['agentId'] !== undefined) out['agentId'] = uuid(r['agentId']);
  if (r['userId'] !== undefined) {
    if (r['agentId'] === undefined) fail();
    out['userId'] = uuid(r['userId']);
  }
  if (r['groupIds'] !== undefined) out['groupIds'] = groupIds(r['groupIds']);
  return out as unknown as EvaluateBusinessRulesRequest;
}

/** Parses `GET /v1/business-rules/sets/{setKey}/active?agentId=&userId=&groupIds=a,b`. */
export function parseActiveBusinessRulesQuery(
  key: unknown,
  params: { get(name: string): string | null; keys(): Iterable<string> },
): ActiveBusinessRulesQuery {
  for (const name of params.keys()) {
    if (name !== 'agentId' && name !== 'userId' && name !== 'groupIds') fail();
  }
  const out: Record<string, unknown> = { setKey: setKey(key) };
  const agentId = params.get('agentId');
  const userId = params.get('userId');
  const groups = params.get('groupIds');
  if (agentId !== null) out['agentId'] = uuid(agentId);
  if (userId !== null) {
    if (agentId === null) fail();
    out['userId'] = uuid(userId);
  }
  if (groups !== null) out['groupIds'] = groupIds(groups === '' ? [] : groups.split(','));
  return out as unknown as ActiveBusinessRulesQuery;
}
