import { asRecord } from './parse.js';
import { assertExactKeys } from './event-parse-primitives.js';

/**
 * Slice 3B contracts: typed deterministic business rules (sets, versions, bindings).
 *
 * Request parsers here are intentionally shape-level (exact keys, identifiers, byte bounds).
 * The authoritative type-check of a rule definition against its `factsSchema`, and the
 * evaluation itself, live in `@agentdb/database` (`commands/business-rules.ts`) so publish and
 * evaluate share exactly one engine. Shared route/contract barrels are wired by W2-INT.
 */
export const BUSINESS_RULES_PUBLISH_PATH = '/v1/business-rules/publish';
export const BUSINESS_RULES_BIND_PATH = '/v1/business-rules/bind';
export const BUSINESS_RULES_EVALUATE_PATH = '/v1/business-rules/evaluate';
export const BUSINESS_RULES_ACTIVE_PATH = '/v1/business-rules/active';

export const BUSINESS_RULE_SCOPE_LEVELS = [
  'system',
  'tenant',
  'agent_group',
  'agent',
  'agent_user',
] as const;
export type BusinessRuleScopeLevel = (typeof BUSINESS_RULE_SCOPE_LEVELS)[number];

/** Live gate outcomes (strongest first) plus the shadow `signal` effect. */
export const BUSINESS_RULE_GATE_EFFECTS = [
  'deny',
  'require_review',
  'require_decision',
  'decide_and_report',
  'allow',
] as const;
export type BusinessRuleGateEffect = (typeof BUSINESS_RULE_GATE_EFFECTS)[number];
export type BusinessRuleEffect = BusinessRuleGateEffect | 'signal';

export const BUSINESS_RULE_FACT_TYPES = [
  'integer',
  'integer_cents',
  'decimal',
  'boolean',
  'string',
  'enum',
] as const;
export type BusinessRuleFactType = (typeof BUSINESS_RULE_FACT_TYPES)[number];

export const BUSINESS_RULE_OPERATORS = [
  'eq',
  'neq',
  'in',
  'lt',
  'lte',
  'gt',
  'gte',
  'prefix',
] as const;
export type BusinessRuleOperator = (typeof BUSINESS_RULE_OPERATORS)[number];

/** Hard bounds enforced at publish time. */
export const BUSINESS_RULE_LIMITS = {
  maxDepth: 8,
  maxNodes: 256,
  maxChildren: 64,
  maxInValues: 64,
  maxTableRows: 128,
  maxFields: 128,
  maxEnumValues: 64,
  maxDecimalScale: 18,
  maxStringLength: 256,
} as const;

export interface BusinessRuleFieldSpec {
  readonly type: BusinessRuleFactType;
  readonly values?: readonly string[];
  readonly scale?: number;
}
export type BusinessRuleFactsSchema = Readonly<Record<string, BusinessRuleFieldSpec>>;

export interface BusinessRuleComparison {
  readonly op: BusinessRuleOperator;
  readonly field: string;
  readonly value: unknown;
}
export type BusinessRuleNode =
  | { readonly all: readonly BusinessRuleNode[] }
  | { readonly any: readonly BusinessRuleNode[] }
  | { readonly not: BusinessRuleNode }
  | BusinessRuleComparison;

export type BusinessRuleDefinition =
  | { readonly kind: 'predicate'; readonly when: BusinessRuleNode }
  | {
      readonly kind: 'decision_table';
      readonly hit_policy: 'first';
      readonly rows: readonly {
        readonly when: Readonly<Record<string, unknown>>;
        readonly outcome?: BusinessRuleGateEffect;
      }[];
    };

export interface BusinessRuleReviewEligible {
  readonly principals?: readonly string[];
  readonly groups?: readonly string[];
  readonly capabilities?: readonly string[];
}

export interface BusinessRuleReviewObligation {
  readonly eligible: BusinessRuleReviewEligible;
  readonly exclude_actor?: boolean;
}

export interface BusinessRuleEvidenceObligation {
  readonly kind: string;
  readonly artifact_required?: boolean;
}

export interface BusinessRuleObligations {
  readonly review?: BusinessRuleReviewObligation;
  readonly evidence?: readonly BusinessRuleEvidenceObligation[];
}

export interface BusinessRulePublishRequest {
  readonly setKey: string;
  readonly displayName?: string;
  readonly system?: boolean;
  readonly factsSchema: BusinessRuleFactsSchema;
  readonly ruleAst: BusinessRuleDefinition;
  readonly effect: BusinessRuleEffect;
  readonly isWall?: boolean;
  readonly obligations?: BusinessRuleObligations;
  readonly rationale: string;
}

export interface BusinessRuleBindRequest {
  readonly setKey: string;
  readonly version?: number;
  readonly system?: boolean;
  readonly scopeLevel: BusinessRuleScopeLevel;
  readonly scopeGroupId?: string;
  readonly scopeAgentId?: string;
  readonly scopeUserId?: string;
}

