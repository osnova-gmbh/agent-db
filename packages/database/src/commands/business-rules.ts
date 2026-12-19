import { CommandError, queryOne, type SqlClient } from '../sql.js';
import {
  RuleValidationError,
  contentDigestHex,
  evaluateEffective,
  effectiveEtag,
  parseFactsSchema,
  parseRuleAst,
  resolveEffective,
  sha256Hex,
  versionEtag,
  type EffectiveVersion,
  type FactBag,
  type FactsSchema,
  type RuleEffect,
  type RuleEvaluationResult,
  type RuleExpr,
  type ScopeLevel,
  RULE_EFFECTS,
  SCOPE_LEVELS,
} from './business-rules-engine.js';

/**
 * Slice 3B commands/queries over `core.business_rule_{sets,versions,bindings}` (created by the
 * 3A migration). Writes run in the request's write transaction with the `agentdb.*` GUCs pinned,
 * so row-level security keeps every tenant inside its own sets. Reads are plain SELECTs and are
 * safe inside `readOnlyUnitOfWork` (zero XID, zero WAL).
 */
export interface PublishBusinessRuleInput {
  readonly setKey: string;
  readonly displayName?: string;
  readonly factsSchema: unknown;
  readonly ruleAst: unknown;
  readonly effect: RuleEffect;
  readonly isWall?: boolean;
  readonly rationale: string;
  /** Platform route only: publish into the system (tenant-less) namespace. */
  readonly system?: boolean;
}
export interface BusinessRuleVersionResource {
  readonly setId: string;
  readonly setKey: string;
  readonly versionId: string;
  readonly version: number;
  readonly effect: RuleEffect;
  readonly isWall: boolean;
  readonly etag: string;
  readonly contentSha256: string;
  readonly replayed: boolean;
}
export interface BindBusinessRuleInput {
  readonly versionId: string;
  readonly scopeLevel: ScopeLevel;
  readonly groupId?: string;
  readonly agentId?: string;
  readonly userId?: string;
  readonly active?: boolean;
}
export interface BusinessRuleBindingResource {
  readonly bindingId: string | null;
  readonly versionId: string;
  readonly setKey: string;
  readonly scopeLevel: ScopeLevel;
  readonly active: boolean;
  readonly replaced: readonly string[];
}
export interface ActiveRulesQuery {
  readonly setKey?: string;
  readonly agentId?: string;
  readonly userId?: string;
  readonly groupIds?: readonly string[];
}
export interface ActiveBusinessRules {
  readonly etag: string;
  readonly items: readonly {
    readonly bindingId: string;
    readonly setKey: string;
    readonly versionId: string;
    readonly version: number;
    readonly scopeLevel: ScopeLevel;
    readonly isWall: boolean;
    readonly effect: RuleEffect;
    readonly rationale: string;
    readonly etag: string;
    readonly factsSchema: FactsSchema;
    readonly ruleAst: RuleExpr;
  }[];
}
export interface EvaluateBusinessRulesInput extends ActiveRulesQuery {
  readonly facts: FactBag;
}

function invalid(error: unknown): never {
  if (error instanceof RuleValidationError)
    throw new CommandError('validation_failed', error.detail);
  throw error;
}
function advisoryKey(parts: readonly string[]): string {
  return parts.join('|');
}

