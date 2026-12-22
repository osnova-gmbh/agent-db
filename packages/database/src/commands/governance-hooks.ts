import { CommandError, queryOne, type SqlClient } from '../sql.js';

/**
 * Slice 3A commands: six lifecycle governance hooks (PreAgent, PostAgent, PreLLM, PostLLM,
 * PreTool, PostTool) and the decision-receipt recorder. Evaluation runs entirely inside one
 * PostgreSQL function (`core.evaluate_governance_hook`) so the primary gate outcome and every
 * matched `effect = 'signal'` obligation commit atomically with the caller's transaction.
 */
export const GOVERNANCE_HOOK_NAMES = [
  'pre-agent',
  'post-agent',
  'pre-llm',
  'post-llm',
  'pre-tool',
  'post-tool',
] as const;
export type GovernanceHookName = (typeof GOVERNANCE_HOOK_NAMES)[number];
export type GovernanceGateOutcome =
  | 'deny'
  | 'require_review'
  | 'require_decision'
  | 'decide_and_report'
  | 'allow';
export type GovernanceRuleEffectName = GovernanceGateOutcome | 'signal';

export interface GovernanceHookCommandInput {
  readonly requestId: string;
  readonly agentId?: string;
  readonly userId?: string;
  readonly groupIds?: readonly string[];
  readonly facts?: Readonly<Record<string, unknown>>;
  readonly fingerprint?: {
    readonly agentVersionId?: string;
    readonly modelId?: string;
    readonly promptDigest?: string;
  };
  readonly usage?: {
    readonly currency?: 'EUR' | 'USD';
    readonly tokens?: number;
    readonly costMicros?: number;
    readonly actualTokens?: number;
    readonly actualCostMicros?: number;
  };
}

export interface GovernanceSignalEmission {
  readonly signalId: string;
  readonly typeKey: string;
  readonly ruleId: string | null;
  readonly sourceIdentity: string;
  readonly deduplicated: boolean;
  readonly reason?: string;
}

export interface GovernanceHookCommandResult {
  readonly hook: GovernanceHookName;
  readonly requestId: string;
  readonly outcome: GovernanceGateOutcome;
  readonly winningRuleId: string | null;
  readonly winningScope: string | null;
  readonly reason: 'budget_exceeded' | null;
  readonly matchedRules: ReadonlyArray<{
    readonly ruleId: string;
    readonly scopeLevel: string;
    readonly status: string;
    readonly effect: GovernanceRuleEffectName;
    readonly isWall: boolean;
  }>;
  readonly signals: readonly GovernanceSignalEmission[];
  readonly decisions: ReadonlyArray<{
    readonly decisionId: string;
    readonly ruleId: string;
    readonly effect: GovernanceGateOutcome;
    readonly auditSampled: boolean;
  }>;
  readonly budget: Readonly<Record<string, unknown>> | null;
  readonly configFingerprint: Readonly<Record<string, unknown>>;
}

export interface GovernanceDecisionCommandInput {
  readonly decisionId?: string;
  readonly requestId?: string;
  readonly ruleId?: string;
  readonly predictedAnswer?: unknown;
  readonly predictedConfidence?: number;
  readonly verdictReceipt?: Readonly<Record<string, unknown>>;
  readonly signatureHex?: string;
  readonly signatureAlg?: 'ML-DSA-65' | 'ML-DSA-87';
  readonly humanResolution?: { readonly answer: unknown; readonly note?: string };
  readonly waitId?: string;
}

export interface GovernanceDecisionReadResult {
  readonly decisionId: string;
  readonly requestId: string;
  readonly ruleId: string;
  readonly status: 'pending' | 'resolved';
  readonly waitId: string | null;
  readonly humanResolution: Readonly<Record<string, unknown>> | null;
  readonly resolvedAt: string | null;
}

export interface GovernanceDecisionCommandResult {
  readonly decisionId: string;
  readonly requestId: string;
  readonly ruleId: string;
  readonly status: 'pending' | 'resolved';
  readonly auditSampled: boolean;
  readonly auditMiss: boolean | null;
  readonly waitSatisfied: boolean;
  readonly signals: readonly GovernanceSignalEmission[];
  readonly sampleRatePpm: number;
}

export interface GovernanceRuleInput {
  readonly ruleId: string;
  readonly scopeLevel: 'system' | 'tenant' | 'agent_group' | 'agent' | 'agent_user';
  readonly scopeGroupId?: string;
  readonly scopeAgentId?: string;
  readonly scopeUserId?: string;
  readonly hookPoints: readonly GovernanceHookName[];
  readonly match?: Readonly<Record<string, unknown>>;
  readonly effect: GovernanceRuleEffectName;
  readonly emitSignals?: ReadonlyArray<Readonly<Record<string, unknown>>>;
  readonly rationale: string;
  readonly isWall?: boolean;
  readonly status?: 'trial' | 'active' | 'retired';
  readonly expiresAt?: string;
  readonly ablateOnModelChange?: boolean;
  readonly ablationIdleDays?: number;
  readonly createdModelId?: string;
}

export type GovernanceRuleRow = {
  readonly ruleId: string;
  readonly scopeLevel: string;
  readonly status: string;
  readonly isWall: boolean;
  readonly hitCount: number;
  readonly lastHitAt: string | null;
};