export interface BusinessRuleEvaluateRequest {
  readonly requestId: string;
  readonly setKey?: string;
  readonly agentId?: string;
  readonly userId?: string;
  readonly groupIds?: readonly string[];
  readonly facts: Readonly<Record<string, unknown>>;
  readonly fingerprint?: {
    readonly agentVersionId?: string;
    readonly modelId?: string;
    readonly promptDigest?: string;
  };
}

export interface BusinessRuleActiveQuery {
  readonly setKey?: string;
  readonly agentId?: string;
  readonly userId?: string;
  readonly groupIds?: readonly string[];
  readonly ifNoneMatch?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SET_KEY = /^[a-z][a-z0-9._-]{1,127}$/;
const CAPABILITY = /^[a-z][a-z0-9._-]{1,127}$/;
const EVIDENCE_KIND = /^[a-z][a-z0-9._-]{0,63}$/;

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
function capability(value: unknown): string {
  if (typeof value !== 'string' || !CAPABILITY.test(value)) fail();
  return value;
}
function boundedRecord(value: unknown, max: number): Record<string, unknown> {
  const record = asRecord(value);
  if (Buffer.byteLength(JSON.stringify(record), 'utf8') > max) fail();
  return record;
}
function isEffect(value: unknown): value is BusinessRuleEffect {
  return (
    value === 'signal' ||
    (typeof value === 'string' && (BUSINESS_RULE_GATE_EFFECTS as readonly string[]).includes(value))
  );
}
function requestId(value: unknown): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 128) fail();
  return value;
}

/** Validates business-rule obligations against core.governance_obligations_valid. */
export function parseBusinessRuleObligations(value: unknown): BusinessRuleObligations {
  const r = boundedRecord(value, 65536);
  assertExactKeys(r, ['review', 'evidence']);
  const out: {
    review?: BusinessRuleReviewObligation;
    evidence?: BusinessRuleEvidenceObligation[];
  } = {};
  if (r['review'] !== undefined) {
    const review = asRecord(r['review']);
    assertExactKeys(review, ['eligible', 'exclude_actor']);
    const eligible = asRecord(review['eligible']);
    assertExactKeys(eligible, ['principals', 'groups', 'capabilities']);
    const parsedEligible: {
      principals?: string[];
      groups?: string[];
      capabilities?: string[];
    } = {};
    let total = 0;
    for (const [key, check] of [
      ['principals', uuid],
      ['groups', uuid],
      ['capabilities', capability],
    ] as const) {
      if (eligible[key] !== undefined) {
        if (!Array.isArray(eligible[key]) || eligible[key].length > 64) fail();
        const items = eligible[key].map(check);
        total += items.length;
        parsedEligible[key] = items;
      }
    }
    if (total === 0) fail();
    const parsedReview: { eligible: BusinessRuleReviewEligible; exclude_actor?: boolean } = {
      eligible: parsedEligible,
    };
    if (review['exclude_actor'] !== undefined) {
      if (typeof review['exclude_actor'] !== 'boolean') fail();
      parsedReview.exclude_actor = review['exclude_actor'];
    }
    out.review = parsedReview;
  }
  if (r['evidence'] !== undefined) {
    const evidence = r['evidence'];
    if (!Array.isArray(evidence) || evidence.length < 1 || evidence.length > 16) fail();
    out.evidence = evidence.map((entry) => {
      const item = asRecord(entry);
      assertExactKeys(item, ['kind', 'artifact_required']);
      const kind = item['kind'];
      if (typeof kind !== 'string' || !EVIDENCE_KIND.test(kind)) fail();
      const parsed: { kind: string; artifact_required?: boolean } = { kind };
      if (item['artifact_required'] !== undefined) {
        if (typeof item['artifact_required'] !== 'boolean') fail();
        parsed.artifact_required = item['artifact_required'];
      }
      return parsed;
    });
  }
  return out;
}

export function parseBusinessRulePublishRequest(value: unknown): BusinessRulePublishRequest {
  const r = asRecord(value);
  assertExactKeys(r, [
    'setKey',
    'displayName',
    'system',
    'factsSchema',
    'ruleAst',
    'effect',
    'isWall',
    'obligations',
    'rationale',
  ]);
  const out: Record<string, unknown> = { setKey: setKey(r['setKey']) };
  if (r['displayName'] !== undefined) {
    const name = r['displayName'];
    if (typeof name !== 'string' || name !== name.trim() || name.length < 1 || name.length > 128)
      fail();
    out['displayName'] = name;
  }
  if (r['system'] !== undefined) {
    if (typeof r['system'] !== 'boolean') fail();
    out['system'] = r['system'];
  }
  out['factsSchema'] = boundedRecord(r['factsSchema'], 65536);
  out['ruleAst'] = boundedRecord(r['ruleAst'], 262144);
  if (!isEffect(r['effect'])) fail();
  out['effect'] = r['effect'];
  if (r['isWall'] !== undefined) {
    if (typeof r['isWall'] !== 'boolean') fail();
    out['isWall'] = r['isWall'];
  }
  if (r['obligations'] !== undefined) {
    out['obligations'] = parseBusinessRuleObligations(r['obligations']);
  }
  const rationale = r['rationale'];
  if (typeof rationale !== 'string' || rationale.length < 1 || rationale.length > 2048) fail();
  out['rationale'] = rationale;
  return out as unknown as BusinessRulePublishRequest;
}