/** Publishes the next immutable version of a set; identical content replays the latest version. */
export async function publishBusinessRule(
  client: SqlClient,
  input: PublishBusinessRuleInput,
): Promise<BusinessRuleVersionResource> {
  if (!RULE_EFFECTS.includes(input.effect)) throw new CommandError('validation_failed', 'effect');
  let factsSchema: FactsSchema;
  let ruleAst: RuleExpr;
  try {
    factsSchema = parseFactsSchema(input.factsSchema);
    ruleAst = parseRuleAst(input.ruleAst, factsSchema);
  } catch (error) {
    return invalid(error);
  }
  const isWall = input.isWall ?? false;
  const contentHex = contentDigestHex({
    factsSchema,
    ruleAst,
    effect: input.effect,
    isWall,
    rationale: input.rationale,
  });
  const system = input.system === true;
  // Serialize concurrent publishers of the same set; UNIQUE (set_id, version) is the backstop.
  await client.query(
    `SELECT pg_advisory_xact_lock(
       hashtextextended($1 || '|' || COALESCE(core.current_tenant_id()::text, ''), 0)) AS locked`,
    [advisoryKey(['business-rule-set', system ? 'system' : 'tenant', input.setKey])],
  );
  const tenantExpr = system ? 'NULL::uuid' : 'core.current_tenant_id()';
  let set = await queryOne<{ setId: string }>(
    client,
    `SELECT set_id AS "setId" FROM core.business_rule_sets
      WHERE set_key = $1 AND tenant_id IS NOT DISTINCT FROM ${tenantExpr}`,
    [input.setKey],
  );
  if (!set) {
    set = await queryOne<{ setId: string }>(
      client,
      `INSERT INTO core.business_rule_sets (tenant_id, set_key, display_name)
       VALUES (${tenantExpr}, $1, $2) RETURNING set_id AS "setId"`,
      [input.setKey, input.displayName ?? input.setKey],
    );
  }
  if (!set) throw new CommandError('internal_error', 'business rule set insert returned no row');
  const latest = await queryOne<{
    versionId: string;
    version: number;
    contentSha256: string;
    etag: string;
    effect: RuleEffect;
    isWall: boolean;
  }>(
    client,
    `SELECT version_id AS "versionId", version, encode(content_sha256, 'hex') AS "contentSha256",
            etag, effect, is_wall AS "isWall"
       FROM core.business_rule_versions WHERE set_id = $1 ORDER BY version DESC LIMIT 1`,
    [set.setId],
  );
  if (latest && latest.contentSha256 === contentHex) {
    return {
      setId: set.setId,
      setKey: input.setKey,
      versionId: latest.versionId,
      version: latest.version,
      effect: latest.effect,
      isWall: latest.isWall,
      etag: latest.etag,
      contentSha256: latest.contentSha256,
      replayed: true,
    };
  }
  const version = (latest?.version ?? 0) + 1;
  const etag = versionEtag(input.setKey, version, contentHex);
  const row = await queryOne<{ versionId: string }>(
    client,
    `INSERT INTO core.business_rule_versions (
       set_id, tenant_id, version, facts_schema, rule_ast, effect, is_wall, rationale, etag,
       content_sha256, published_by
     ) VALUES ($1, ${tenantExpr}, $2, $3::jsonb, $4::jsonb, $5, $6, $7, $8,
               decode($9, 'hex'), core.current_principal_id())
     RETURNING version_id AS "versionId"`,
    [
      set.setId,
      version,
      JSON.stringify(factsSchema),
      JSON.stringify(ruleAst),
      input.effect,
      isWall,
      input.rationale,
      etag,
      contentHex,
    ],
  );
  if (!row)
    throw new CommandError('internal_error', 'business rule version insert returned no row');
  return {
    setId: set.setId,
    setKey: input.setKey,
    versionId: row.versionId,
    version,
    effect: input.effect,
    isWall,
    etag,
    contentSha256: contentHex,
    replayed: false,
  };
}

/**
 * Binds (or, with `active: false`, unbinds) a published version at one scope target. Binding a
 * different version of the same set at the same target atomically supersedes the previous one;
 * a bound wall version can never be superseded or unbound.
 */
