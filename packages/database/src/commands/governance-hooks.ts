import { hashAttemptToken } from '../attempt-credential.js';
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
  readonly enforcementPoint?: string;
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
  /** PostLLM: the requestId of the PreLLM reservation the settle consumes. */
  readonly reservationRequestId?: string;
  /** Set by the attempt path only: part of the reservation's budget subjects. */
  readonly attemptId?: string;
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
  readonly reason: 'budget_exceeded' | 'cost_unbounded' | 'coverage_gap' | null;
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
  readonly enforcementPoint?: string;
  readonly subjectId?: string;
  readonly predictedAnswer?: unknown;
  readonly predictedConfidence?: number;
  readonly verdictReceipt?: Readonly<Record<string, unknown>>;
  readonly signatureHex?: string;
  readonly signatureAlg?: 'ML-DSA-65' | 'ML-DSA-87';
  readonly humanResolution?: { readonly answer: unknown; readonly note?: string };
  readonly waitId?: string;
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
  /** The stored human resolution once resolved (null while pending). */
  readonly humanResolution: { readonly answer: unknown; readonly note?: string } | null;
  readonly resolvedAt: string | null;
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
  // The stored outcome is read before the budget is reserved or settled. Concurrent calls with
  // one outcome identity wait here, so the later one reads the committed outcome and replays
  // it instead of reserving or settling a second time.
  if (input.enforcementPoint !== undefined)
    await queryOne(
      client,
      `SELECT pg_advisory_xact_lock(hashtextextended(concat_ws(':', 'agentdb.governance-outcome',
         current_setting('agentdb.tenant_id', true), $1::text, $2::text, lower($3::text)), 0))`,
      [input.requestId, input.enforcementPoint, input.subjectId ?? '-'],
    );
  const result = (await callJson(
    client,
    'SELECT core.evaluate_governance_hook($1, $2::jsonb) AS result',
    [hook, JSON.stringify(input)],
  )) as GovernanceHookCommandResult & { readonly replayed?: boolean };
  // An outcome replays per (requestId, enforcementPoint, subjectId). A reserve and its settle
  // must use distinct requestIds: a settle that met the stored reserve would never settle.
  if (result.replayed === true && result.hook !== hook)
    throw new CommandError('idempotency_conflict', 'requestId was used by another hook');
  return result;
}

/** Records a prediction, verdict receipt or human resolution; emits calibration/audit signals. */
export async function recordGovernanceDecision(
  client: SqlClient,
  input: GovernanceDecisionCommandInput,
): Promise<GovernanceDecisionCommandResult> {
  return recordDecision(client, input);
}