export function parseBusinessRuleBindRequest(value: unknown): BusinessRuleBindRequest {
  const r = asRecord(value);
  assertExactKeys(r, [
    'setKey',
    'version',
    'system',
    'scopeLevel',
    'scopeGroupId',
    'scopeAgentId',
    'scopeUserId',
  ]);
  const out: Record<string, unknown> = { setKey: setKey(r['setKey']) };
  if (r['version'] !== undefined) {
    const v = r['version'];
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1) fail();
    out['version'] = v;
  }
  if (r['system'] !== undefined) {
    if (typeof r['system'] !== 'boolean') fail();
    out['system'] = r['system'];
  }
  const level = r['scopeLevel'];
  if (
    typeof level !== 'string' ||
    !(BUSINESS_RULE_SCOPE_LEVELS as readonly string[]).includes(level)
  )
    fail();
  out['scopeLevel'] = level;
  const group = r['scopeGroupId'] === undefined ? undefined : uuid(r['scopeGroupId']);
  const agent = r['scopeAgentId'] === undefined ? undefined : uuid(r['scopeAgentId']);
  const user = r['scopeUserId'] === undefined ? undefined : uuid(r['scopeUserId']);
  // Scope shape mirrors core.business_rule_bindings_scope_shape_check.
  const shapeOk =
    level === 'system' || level === 'tenant'
      ? !group && !agent && !user
      : level === 'agent_group'
        ? !!group && !agent && !user
        : level === 'agent'
          ? !group && !!agent && !user
          : !group && !!agent && !!user;
  if (!shapeOk) fail();
  if (group) out['scopeGroupId'] = group;
  if (agent) out['scopeAgentId'] = agent;
  if (user) out['scopeUserId'] = user;
  return out as unknown as BusinessRuleBindRequest;
}

function parseScopeInputs(r: Record<string, unknown>, out: Record<string, unknown>): void {
  if (r['setKey'] !== undefined) out['setKey'] = setKey(r['setKey']);
  if (r['agentId'] !== undefined) out['agentId'] = uuid(r['agentId']);
  if (r['userId'] !== undefined) out['userId'] = uuid(r['userId']);
  if (r['groupIds'] !== undefined) {
    if (!Array.isArray(r['groupIds']) || r['groupIds'].length > 64) fail();
    out['groupIds'] = r['groupIds'].map(uuid);
  }
}

export function parseBusinessRuleEvaluateRequest(value: unknown): BusinessRuleEvaluateRequest {
  const r = asRecord(value);
  assertExactKeys(r, [
    'requestId',
    'setKey',
    'agentId',
    'userId',
    'groupIds',
    'facts',
    'fingerprint',
  ]);
  const out: Record<string, unknown> = { requestId: requestId(r['requestId']) };
  parseScopeInputs(r, out);
  out['facts'] = boundedRecord(r['facts'], 65536);
  if (r['fingerprint'] !== undefined) {
    const f = asRecord(r['fingerprint']);
    assertExactKeys(f, ['agentVersionId', 'modelId', 'promptDigest']);
    for (const v of Object.values(f)) if (typeof v !== 'string' || v.length > 256) fail();
    out['fingerprint'] = f;
  }
  return out as unknown as BusinessRuleEvaluateRequest;
}

/** `GET /v1/business-rules/active` query (`groupIds` arrive comma separated on the wire). */
export function parseBusinessRuleActiveQuery(value: unknown): BusinessRuleActiveQuery {
  const r = asRecord(value);
  assertExactKeys(r, ['setKey', 'agentId', 'userId', 'groupIds', 'ifNoneMatch']);
  const out: Record<string, unknown> = {};
  const normalized: Record<string, unknown> = { ...r };
  if (typeof normalized['groupIds'] === 'string')
    normalized['groupIds'] = normalized['groupIds'] === '' ? [] : normalized['groupIds'].split(',');
  parseScopeInputs(normalized, out);
  if (r['ifNoneMatch'] !== undefined) {
    if (typeof r['ifNoneMatch'] !== 'string' || r['ifNoneMatch'].length > 1024) fail();
    out['ifNoneMatch'] = r['ifNoneMatch'];
  }
  return out as unknown as BusinessRuleActiveQuery;
}