export async function bindBusinessRule(
  client: SqlClient,
  input: BindBusinessRuleInput,
): Promise<BusinessRuleBindingResource> {
  if (!SCOPE_LEVELS.includes(input.scopeLevel))
    throw new CommandError('validation_failed', 'scopeLevel');
  const active = input.active ?? true;
  const version = await queryOne<{
    versionId: string;
    setId: string;
    setKey: string;
    tenantId: string | null;
    status: string;
    isWall: boolean;
  }>(
    client,
    `SELECT v.version_id AS "versionId", v.set_id AS "setId", s.set_key AS "setKey",
            v.tenant_id AS "tenantId", v.status, v.is_wall AS "isWall"
       FROM core.business_rule_versions v
       JOIN core.business_rule_sets s ON s.set_id = v.set_id
      WHERE v.version_id = $1::uuid`,
    [input.versionId],
  );
  if (!version) throw new CommandError('not_found', 'business rule version');
  if (version.status !== 'published')
    throw new CommandError('invalid_transition', 'business rule version is retired');
  const system = input.scopeLevel === 'system';
  if (system && version.tenantId !== null)
    throw new CommandError('validation_failed', 'tenant versions cannot bind at system scope');
  const tenantExpr = system ? 'NULL::uuid' : 'core.current_tenant_id()';
  const group = input.scopeLevel === 'agent_group' ? (input.groupId ?? null) : null;
  const agent =
    input.scopeLevel === 'agent' || input.scopeLevel === 'agent_user'
      ? (input.agentId ?? null)
      : null;
  const user = input.scopeLevel === 'agent_user' ? (input.userId ?? null) : null;
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0)) AS locked`, [
    advisoryKey(['business-rule-bind', version.setId]),
  ]);
  const scopeMatch = `b.tenant_id IS NOT DISTINCT FROM ${tenantExpr}
     AND b.scope_level = $2
     AND b.scope_group_id IS NOT DISTINCT FROM $3::uuid
     AND b.scope_agent_id IS NOT DISTINCT FROM $4::uuid
     AND b.scope_user_id IS NOT DISTINCT FROM $5::uuid`;
  const scopeValues = [version.setId, input.scopeLevel, group, agent, user];
  const current = (
    await client.query<{ bindingId: string; versionId: string; isWall: boolean }>(
      `SELECT b.binding_id AS "bindingId", b.version_id AS "versionId", v.is_wall AS "isWall"
         FROM core.business_rule_bindings b
         JOIN core.business_rule_versions v ON v.version_id = b.version_id
        WHERE b.active AND v.set_id = $1::uuid AND ${scopeMatch}
        ORDER BY b.bound_at, b.binding_id`,
      scopeValues,
    )
  ).rows;
  const sameVersion = current.find((c) => c.versionId === version.versionId);
  const others = current.filter((c) => c.versionId !== version.versionId);
  if (active) {
    if (others.some((c) => c.isWall))
      throw new CommandError('invalid_transition', 'a bound wall rule cannot be superseded');
    const replaced: string[] = [];
    for (const old of others) {
      await client.query(
        `UPDATE core.business_rule_bindings SET active = false WHERE binding_id = $1::uuid`,
        [old.bindingId],
      );
      replaced.push(old.bindingId);
    }
    if (sameVersion) {
      return {
        bindingId: sameVersion.bindingId,
        versionId: version.versionId,
        setKey: version.setKey,
        scopeLevel: input.scopeLevel,
        active: true,
        replaced,
      };
    }
    const row = await queryOne<{ bindingId: string }>(
      client,
      `INSERT INTO core.business_rule_bindings (
         tenant_id, version_id, scope_level, scope_group_id, scope_agent_id, scope_user_id,
         active, bound_by
       ) VALUES (${tenantExpr}, $1::uuid, $2, $3::uuid, $4::uuid, $5::uuid, true,
                 core.current_principal_id())
       RETURNING binding_id AS "bindingId"`,
      [version.versionId, input.scopeLevel, group, agent, user],
    );
    if (!row)
      throw new CommandError('internal_error', 'business rule binding insert returned no row');
    return {
      bindingId: row.bindingId,
      versionId: version.versionId,
      setKey: version.setKey,
      scopeLevel: input.scopeLevel,
      active: true,
      replaced,
    };
  }
  if (!sameVersion)
    return {
      bindingId: null,
      versionId: version.versionId,
      setKey: version.setKey,
      scopeLevel: input.scopeLevel,
      active: false,
      replaced: [],
    };
  if (sameVersion.isWall)
    throw new CommandError('invalid_transition', 'a bound wall rule cannot be unbound');
  await client.query(
    `UPDATE core.business_rule_bindings SET active = false WHERE binding_id = $1::uuid`,
    [sameVersion.bindingId],
  );
  return {
    bindingId: sameVersion.bindingId,
    versionId: version.versionId,
    setKey: version.setKey,
    scopeLevel: input.scopeLevel,
    active: false,
    replaced: [],
  };
}

interface CandidateRow {
  bindingId: string;
  setKey: string;
  versionId: string;
  version: number;
  scopeLevel: ScopeLevel;
  groupId: string | null;
  agentId: string | null;
  userId: string | null;
  boundAt: string;
  isWall: boolean;
  effect: RuleEffect;
  rationale: string;
  etag: string;
  factsSchema: FactsSchema;
  ruleAst: RuleExpr;
}

/** Loads the effective (override-resolved) active versions for a scope. Read-only SQL. */
export async function loadEffectiveRules(
  client: SqlClient,
  query: ActiveRulesQuery,
): Promise<EffectiveVersion[]> {
  const rows = (
    await client.query<CandidateRow & Record<string, unknown>>(
      `SELECT b.binding_id AS "bindingId", s.set_key AS "setKey", v.version_id AS "versionId",
              v.version, b.scope_level AS "scopeLevel", b.scope_group_id AS "groupId",
              b.scope_agent_id AS "agentId", b.scope_user_id AS "userId",
              to_char(b.bound_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "boundAt",
              v.is_wall AS "isWall", v.effect, v.rationale, v.etag,
              v.facts_schema AS "factsSchema", v.rule_ast AS "ruleAst"
         FROM core.business_rule_bindings b
         JOIN core.business_rule_versions v ON v.version_id = b.version_id
         JOIN core.business_rule_sets s ON s.set_id = v.set_id
        WHERE b.active AND v.status = 'published'
          AND ($1::text IS NULL OR s.set_key = $1)
          AND (b.tenant_id IS NULL OR b.tenant_id = core.current_tenant_id())
          AND (
            b.scope_level IN ('system', 'tenant')
            OR (b.scope_level = 'agent_group' AND b.scope_group_id = ANY($2::uuid[]))
            OR (b.scope_level = 'agent' AND b.scope_agent_id = $3::uuid)
            OR (b.scope_level = 'agent_user'
                AND b.scope_agent_id = $3::uuid AND b.scope_user_id = $4::uuid)
          )
        ORDER BY s.set_key, b.bound_at, b.binding_id`,
      [
        query.setKey ?? null,
        [...(query.groupIds ?? [])],
        query.agentId ?? null,
        query.userId ?? null,
      ],
    )
  ).rows;
  return resolveEffective(
    rows.map((r) => ({
      bindingId: r.bindingId,
      setKey: r.setKey,
      versionId: r.versionId,
      version: r.version,
      scopeLevel: r.scopeLevel,
      scopeKey: `${r.scopeLevel}:${r.groupId ?? ''}:${r.agentId ?? ''}:${r.userId ?? ''}`,
      boundAt: r.boundAt,
      isWall: r.isWall,
      effect: r.effect,
      rationale: r.rationale,
      etag: r.etag,
      factsSchema: r.factsSchema,
      ruleAst: r.ruleAst,
    })),
  );
}

/** The effective rule set for a scope, with a strong content etag for conditional GETs. */
export async function getActiveBusinessRules(
  client: SqlClient,
  query: ActiveRulesQuery,
): Promise<ActiveBusinessRules> {
  const effective = await loadEffectiveRules(client, query);
  return {
    etag: effectiveEtag(effective),
    items: effective.map((e) => ({
      bindingId: e.bindingId,
      setKey: e.setKey,
      versionId: e.versionId,
      version: e.version,
      scopeLevel: e.scopeLevel,
      isWall: e.isWall,
      effect: e.effect,
      rationale: e.rationale,
      etag: e.etag,
      factsSchema: e.factsSchema,
      ruleAst: e.ruleAst,
    })),
  };
}

/** Deterministic evaluation of the effective rules against typed facts. Read-only. */
export async function evaluateBusinessRules(
  client: SqlClient,
  input: EvaluateBusinessRulesInput,
): Promise<RuleEvaluationResult> {
  const effective = await loadEffectiveRules(client, input);
  try {
    return evaluateEffective(effective, input.facts);
  } catch (error) {
    return invalid(error);
  }
}

/** Versioned identity of the evaluation semantics; part of every shadow-hit fingerprint. */
export const BUSINESS_RULE_ENGINE_SPEC = 'agentdb.business-rules.v1';

export interface RecordShadowHitsInput extends EvaluateBusinessRulesInput {
  /** Request identity of the evaluation; dedupes one signal per (request, rule version). */
  readonly requestId: string;
}
export interface ShadowHitSignal {
  readonly setKey: string;
  readonly versionId: string;
  readonly signalId: string;
  readonly typeKey: string;
  readonly ruleId: string | null;
  readonly sourceIdentity: string;
  readonly deduplicated: boolean;
}
export interface RecordedEvaluationResult extends Omit<RuleEvaluationResult, 'signals'> {
  readonly signals: readonly ShadowHitSignal[];
  readonly configFingerprint: Readonly<Record<string, string>>;
}

/**
 * Write-path evaluation for `effect = 'signal'` shadow trials: re-evaluates the effective rules
 * inside the write transaction (so callers cannot forge hits) and emits one deduplicated,
 * fingerprinted `policy.shadow_hit` governance signal per matched signal rule version.
 * Gate outcomes are identical to {@link evaluateBusinessRules}; signal rules never gate.
 */
export async function recordShadowHits(
  client: SqlClient,
  input: RecordShadowHitsInput,
): Promise<RecordedEvaluationResult> {
  if (
    typeof input.requestId !== 'string' ||
    input.requestId.length < 1 ||
    input.requestId.length > 128
  )
    throw new CommandError('validation_failed', 'requestId');
  const effective = await loadEffectiveRules(client, input);
  let result: RuleEvaluationResult;
  try {
    result = evaluateEffective(effective, input.facts);
  } catch (error) {
    return invalid(error);
  }
  const configFingerprint: Record<string, string> = {
    policy_set_digest: result.etag,
    hook_spec_digest: sha256Hex(BUSINESS_RULE_ENGINE_SPEC),
  };
  const signals: ShadowHitSignal[] = [];
  for (const item of result.items) {
    if (!item.matched || item.effect !== 'signal') continue;
    const emitted = await queryOne<{ result: Omit<ShadowHitSignal, 'setKey' | 'versionId'> }>(
      client,
      `SELECT core.emit_governance_signal(
         core.current_tenant_id(), 'policy.shadow_hit', $1, 'low', 'automatic_retry',
         ARRAY['policy_audit', 'learning'], 'owner_audit', 'BUSINESS_RULE_SHADOW_HIT',
         $2, $3, $4::jsonb, $5::jsonb, $6::jsonb
       ) AS result`,
      [
        `business-rule:${item.setKey}:v${item.version}:${input.requestId}`,
        input.requestId,
        item.setKey,
        JSON.stringify(configFingerprint),
        JSON.stringify({
          mode: 'shadow',
          ruleVersion: item.version,
          versionId: item.versionId,
          scopeLevel: item.scopeLevel,
        }),
        JSON.stringify({ ruleEtag: item.etag, facts: 'withheld' }),
      ],
    );
    if (emitted)
      signals.push({ setKey: item.setKey, versionId: item.versionId, ...emitted.result });
  }
  return { ...result, signals, configFingerprint };
}

export const BUSINESS_RULE_COMMANDS = [
  'business_rules.publish',
  'business_rules.bind',
  'business_rules.record_shadow_hits',
] as const;
export const BUSINESS_RULE_QUERIES = ['business_rules.active', 'business_rules.evaluate'] as const;

export function dispatchBusinessRuleCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  const payload = { ...input };
  delete payload['idempotencyKey'];
  if (name === 'business_rules.publish')
    return publishBusinessRule(client, payload as unknown as PublishBusinessRuleInput);
  if (name === 'business_rules.bind')
    return bindBusinessRule(client, payload as unknown as BindBusinessRuleInput);
  if (name === 'business_rules.record_shadow_hits')
    return recordShadowHits(client, payload as unknown as RecordShadowHitsInput);
  return undefined;
}

export function dispatchBusinessRuleQuery(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  if (name === 'business_rules.active')
    return getActiveBusinessRules(client, input as unknown as ActiveRulesQuery);
  if (name === 'business_rules.evaluate')
    return evaluateBusinessRules(client, input as unknown as EvaluateBusinessRulesInput);
  return undefined;
}
