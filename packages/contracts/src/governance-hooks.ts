import { asRecord } from './parse.js';
import { assertExactKeys } from './event-parse-primitives.js';

/**
 * Slice 3A contracts: six generic lifecycle governance hooks, dual-effect (`signal`)
 * obligations and decision receipts. Shared route/contract barrels are wired by W2-INT.
 */
export const GOVERNANCE_HOOKS = [
  'pre-agent',
  'post-agent',
  'pre-llm',
  'post-llm',
  'pre-tool',
  'post-tool',
] as const;
export type GovernanceHook = (typeof GOVERNANCE_HOOKS)[number];

export const GOVERNANCE_SCOPE_LATTICE = [
  'system',
  'tenant',
  'agent_group',
  'agent',
  'agent_user',
] as const;
export type GovernanceScopeLevel = (typeof GOVERNANCE_SCOPE_LATTICE)[number];

/** Primary gate precedence, strongest first. */
export const GOVERNANCE_GATE_PRECEDENCE = [
  'deny',
  'require_review',
  'require_decision',
  'decide_and_report',
  'allow',
] as const;
export type GovernanceGateEffect = (typeof GOVERNANCE_GATE_PRECEDENCE)[number];
/** Rule effect: a primary gate or the orthogonal `signal` obligation-only effect. */
export type GovernanceRuleEffect = GovernanceGateEffect | 'signal';
export type GovernanceRuleStatus = 'trial' | 'active' | 'retired';

export const GOVERNANCE_HOOK_PATHS: Readonly<Record<GovernanceHook, string>> = {
  'pre-agent': '/v1/governance/hooks/pre-agent',
  'post-agent': '/v1/governance/hooks/post-agent',
  'pre-llm': '/v1/governance/hooks/pre-llm',
  'post-llm': '/v1/governance/hooks/post-llm',
  'pre-tool': '/v1/governance/hooks/pre-tool',
  'post-tool': '/v1/governance/hooks/post-tool',
};
export const GOVERNANCE_DECISIONS_PATH = '/v1/governance/decisions';

/**
 * Enforcement point keys `core.governance_enforcement_points_valid` accepts (160 characters at
 * most). A hook call that names a point stores its outcome under (requestId, point, subject) and
 * replays it, so a retried reserve or settle is applied once.
 */
export const GOVERNANCE_ENFORCEMENT_POINT =
  /^(?:action\.[a-z0-9][a-z0-9_-]*\.[a-z0-9][a-z0-9_.-]*|tool\.[a-z0-9][a-z0-9_.-]*|llm\.call|agent\.run|checkpoint(?:\.[a-z0-9][a-z0-9_.-]*)?)$/;

export const BUDGET_PACING_TIERS = [70, 85, 95] as const;
export const GOVERNANCE_SIGNATURE_ALGORITHMS = ['ML-DSA-65', 'ML-DSA-87'] as const;
export type GovernanceSignatureAlgorithm = (typeof GOVERNANCE_SIGNATURE_ALGORITHMS)[number];

export interface GovernanceHookRequest {
  readonly requestId: string;
  /** Names the enforcement point; with it the outcome is stored and replayed per requestId. */
  readonly enforcementPoint?: string;
  /** The governed object. An attempt caller may name only its own execution or run. */
  readonly subjectId?: string;
  readonly agentId?: string;
  readonly userId?: string;
  readonly groupIds?: readonly string[];
  readonly facts?: Readonly<Record<string, unknown>>;
  readonly fingerprint?: {
    readonly agentVersionId?: string;
    readonly modelId?: string;
    readonly promptDigest?: string;
  };
  /**
   * PostLLM only: the requestId of the PreLLM reservation this call settles. A settle that
   * releases or charges budget must name it, with the reservation's enforcementPoint, subjectId
   * and budget subjects; a reservation settles once and releases at most what it reserved.
   */
  readonly reservationRequestId?: string;
  /** PreLLM: `tokens`/`costMicros` reserve. PostLLM: `tokens`/`costMicros` release, `actual*` settle. */
  readonly usage?: {
    readonly currency?: 'EUR' | 'USD';
    readonly tokens?: number;
    readonly costMicros?: number;
    readonly actualTokens?: number;
    readonly actualCostMicros?: number;
  };
}

export interface GovernanceSignalReceipt {
  readonly signalId: string;
  readonly typeKey: string;
  readonly ruleId: string | null;
  readonly sourceIdentity: string;
  readonly deduplicated: boolean;
}