async function recordDecision(
  client: SqlClient,
  input: GovernanceDecisionCommandInput,
  context?: GovernanceAttemptContext,
): Promise<GovernanceDecisionCommandResult> {
  // Only a verified attempt supplies binding scope. Never take it from a client payload.
  const scope = context && { agent: context.installationId, groups: context.groupIds };
  const result = await callJson(
    client,
    'SELECT core.record_governance_decision($1::jsonb) AS result',
    [JSON.stringify({ ...input, bindingScope: scope })],
  );
  return result as GovernanceDecisionCommandResult;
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

/**
 * The attempt credential of a worker that calls a governance route inside a claimed attempt
 * (auth class `clientOrAttempt`). The API edge sets it from the verified request identity; a
 * request body can never carry it.
 */
export interface GovernanceAttemptCredential {
  readonly attemptId: string;
  readonly attemptToken: string;
  readonly workerPrincipalId: string;
}

export interface GovernanceAttemptContext extends Record<string, unknown> {
  readonly attemptId: string;
  readonly runId: string;
  readonly caseId: string | null;
  readonly taskId: string | null;
  readonly installationId: string;
  readonly groupIds: readonly string[];
  readonly tenantBound: boolean;
  readonly current: boolean;
}

/**
 * Verifies the attempt once more inside this transaction (token digest, worker principal,
 * worker, lifecycle 'active', unexpired lease) and reads what binds the call to it: the queue
 * row must still be claimed at the attempt's generation, the attempt's tenant must be the
 * transaction tenant, and the agent is the queue item's installation with the active groups of
 * the installation principal (budget scope 'agent' is keyed by installation id).
 */
const ATTEMPT_CONTEXT_SQL = `SELECT v.attempt_id AS "attemptId", v.run_id AS "runId",
       q.case_id AS "caseId", q.task_id AS "taskId", q.installation_id AS "installationId",
       ARRAY(SELECT m.group_id::text FROM core.agent_group_members m
               JOIN core.agent_groups g ON g.tenant_id = m.tenant_id AND g.group_id = m.group_id
              WHERE m.tenant_id = v.tenant_id AND m.principal_id = i.principal_id
                AND m.revoked_at IS NULL AND g.lifecycle = 'active'
              ORDER BY m.group_id) AS "groupIds",
       v.tenant_id IS NOT DISTINCT FROM core.current_tenant_id() AS "tenantBound",
       (q.state = 'claimed' AND q.generation = v.generation) AS "current"
  FROM core.verify_worker_attempt($1::uuid, $2::bytea, $3::uuid, false) v
  JOIN core.queue q ON q.tenant_id = v.tenant_id AND q.item_id = v.work_item_id
  JOIN core.agent_installations i
    ON i.tenant_id = q.tenant_id AND i.installation_id = q.installation_id`;

/** A subject belongs to the attempt's run: the run itself or one of its executions. */
const SUBJECT_OF_RUN_SQL = `SELECT ($1::uuid = $2::uuid OR EXISTS (
    SELECT 1 FROM core.executions e
     WHERE e.tenant_id = core.current_tenant_id() AND e.execution_id = $1::uuid
       AND e.run_id = $2::uuid AND ($3::uuid IS NULL OR e.attempt_id = $3::uuid))) AS "owned"`;

export function attemptCredential(value: unknown): GovernanceAttemptCredential {
  const record = value as Partial<GovernanceAttemptCredential> | undefined;
  if (
    typeof record?.attemptId !== 'string' ||
    typeof record.attemptToken !== 'string' ||
    !record.attemptToken.trim() ||
    typeof record.workerPrincipalId !== 'string'
  )
    throw new CommandError('authentication_required', 'attempt credential');
  return record as GovernanceAttemptCredential;
}

export async function attemptContext(
  client: SqlClient,
  credential: GovernanceAttemptCredential,
): Promise<GovernanceAttemptContext> {
  const row = await queryOne<GovernanceAttemptContext>(client, ATTEMPT_CONTEXT_SQL, [
    credential.attemptId,
    hashAttemptToken(credential.attemptToken),
    credential.workerPrincipalId,
  ]);
  if (!row) throw new CommandError('stale_attempt', 'invalid or expired attempt credential');
  if (!row.tenantBound) throw new CommandError('permission_denied', 'attempt tenant');
  if (!row.current) throw new CommandError('stale_attempt', 'superseded attempt generation');
  return row;
}

export async function subjectOfRun(
  client: SqlClient,
  context: GovernanceAttemptContext,
  subjectId: string,
  attemptOnly: boolean,
): Promise<boolean> {
  const row = await queryOne<{ owned: boolean }>(client, SUBJECT_OF_RUN_SQL, [
    subjectId,
    context.runId,
    attemptOnly ? context.attemptId : null,
  ]);
  return row?.owned === true;
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  const left = new Set(a.map((id) => id.toLowerCase()));
  const right = new Set(b.map((id) => id.toLowerCase()));
  return left.size === right.size && [...left].every((id) => right.has(id));
}

/**
 * A hook called through attempt auth reserves and settles only for the attempt: the agent and
 * its groups come from the attempt's installation (a body agentId or groupIds that differ are
 * refused), and the subject is the attempt's own execution or its run (the run when omitted),
 * so the stored outcome, its replay and any decision receipt belong to that run. The attempt id
 * joins the budget subjects, so only the attempt that reserved settles the reservation.
 */
async function evaluateAttemptHook(
  client: SqlClient,
  hook: string,
  input: Record<string, unknown>,
): Promise<GovernanceHookCommandResult> {
  const { attempt, ...request } = input as unknown as GovernanceHookCommandInput & {
    attempt?: unknown;
  };
  const context = await attemptContext(client, attemptCredential(attempt));
  if (request.agentId !== undefined && request.agentId.toLowerCase() !== context.installationId)
    throw new CommandError('permission_denied', 'agentId is not the attempt installation');
  if (request.groupIds !== undefined && !sameIds(request.groupIds, context.groupIds))
    throw new CommandError('permission_denied', 'groupIds are not the installation groups');
  const subjectId = request.subjectId?.toLowerCase() ?? context.runId;
  if (subjectId !== context.runId && !(await subjectOfRun(client, context, subjectId, true)))
    throw new CommandError('permission_denied', 'subjectId is not the attempt execution');
  const { groupIds: _groups, ...rest } = request;
  void _groups;
  return evaluateGovernanceHook(client, hook, {
    ...rest,
    agentId: context.installationId,
    ...(context.groupIds.length > 0 ? { groupIds: [...context.groupIds] } : {}),
    subjectId,
    attemptId: context.attemptId,
  });
}

/**
 * A decision recorded or read through attempt auth belongs to the attempt's run: its subject is
 * the run or one of the run's executions (the run when a new decision names none), and a wait it
 * links is a wait of the attempt's run, case or task. A decision of another run, or one without
 * a subject, is not found. A worker never resolves a decision. Any attempt of the run reads the
 * stored resolution, so a continuation claimed by another worker of the pool reads it whether or
 * not that worker shares the recorder's principal.
 */
async function recordAttemptDecision(
  client: SqlClient,
  input: Record<string, unknown>,
): Promise<GovernanceDecisionCommandResult> {
  const { attempt, ...request } = input as GovernanceDecisionCommandInput & { attempt?: unknown };
  const context = await attemptContext(client, attemptCredential(attempt));
  if (request.humanResolution !== undefined)
    throw new CommandError('permission_denied', 'a worker does not resolve a governance decision');
  let subjectId = request.subjectId?.toLowerCase();
  if (request.decisionId !== undefined) {
    const stored = await queryOne<{ subjectId: string | null }>(
      client,
      `SELECT d.subject_id::text AS "subjectId" FROM core.governance_decisions d
        WHERE d.tenant_id = core.current_tenant_id() AND d.decision_id = $1::uuid`,
      [request.decisionId],
    );
    if (
      !stored?.subjectId ||
      (subjectId !== undefined && subjectId !== stored.subjectId) ||
      !(await subjectOfRun(client, context, stored.subjectId, false))
    )
      throw new CommandError('not_found', 'governance decision');
  } else {
    subjectId ??= context.runId;
    if (subjectId !== context.runId && !(await subjectOfRun(client, context, subjectId, false)))
      throw new CommandError('permission_denied', 'subjectId is not of the attempt run');
  }
  if (request.waitId !== undefined) {
    const wait = await queryOne<{ owned: boolean }>(
      client,
      `SELECT (w.run_id = $2::uuid OR w.case_id = $3::uuid OR w.task_id = $4::uuid) AS "owned"
         FROM core.waits w WHERE w.tenant_id = core.current_tenant_id() AND w.wait_id = $1::uuid`,
      [request.waitId, context.runId, context.caseId, context.taskId],
    );
    if (wait?.owned !== true)
      throw new CommandError('permission_denied', 'waitId is not a wait of the attempt run');
  }
  const result = await recordDecision(
    client,
    request.decisionId === undefined && subjectId !== undefined
      ? { ...request, subjectId }
      : request,
    context,
  );
  const resolution = await queryOne<{
    r: Pick<GovernanceDecisionCommandResult, 'humanResolution' | 'resolvedAt'>;
  }>(
    client,
    `SELECT jsonb_build_object('humanResolution', d.human_resolution, 'resolvedAt', d.resolved_at) AS r
       FROM core.governance_decisions d
      WHERE d.tenant_id = core.current_tenant_id() AND d.decision_id = $1::uuid`,
    [result.decisionId],
  );
  return { ...result, ...(resolution?.r ?? { humanResolution: null, resolvedAt: null }) };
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
  const viaAttempt = input['attempt'] !== undefined;
  if (name === 'governance.decision.record') {
    if (viaAttempt) return recordAttemptDecision(client, input);
    return recordGovernanceDecision(client, input as unknown as GovernanceDecisionCommandInput);
  }
  if (name.startsWith(HOOK_COMMAND_PREFIX)) {
    const hook = name.slice(HOOK_COMMAND_PREFIX.length);
    if (!isHook(hook)) return undefined;
    if (viaAttempt) return evaluateAttemptHook(client, hook, input);
    return evaluateGovernanceHook(client, hook, input as unknown as GovernanceHookCommandInput);
  }
  return undefined;
}