function isHook(value: string): value is GovernanceHookName {
  return (GOVERNANCE_HOOK_NAMES as readonly string[]).includes(value);
}

async function callJson(client: SqlClient, sql: string, values: unknown[]): Promise<unknown> {
  // queryOne maps core.fail_closed codes (validation_failed, permission_denied, ...) to CommandError.
  const row = await queryOne<{ result: unknown }>(client, sql, values);
  return row?.result;
}

/** Evaluates one lifecycle hook for the transaction's tenant (agentdb.* GUCs must be pinned). */
export async function evaluateGovernanceHook(
  client: SqlClient,
  hook: string,
  input: GovernanceHookCommandInput,
): Promise<GovernanceHookCommandResult> {
  if (!isHook(hook)) throw new CommandError('validation_failed', 'unknown governance hook');
  const result = await callJson(
    client,
    'SELECT core.evaluate_governance_hook($1, $2::jsonb) AS result',
    [hook, JSON.stringify(input)],
  );
  return result as GovernanceHookCommandResult;
}

/** Records a prediction, verdict receipt or human resolution; emits calibration/audit signals. */
export async function recordGovernanceDecision(
  client: SqlClient,
  input: GovernanceDecisionCommandInput,
): Promise<GovernanceDecisionCommandResult> {
  const result = await callJson(
    client,
    'SELECT core.record_governance_decision($1::jsonb) AS result',
    [JSON.stringify(input)],
  );
  return result as GovernanceDecisionCommandResult;
}

/** `GET /v1/governance/decisions/{decisionId}`: one decision with its human resolution. */
export async function getGovernanceDecision(
  client: SqlClient,
  input: { readonly decisionId: string },
): Promise<GovernanceDecisionReadResult> {
  const result = await callJson(client, 'SELECT core.get_governance_decision($1::uuid) AS result', [
    input.decisionId,
  ]);
  return result as GovernanceDecisionReadResult;
}

/** Emits `policy.ablation_candidate` notices for expired/unused/model-changed non-wall rules. */
export async function scanGovernanceAblation(
  client: SqlClient,
  input: { readonly requestId: string; readonly modelId?: string },
): Promise<readonly GovernanceSignalEmission[]> {
  const result = await callJson(
    client,
    `SELECT core.scan_governance_ablation(core.current_tenant_id(), $1, $2, '{}'::jsonb) AS result`,
    [input.modelId ?? null, input.requestId],
  );
  return result as GovernanceSignalEmission[];
}

/** Inserts one governance rule in the lattice (tenant rules use the pinned tenant GUC). */
export async function createGovernanceRule(
  client: SqlClient,
  input: GovernanceRuleInput,
): Promise<GovernanceRuleRow> {
  const row = await queryOne<GovernanceRuleRow>(
    client,
    `INSERT INTO core.governance_rules (
       tenant_id, rule_id, scope_level, scope_group_id, scope_agent_id, scope_user_id,
       hook_points, match, effect, emit_signals, rationale, is_wall, status, expires_at,
       ablate_on_model_change, ablation_idle_days, created_model_id
     ) VALUES (
       CASE WHEN $2 = 'system' THEN NULL ELSE core.current_tenant_id() END,
       $1, $2, $3, $4, $5, $6::text[], $7::jsonb, $8, $9::jsonb, $10, $11, $12, $13,
       $14, $15, $16
     )
     RETURNING rule_id AS "ruleId", scope_level AS "scopeLevel", status,
               is_wall AS "isWall", hit_count::int AS "hitCount", last_hit_at AS "lastHitAt"`,
    [
      input.ruleId,
      input.scopeLevel,
      input.scopeGroupId ?? null,
      input.scopeAgentId ?? null,
      input.scopeUserId ?? null,
      [...input.hookPoints],
      JSON.stringify(input.match ?? {}),
      input.effect,
      JSON.stringify(input.emitSignals ?? []),
      input.rationale,
      input.isWall ?? false,
      input.status ?? 'active',
      input.expiresAt ?? null,
      input.ablateOnModelChange ?? false,
      input.ablationIdleDays ?? 30,
      input.createdModelId ?? null,
    ],
  );
  if (!row) throw new CommandError('internal_error', 'governance rule insert returned no row');
  return row;
}

const HOOK_COMMAND_PREFIX = 'governance.hook.';
export const GOVERNANCE_HOOK_COMMANDS: readonly string[] = [
  ...GOVERNANCE_HOOK_NAMES.map((h) => `${HOOK_COMMAND_PREFIX}${h}`),
  'governance.decision.record',
];

/** Dispatches `governance.hook.<hook>` and `governance.decision.record` (W2-INT wires routes). */
export function dispatchGovernanceHookCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  if (name === 'governance.decision.record') {
    return recordGovernanceDecision(client, input as unknown as GovernanceDecisionCommandInput);
  }
  if (name.startsWith(HOOK_COMMAND_PREFIX)) {
    const hook = name.slice(HOOK_COMMAND_PREFIX.length);
    if (!isHook(hook)) return undefined;
    return evaluateGovernanceHook(client, hook, input as unknown as GovernanceHookCommandInput);
  }
  return undefined;
}