export interface GovernanceHookResult {
  readonly hook: GovernanceHook;
  readonly requestId: string;
  readonly outcome: GovernanceGateEffect;
  readonly winningRuleId: string | null;
  readonly winningScope: GovernanceScopeLevel | null;
  /**
   * Why a gate denied on its own: a budget limit (budget_exceeded), a reserve without a cost
   * bound under a cost budget (cost_unbounded) or a declared point no rule covers (coverage_gap).
   */
  readonly reason: 'budget_exceeded' | 'cost_unbounded' | 'coverage_gap' | null;
  readonly matchedRules: readonly {
    readonly ruleId: string;
    readonly scopeLevel: GovernanceScopeLevel;
    readonly status: GovernanceRuleStatus;
    readonly effect: GovernanceRuleEffect;
    readonly isWall: boolean;
  }[];
  readonly signals: readonly GovernanceSignalReceipt[];
  readonly decisions: readonly {
    readonly decisionId: string;
    readonly ruleId: string;
    readonly effect: GovernanceGateEffect;
    readonly auditSampled: boolean;
  }[];
  readonly budget: Readonly<Record<string, unknown>> | null;
  readonly configFingerprint: Readonly<Record<string, unknown>>;
}

export interface GovernanceDecisionRequest {
  readonly decisionId?: string;
  readonly requestId?: string;
  readonly ruleId?: string;
  readonly enforcementPoint?: string;
  readonly subjectId?: string;
  readonly predictedAnswer?: unknown;
  readonly predictedConfidence?: number;
  readonly verdictReceipt?: Readonly<Record<string, unknown>>;
  readonly signatureHex?: string;
  readonly signatureAlg?: GovernanceSignatureAlgorithm;
  readonly humanResolution?: { readonly answer: unknown; readonly note?: string };
  readonly waitId?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX = /^(?:[0-9a-f]{2})+$/;
// ML-DSA-65 signatures are 3309 bytes; ML-DSA-87 signatures are 4627 bytes (FIPS 204).
const SIGNATURE_BYTES: Readonly<Record<GovernanceSignatureAlgorithm, number>> = {
  'ML-DSA-65': 3309,
  'ML-DSA-87': 4627,
};

function fail(): never {
  throw new Error('validation_failed');
}
function bounded(value: unknown, max = 65536): Record<string, unknown> {
  const record = asRecord(value);
  if (Buffer.byteLength(JSON.stringify(record), 'utf8') > max) fail();
  return record;
}
function uuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) fail();
  return value;
}
function enforcementPoint(value: unknown): string {
  if (typeof value !== 'string' || value.length > 160 || !GOVERNANCE_ENFORCEMENT_POINT.test(value))
    fail();
  return value;
}
function nonNegInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) fail();
  return value;
}

export function isGovernanceHook(value: unknown): value is GovernanceHook {
  return typeof value === 'string' && (GOVERNANCE_HOOKS as readonly string[]).includes(value);
}

export function parseGovernanceHookRequest(
  hook: unknown,
  value: unknown,
): { hook: GovernanceHook; request: GovernanceHookRequest } {
  if (!isGovernanceHook(hook)) fail();
  const r = asRecord(value);
  assertExactKeys(r, [
    'requestId',
    'enforcementPoint',
    'subjectId',
    'agentId',
    'userId',
    'groupIds',
    'facts',
    'fingerprint',
    'reservationRequestId',
    'usage',
  ]);
  const requestId = r['requestId'];
  if (typeof requestId !== 'string' || requestId.length < 1 || requestId.length > 128) fail();
  const out: Record<string, unknown> = { requestId };
  if (r['enforcementPoint'] !== undefined)
    out['enforcementPoint'] = enforcementPoint(r['enforcementPoint']);
  if (r['subjectId'] !== undefined) out['subjectId'] = uuid(r['subjectId']);
  if (r['agentId'] !== undefined) out['agentId'] = uuid(r['agentId']);
  if (r['userId'] !== undefined) out['userId'] = uuid(r['userId']);
  if (r['groupIds'] !== undefined) {
    if (!Array.isArray(r['groupIds']) || r['groupIds'].length > 64) fail();
    out['groupIds'] = r['groupIds'].map(uuid);
  }
  if (r['facts'] !== undefined) out['facts'] = bounded(r['facts']);
  if (r['fingerprint'] !== undefined) {
    const f = asRecord(r['fingerprint']);
    assertExactKeys(f, ['agentVersionId', 'modelId', 'promptDigest']);
    for (const v of Object.values(f)) if (typeof v !== 'string' || v.length > 256) fail();
    out['fingerprint'] = f;
  }
  if (r['reservationRequestId'] !== undefined) {
    const reservation = r['reservationRequestId'];
    if (hook !== 'post-llm' || typeof reservation !== 'string') fail();
    if (reservation.length < 1 || reservation.length > 128) fail();
    out['reservationRequestId'] = reservation;
  }
  if (r['usage'] !== undefined) {
    const u = asRecord(r['usage']);
    assertExactKeys(u, ['currency', 'tokens', 'costMicros', 'actualTokens', 'actualCostMicros']);
    const usage: Record<string, unknown> = {};
    if (u['currency'] !== undefined) {
      if (u['currency'] !== 'EUR' && u['currency'] !== 'USD') fail();
      usage['currency'] = u['currency'];
    }
    for (const key of ['tokens', 'costMicros', 'actualTokens', 'actualCostMicros']) {
      if (u[key] !== undefined) usage[key] = nonNegInt(u[key]);
    }
    if (hook !== 'pre-llm' && hook !== 'post-llm') fail();
    out['usage'] = usage;
  }
  return { hook, request: out as unknown as GovernanceHookRequest };
}

export function parseGovernanceDecisionRequest(value: unknown): GovernanceDecisionRequest {
  const r = asRecord(value);
  assertExactKeys(r, [
    'decisionId',
    'requestId',
    'ruleId',
    'enforcementPoint',
    'subjectId',
    'predictedAnswer',
    'predictedConfidence',
    'verdictReceipt',
    'signatureHex',
    'signatureAlg',
    'humanResolution',
    'waitId',
  ]);
  const out: Record<string, unknown> = {};
  if (r['decisionId'] !== undefined) out['decisionId'] = uuid(r['decisionId']);
  if (r['requestId'] !== undefined) {
    if (typeof r['requestId'] !== 'string' || !r['requestId'] || r['requestId'].length > 128)
      fail();
    out['requestId'] = r['requestId'];
  }
  if (r['ruleId'] !== undefined) {
    // The Wave 2 decision and hook schemas cap the entire ruleId at 128 characters.
    // The rule_set: prefix leaves 119 for the key. For longer keys use the bare key
    // for a free-standing decision or decisionId for an existing receipt.
    if (
      typeof r['ruleId'] !== 'string' ||
      r['ruleId'].length > 128 ||
      !/^(rule_set:)?[a-z][a-z0-9._-]{1,127}$/.test(r['ruleId'])
    )
      fail();
    out['ruleId'] = r['ruleId'];
  }
  if (r['enforcementPoint'] !== undefined)
    out['enforcementPoint'] = enforcementPoint(r['enforcementPoint']);
  if (r['subjectId'] !== undefined) out['subjectId'] = uuid(r['subjectId']);
  if (
    out['decisionId'] === undefined &&
    (out['requestId'] === undefined || out['ruleId'] === undefined)
  )
    fail();
  if (r['predictedAnswer'] !== undefined) {
    if (Buffer.byteLength(JSON.stringify(r['predictedAnswer']), 'utf8') > 65536) fail();
    out['predictedAnswer'] = r['predictedAnswer'];
  }
  if (r['predictedConfidence'] !== undefined) {
    const c = r['predictedConfidence'];
    if (typeof c !== 'number' || !Number.isFinite(c) || c < 0 || c > 1) fail();
    out['predictedConfidence'] = c;
  }
  if (r['verdictReceipt'] !== undefined) out['verdictReceipt'] = bounded(r['verdictReceipt']);
  if (r['signatureHex'] !== undefined || r['signatureAlg'] !== undefined) {
    const alg = r['signatureAlg'];
    const hex = r['signatureHex'];
    if (alg !== 'ML-DSA-65' && alg !== 'ML-DSA-87') fail();
    if (typeof hex !== 'string' || !HEX.test(hex) || hex.length / 2 !== SIGNATURE_BYTES[alg])
      fail();
    out['signatureAlg'] = alg;
    out['signatureHex'] = hex;
  }
  if (r['humanResolution'] !== undefined) {
    const h = asRecord(r['humanResolution']);
    assertExactKeys(h, ['answer', 'note']);
    if (h['answer'] === undefined) fail();
    if (h['note'] !== undefined && (typeof h['note'] !== 'string' || h['note'].length > 2048))
      fail();
    out['humanResolution'] = bounded(h);
  }
  if (r['waitId'] !== undefined) out['waitId'] = uuid(r['waitId']);
  return out as GovernanceDecisionRequest;
}
