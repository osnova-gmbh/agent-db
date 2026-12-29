import { createHash } from 'node:crypto';
import { CommandError, queryOne, queryRows, type SqlClient } from '../sql.js';

/**
 * Slice 3B commands: typed deterministic business rules. Rules are either a bounded JSON
 * predicate AST (`all`/`any`/`not` over `eq`/`neq`/`in`/`lt`/`lte`/`gt`/`gte`/`prefix`) or a
 * first-hit decision table. Every definition is type-checked against its `facts_schema` at
 * publish time; evaluation is pure and deterministic (exact integer / BigInt-decimal compare,
 * no floats, no clock, no randomness). A rule whose effect is `signal` is a shadow trial: it
 * never gates, it only emits a fingerprinted `policy.shadow_hit` row into `core.signals`.
 *
 * Types are mirrored structurally from `@agentdb/contracts` business-rules (this package does
 * not depend on contracts). The engine below is the single authority for both publish and
 * evaluate.
 */
export const BUSINESS_RULE_GATE_PRECEDENCE = [
  'deny',
  'require_review',
  'require_decision',
  'decide_and_report',
  'allow',
] as const;
export type BusinessRuleGate = (typeof BUSINESS_RULE_GATE_PRECEDENCE)[number];
export type BusinessRuleEffectName = BusinessRuleGate | 'signal';
export type BusinessRuleScope = 'system' | 'tenant' | 'agent_group' | 'agent' | 'agent_user';

export const BUSINESS_RULE_ENGINE_SPEC = 'agentdb.business-rules.v1';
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

type FactType = 'integer' | 'integer_cents' | 'decimal' | 'boolean' | 'string' | 'enum';
const FACT_TYPES: readonly FactType[] = [
  'integer',
  'integer_cents',
  'decimal',
  'boolean',
  'string',
  'enum',
];
type Operator = 'eq' | 'neq' | 'in' | 'lt' | 'lte' | 'gt' | 'gte' | 'prefix';
const OPERATORS: readonly Operator[] = ['eq', 'neq', 'in', 'lt', 'lte', 'gt', 'gte', 'prefix'];
const ORDERED: readonly Operator[] = ['lt', 'lte', 'gt', 'gte'];
const NUMERIC: readonly FactType[] = ['integer', 'integer_cents', 'decimal'];

export interface FieldSpec {
  readonly type: FactType;
  readonly values?: readonly string[];
  readonly scale?: number;
}
export type FactsSchema = Readonly<Record<string, FieldSpec>>;

export type RuleNode =
  | { readonly all: readonly RuleNode[] }
  | { readonly any: readonly RuleNode[] }
  | { readonly not: RuleNode }
  | { readonly op: Operator; readonly field: string; readonly value: unknown };

export type RuleDefinition =
  | { readonly kind: 'predicate'; readonly when: RuleNode }
  | {
      readonly kind: 'decision_table';
      readonly hit_policy: 'first';
      readonly rows: ReadonlyArray<{
        readonly when: Readonly<Record<string, unknown>>;
        readonly outcome?: BusinessRuleGate;
      }>;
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

const FIELD_PATH = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){0,5}$/;
const DECIMAL = /^-?\d{1,20}(\.\d{1,18})?$/;
const SET_KEY = /^[a-z][a-z0-9._-]{1,127}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CAPABILITY = /^[a-z][a-z0-9._-]{1,127}$/;
const EVIDENCE_KIND = /^[a-z][a-z0-9._-]{0,63}$/;

function invalid(detail: string): never {
  throw new CommandError('validation_failed', detail);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function onlyKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  where: string,
): void {
  for (const key of Object.keys(record))
    if (!allowed.includes(key)) invalid(`${where}: unknown key ${key}`);
}
function isGate(value: unknown): value is BusinessRuleGate {
  return (
    typeof value === 'string' &&
    (BUSINESS_RULE_GATE_PRECEDENCE as readonly string[]).includes(value)
  );
}

/** Canonical JSON: sorted object keys, no whitespace; the basis of every digest and ETag. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .filter((k) => record[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`)
    .join(',')}}`;
}
const sha256Hex = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

// ---------------------------------------------------------------------------------------------
// facts_schema
// ---------------------------------------------------------------------------------------------
export function validateFactsSchema(value: unknown): FactsSchema {
  if (!isRecord(value)) invalid('facts_schema must be an object');
  const names = Object.keys(value);
  if (names.length === 0 || names.length > BUSINESS_RULE_LIMITS.maxFields)
    invalid('facts_schema field count out of bounds');
  const out: Record<string, FieldSpec> = {};
  for (const name of names) {
    if (!FIELD_PATH.test(name)) invalid(`facts_schema: bad field path ${name}`);
    const spec = value[name];
    if (!isRecord(spec)) invalid(`facts_schema: ${name} must be an object`);
    onlyKeys(spec, ['type', 'values', 'scale'], `facts_schema.${name}`);
    const type = spec['type'];
    if (!FACT_TYPES.includes(type as FactType)) invalid(`facts_schema: ${name} has unknown type`);
    const field: { type: FactType; values?: string[]; scale?: number } = { type: type as FactType };
    if (type === 'enum') {
      const values = spec['values'];
      if (
        !Array.isArray(values) ||
        values.length < 1 ||
        values.length > BUSINESS_RULE_LIMITS.maxEnumValues ||
        values.some((v) => typeof v !== 'string' || v.length < 1 || v.length > 128) ||
        new Set(values).size !== values.length
      )
        invalid(`facts_schema: ${name} enum values invalid`);
      field.values = [...(values as string[])];
    } else if (spec['values'] !== undefined) invalid(`facts_schema: ${name} values only for enum`);
    if (type === 'decimal') {
      const scale = spec['scale'];
      if (
        typeof scale !== 'number' ||
        !Number.isInteger(scale) ||
        scale < 0 ||
        scale > BUSINESS_RULE_LIMITS.maxDecimalScale
      )
        invalid(`facts_schema: ${name} decimal needs integer scale 0..18`);
      field.scale = scale;
    } else if (spec['scale'] !== undefined) invalid(`facts_schema: ${name} scale only for decimal`);
    out[name] = field;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Typed literals
// ---------------------------------------------------------------------------------------------
/** Exact scaled integer (10^18) for a decimal string; never touches floating point. */
function decimalScaled(text: string): bigint {
  const negative = text.startsWith('-');
  const [whole = '0', frac = ''] = (negative ? text.slice(1) : text).split('.');
  const scaled = BigInt(whole) * 10n ** 18n + BigInt(frac.padEnd(18, '0'));
  return negative ? -scaled : scaled;
}

function checkLiteral(field: string, spec: FieldSpec, literal: unknown): void {
  const bad = (why: string): never => invalid(`${field}: ${why}`);
  switch (spec.type) {
    case 'integer':
    case 'integer_cents':
      if (typeof literal !== 'number' || !Number.isSafeInteger(literal))
        bad(`${spec.type} literal must be a safe integer`);
      return;
    case 'decimal': {
      if (typeof literal !== 'string' || !DECIMAL.test(literal))
        return bad('decimal literal must be a decimal string');
      const frac = literal.split('.')[1] ?? '';
      if (frac.length > (spec.scale ?? 0)) bad('decimal literal exceeds field scale');
      return;
    }
    case 'boolean':
      if (typeof literal !== 'boolean') bad('boolean literal required');
      return;
    case 'string':
      if (typeof literal !== 'string' || literal.length > BUSINESS_RULE_LIMITS.maxStringLength)
        bad('string literal required (<=256 chars)');
      return;
    case 'enum':
      if (typeof literal !== 'string' || !spec.values?.includes(literal))
        bad('literal is not a member of the enum');
      return;
  }
}

function checkComparison(
  schema: FactsSchema,
  op: unknown,
  field: unknown,
  value: unknown,
): { op: Operator; field: string; value: unknown } {
  if (!OPERATORS.includes(op as Operator)) invalid(`unknown operator ${String(op)}`);
  if (typeof field !== 'string' || !FIELD_PATH.test(field)) invalid('bad field reference');
  const spec = schema[field];
  if (!spec) invalid(`unknown field ${field}`);
  const operator = op as Operator;
  if (ORDERED.includes(operator) && !NUMERIC.includes(spec.type))
    invalid(`${field}: ${operator} requires a numeric field`);
  if (operator === 'prefix' && spec.type !== 'string' && spec.type !== 'enum')
    invalid(`${field}: prefix requires a string or enum field`);
  if (operator === 'prefix') {
    if (
      typeof value !== 'string' ||
      value.length < 1 ||
      value.length > BUSINESS_RULE_LIMITS.maxStringLength
    )
      invalid(`${field}: prefix literal must be a non-empty string`);
  } else if (operator === 'in') {
    if (
      !Array.isArray(value) ||
      value.length < 1 ||
      value.length > BUSINESS_RULE_LIMITS.maxInValues
    )
      invalid(`${field}: in requires 1..64 literals`);
    for (const item of value) checkLiteral(field, spec, item);
  } else checkLiteral(field, spec, value);
  return { op: operator, field, value };
}

class Budget {
  nodes = 0;
  count(): void {
    this.nodes += 1;
    if (this.nodes > BUSINESS_RULE_LIMITS.maxNodes) invalid('rule exceeds the node bound');
  }
}

function checkNode(schema: FactsSchema, node: unknown, depth: number, budget: Budget): RuleNode {
  if (depth > BUSINESS_RULE_LIMITS.maxDepth) invalid('rule exceeds the depth bound');
  if (!isRecord(node)) invalid('rule node must be an object');
  budget.count();
  if ('all' in node || 'any' in node) {
    const key = 'all' in node ? 'all' : 'any';
    onlyKeys(node, [key], key);
    const children = node[key];
    if (
      !Array.isArray(children) ||
      children.length < 1 ||
      children.length > BUSINESS_RULE_LIMITS.maxChildren
    )
      invalid(`${key} requires 1..64 children`);
    const checked = children.map((c) => checkNode(schema, c, depth + 1, budget));
    return key === 'all' ? { all: checked } : { any: checked };
  }
  if ('not' in node) {
    onlyKeys(node, ['not'], 'not');
    return { not: checkNode(schema, node['not'], depth + 1, budget) };
  }
  onlyKeys(node, ['op', 'field', 'value'], 'comparison');
  return checkComparison(schema, node['op'], node['field'], node['value']);
}

/** Decision-table cell: a scalar means `eq`; `{op: literal}` means that operator. */
function cellToNode(schema: FactsSchema, field: string, cell: unknown, budget: Budget): RuleNode {
  budget.count();
  if (isRecord(cell)) {
    const keys = Object.keys(cell);
    if (keys.length !== 1) invalid(`${field}: a cell holds exactly one operator`);
    const op = keys[0]!;
    return checkComparison(schema, op, field, cell[op]);
  }
  return checkComparison(schema, 'eq', field, cell);
}

/**
 * Publish-time type check. Throws `CommandError('validation_failed', detail)` for unknown
 * fields, operator/type mismatches, bad literals and unbounded depth/nodes. Returns the
 * normalized (key-sorted at hash time) definition.
 */
export function validateRuleDefinition(
  schemaInput: unknown,
  definition: unknown,
  effect: unknown,
): { schema: FactsSchema; definition: RuleDefinition } {
  const schema = validateFactsSchema(schemaInput);
  if (effect !== 'signal' && !isGate(effect)) invalid('unknown effect');
  if (!isRecord(definition)) invalid('rule_ast must be an object');
  const budget = new Budget();
  if (definition['kind'] === 'predicate') {
    onlyKeys(definition, ['kind', 'when'], 'predicate');
    return {
      schema,
      definition: { kind: 'predicate', when: checkNode(schema, definition['when'], 1, budget) },
    };
  }
  if (definition['kind'] === 'decision_table') {
    onlyKeys(definition, ['kind', 'hit_policy', 'rows'], 'decision_table');
    if (definition['hit_policy'] !== 'first') invalid('only hit_policy "first" is supported');
    const rows = definition['rows'];
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > BUSINESS_RULE_LIMITS.maxTableRows)
      invalid('decision table needs 1..128 rows');
    const checked = rows.map((row, i) => {
      if (!isRecord(row)) invalid(`row ${i} must be an object`);
      onlyKeys(row, ['when', 'outcome'], `row ${i}`);
      if (!isRecord(row['when'])) invalid(`row ${i}: when must be an object`);
      const out: { when: Record<string, unknown>; outcome?: BusinessRuleGate } = {
        when: row['when'],
      };
      for (const [field, cell] of Object.entries(row['when']))
        cellToNode(schema, field, cell, budget);
      if (row['outcome'] !== undefined) {
        if (effect === 'signal') invalid(`row ${i}: signal tables carry no outcome`);
        if (!isGate(row['outcome'])) invalid(`row ${i}: outcome is not a gate effect`);
        out.outcome = row['outcome'];
      }
      return out;
    });
    return {
      schema,
      definition: { kind: 'decision_table', hit_policy: 'first', rows: checked },
    };
  }
  return invalid('rule_ast.kind must be "predicate" or "decision_table"');
}

// ---------------------------------------------------------------------------------------------
// Deterministic evaluation
// ---------------------------------------------------------------------------------------------
function resolveFact(facts: Record<string, unknown>, path: string): unknown {
  // A flat dotted key wins; otherwise walk nested objects. Missing -> undefined.
  if (Object.prototype.hasOwnProperty.call(facts, path)) return facts[path];
  let current: unknown = facts;
  for (const part of path.split('.')) {
    if (!isRecord(current) || !Object.prototype.hasOwnProperty.call(current, part))
      return undefined;
    current = current[part];
  }
  return current;
}

/** Normalizes a fact against its declared type; a wrongly typed fact is a caller error. */
function typedFact(
  field: string,
  spec: FieldSpec,
  raw: unknown,
): bigint | string | boolean | undefined {
  if (raw === undefined || raw === null) return undefined;
  const bad = (): never => invalid(`fact ${field} does not match type ${spec.type}`);
  switch (spec.type) {
    case 'integer':
    case 'integer_cents':
      if (typeof raw !== 'number' || !Number.isSafeInteger(raw)) return bad();
      return BigInt(raw) * 10n ** 18n;
    case 'decimal':
      if (typeof raw !== 'string' || !DECIMAL.test(raw)) return bad();
      return decimalScaled(raw);
    case 'boolean':
      if (typeof raw !== 'boolean') return bad();
      return raw;
    case 'string':
      if (typeof raw !== 'string' || raw.length > BUSINESS_RULE_LIMITS.maxStringLength)
        return bad();
      return raw;
    case 'enum':
      if (typeof raw !== 'string' || !spec.values?.includes(raw)) return bad();
      return raw;
  }
}

function literalValue(spec: FieldSpec, literal: unknown): bigint | string | boolean {
  if (spec.type === 'integer' || spec.type === 'integer_cents')
    return BigInt(literal as number) * 10n ** 18n;
  if (spec.type === 'decimal') return decimalScaled(literal as string);
  return literal as string | boolean;
}

function compare(
  op: Operator,
  spec: FieldSpec,
  fact: bigint | string | boolean,
  literal: unknown,
): boolean {
  if (op === 'prefix') return typeof fact === 'string' && fact.startsWith(literal as string);
  if (op === 'in') return (literal as unknown[]).some((item) => literalValue(spec, item) === fact);
  const lit = literalValue(spec, literal);
  if (op === 'eq') return fact === lit;
  if (op === 'neq') return fact !== lit;
  const a = fact as bigint;
  const b = lit as bigint;
  return op === 'lt' ? a < b : op === 'lte' ? a <= b : op === 'gt' ? a > b : a >= b;
}

function evalNode(schema: FactsSchema, node: RuleNode, facts: Record<string, unknown>): boolean {
  if ('all' in node) return node.all.every((child) => evalNode(schema, child, facts));
  if ('any' in node) return node.any.some((child) => evalNode(schema, child, facts));
  if ('not' in node) return !evalNode(schema, node.not, facts);
  const spec = schema[node.field]!;
  const fact = typedFact(node.field, spec, resolveFact(facts, node.field));
  // An absent fact never satisfies a comparison (fail closed); `not` may still invert it.
  if (fact === undefined) return false;
  return compare(node.op, spec, fact, node.value);
}

export interface RuleEvaluation {
  readonly matched: boolean;
  readonly outcome: BusinessRuleGate | null;
  readonly rowIndex: number | null;
}

/** Pure evaluation of a published definition. Same inputs always yield the same result. */
export function evaluateRuleDefinition(
  schema: FactsSchema,
  definition: RuleDefinition,
  effect: BusinessRuleEffectName,
  facts: Record<string, unknown>,
): RuleEvaluation {
  const fallback = effect === 'signal' ? null : effect;
  if (definition.kind === 'predicate') {
    const matched = evalNode(schema, definition.when, facts);
    return { matched, outcome: matched ? fallback : null, rowIndex: null };
  }
  for (let i = 0; i < definition.rows.length; i += 1) {
    const row = definition.rows[i]!;
    const all = Object.entries(row.when).every(([field, cell]) => {
      const op = isRecord(cell) ? Object.keys(cell)[0]! : 'eq';
      const value = isRecord(cell) ? cell[op] : cell;
      return evalNode(schema, { op: op as Operator, field, value }, facts);
    });
    if (all)
      return {
        matched: true,
        outcome: effect === 'signal' ? null : (row.outcome ?? fallback),
        rowIndex: i,
      };
  }
  return { matched: false, outcome: null, rowIndex: null };
}

// ---------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------
export interface BusinessRulePublishInput {
  readonly setKey: string;
  readonly displayName?: string;
  readonly system?: boolean;
  readonly factsSchema: unknown;
  readonly ruleAst: unknown;
  readonly effect: BusinessRuleEffectName;
  readonly isWall?: boolean;
  readonly obligations?: unknown;
  readonly rationale: string;
}
export interface BusinessRulePublishResult {
  readonly setKey: string;
  readonly versionId: string;
  readonly version: number;
  readonly etag: string;
  readonly effect: BusinessRuleEffectName;
  readonly isWall: boolean;
  readonly obligations: BusinessRuleObligations;
  readonly created: boolean;
}

function assertSetKey(setKey: unknown): string {
  if (typeof setKey !== 'string' || !SET_KEY.test(setKey)) invalid('bad setKey');
  return setKey;
}

/** Validates rule obligations against core.governance_obligations_valid. */
export function validateRuleObligations(value: unknown): BusinessRuleObligations {
  if (value === undefined) return {};
  if (!isRecord(value)) invalid('obligations must be an object');
  if (Buffer.byteLength(JSON.stringify(value), 'utf8') > 65536) invalid('obligations too large');
  onlyKeys(value, ['review', 'evidence'], 'obligations');
  const out: {
    review?: BusinessRuleReviewObligation;
    evidence?: BusinessRuleEvidenceObligation[];
  } = {};
  if (value['review'] !== undefined) {
    const review = value['review'];
    if (!isRecord(review)) invalid('obligations.review must be an object');
    onlyKeys(review, ['eligible', 'exclude_actor'], 'obligations.review');
    const eligible = review['eligible'];
    if (!isRecord(eligible)) invalid('obligations.review.eligible must be an object');
    onlyKeys(eligible, ['principals', 'groups', 'capabilities'], 'obligations.review.eligible');
    const parsedEligible: {
      principals?: string[];
      groups?: string[];
      capabilities?: string[];
    } = {};
    let total = 0;
    for (const [key, pattern] of [
      ['principals', UUID],
      ['groups', UUID],
      ['capabilities', CAPABILITY],
    ] as const) {
      if (eligible[key] !== undefined) {
        const list = eligible[key];
        if (!Array.isArray(list) || list.length > 64)
          invalid(`obligations.review.eligible.${key} must be an array of at most 64 items`);
        const items = list.map((item) => {
          if (typeof item !== 'string' || !pattern.test(item))
            invalid(`obligations.review.eligible.${key} contains an invalid entry`);
          return item;
        });
        total += items.length;
        parsedEligible[key] = items;
      }
    }
    if (total === 0) invalid('obligations.review.eligible requires at least one eligible entry');
    const parsedReview: { eligible: BusinessRuleReviewEligible; exclude_actor?: boolean } = {
      eligible: parsedEligible,
    };
    if (review['exclude_actor'] !== undefined) {
      if (typeof review['exclude_actor'] !== 'boolean')
        invalid('obligations.review.exclude_actor must be a boolean');
      parsedReview.exclude_actor = review['exclude_actor'];
    }
    out.review = parsedReview;
  }
  if (value['evidence'] !== undefined) {
    const evidence = value['evidence'];
    if (!Array.isArray(evidence) || evidence.length < 1 || evidence.length > 16)
      invalid('obligations.evidence must be an array of 1..16 items');
    out.evidence = evidence.map((entry, index) => {
      if (!isRecord(entry)) invalid(`obligations.evidence[${index}] must be an object`);
      onlyKeys(entry, ['kind', 'artifact_required'], `obligations.evidence[${index}]`);
      const kind = entry['kind'];
      if (typeof kind !== 'string' || !EVIDENCE_KIND.test(kind))
        invalid(`obligations.evidence[${index}].kind is invalid`);
      const parsed: { kind: string; artifact_required?: boolean } = { kind };
      if (entry['artifact_required'] !== undefined) {
        if (typeof entry['artifact_required'] !== 'boolean')
          invalid(`obligations.evidence[${index}].artifact_required must be a boolean`);
        parsed.artifact_required = entry['artifact_required'];
      }
      return parsed;
    });
  }
  return out;
}

/** Publishes the next immutable version of a set; identical content republishes idempotently. */
export async function publishBusinessRule(
  client: SqlClient,
  input: BusinessRulePublishInput,
): Promise<BusinessRulePublishResult> {
  const setKey = assertSetKey(input.setKey);
  const rationale = input.rationale;
  if (typeof rationale !== 'string' || rationale.length < 1 || rationale.length > 2048)
    invalid('bad rationale');
  const { schema, definition } = validateRuleDefinition(
    input.factsSchema,
    input.ruleAst,
    input.effect,
  );
  const obligations = validateRuleObligations(input.obligations);
  const isWall = input.isWall ?? false;
  const system = input.system ?? false;
  const hasObligations = Object.keys(obligations).length > 0;
  const content = canonicalJson({
    factsSchema: schema,
    ruleAst: definition,
    effect: input.effect,
    isWall,
    rationale,
    ...(hasObligations ? { obligations } : {}),
  });
  const contentSha = createHash('sha256').update(content, 'utf8').digest();

  const set = await queryOne<{ setId: string }>(
    client,
    `WITH ins AS (
       INSERT INTO core.business_rule_sets (tenant_id, set_key, display_name)
       VALUES (CASE WHEN $1::boolean THEN NULL ELSE core.current_tenant_id() END, $2, $3)
       ON CONFLICT (tenant_id, set_key) DO NOTHING
       RETURNING set_id
     )
     SELECT set_id AS "setId" FROM ins
     UNION ALL
     SELECT set_id FROM core.business_rule_sets
      WHERE set_key = $2
        AND tenant_id IS NOT DISTINCT FROM (CASE WHEN $1::boolean THEN NULL ELSE core.current_tenant_id() END)
     LIMIT 1`,
    [system, setKey, input.displayName ?? setKey],
  );
  if (!set) throw new CommandError('internal_error', 'business rule set missing');
  await queryOne(client, 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [set.setId]);

  const latest = await queryOne<{
    versionId: string;
    version: number;
    etag: string;
    sha: string;
    obligations: BusinessRuleObligations;
  }>(
    client,
    `SELECT version_id AS "versionId", version, etag, encode(content_sha256, 'hex') AS sha,
            obligations
       FROM core.business_rule_versions WHERE set_id = $1 ORDER BY version DESC LIMIT 1`,
    [set.setId],
  );
  if (latest && latest.sha === contentSha.toString('hex')) {
    return {
      setKey,
      versionId: latest.versionId,
      version: latest.version,
      etag: latest.etag,
      effect: input.effect,
      isWall,
      obligations: latest.obligations ?? {},
      created: false,
    };
  }
  const version = (latest?.version ?? 0) + 1;
  const etag = sha256Hex(`${setKey}\u001f${version}\u001f${contentSha.toString('hex')}`);
  const row = await queryOne<{ versionId: string }>(
    client,
    `INSERT INTO core.business_rule_versions (
       set_id, tenant_id, version, facts_schema, rule_ast, effect, is_wall, rationale,
       etag, content_sha256, published_by, obligations
     ) VALUES (
       $1, (SELECT tenant_id FROM core.business_rule_sets WHERE set_id = $1), $2, $3::jsonb,
       $4::jsonb, $5, $6, $7, $8, $9, NULLIF(current_setting('agentdb.principal_id', true), '')::uuid,
       $10::jsonb
     ) RETURNING version_id AS "versionId"`,
    [
      set.setId,
      version,
      JSON.stringify(schema),
      JSON.stringify(definition),
      input.effect,
      isWall,
      rationale,
      etag,
      contentSha,
      JSON.stringify(obligations),
    ],
  );
  if (!row)
    throw new CommandError('internal_error', 'business rule version insert returned no row');
  return {
    setKey,
    versionId: row.versionId,
    version,
    etag,
    effect: input.effect,
    isWall,
    obligations,
    created: true,
  };
}

export interface BusinessRuleBindInput {
  readonly setKey: string;
  readonly version?: number;
  readonly system?: boolean;
  readonly scopeLevel: BusinessRuleScope;
  readonly scopeGroupId?: string;
  readonly scopeAgentId?: string;
  readonly scopeUserId?: string;
}
export interface BusinessRuleBindResult {
  readonly bindingId: string;
  readonly setKey: string;
  readonly version: number;
  readonly versionId: string;
  readonly scopeLevel: BusinessRuleScope;
  readonly supersededBindingIds: readonly string[];
  readonly created: boolean;
}

/** Binds a published version to a lattice scope; replaces the set's prior binding there. */
export async function bindBusinessRule(
  client: SqlClient,
  input: BusinessRuleBindInput,
): Promise<BusinessRuleBindResult> {
  const setKey = assertSetKey(input.setKey);
  const scopeId = (value: string | undefined): string | null => {
    if (value === undefined) return null;
    if (!UUID.test(value)) invalid('bad scope id');
    return value;
  };
  const group = scopeId(input.scopeGroupId);
  const agent = scopeId(input.scopeAgentId);
  const user = scopeId(input.scopeUserId);
  const target = await queryOne<{
    versionId: string;
    version: number;
    status: string;
    isWall: boolean;
    setId: string;
  }>(
    client,
    `SELECT v.version_id AS "versionId", v.version, v.status, v.is_wall AS "isWall", s.set_id AS "setId"
       FROM core.business_rule_sets s
       JOIN core.business_rule_versions v ON v.set_id = s.set_id
      WHERE s.set_key = $1
        AND s.tenant_id IS NOT DISTINCT FROM (CASE WHEN $2::boolean THEN NULL ELSE core.current_tenant_id() END)
        AND ($3::int IS NULL OR v.version = $3)
        AND ($3::int IS NOT NULL OR v.status = 'published')
      ORDER BY v.version DESC LIMIT 1`,
    [setKey, input.system ?? false, input.version ?? null],
  );
  if (!target) throw new CommandError('not_found', 'business rule version not found');
  if (target.status !== 'published')
    throw new CommandError('invalid_transition', 'version is retired');
  await queryOne(client, 'SELECT pg_advisory_xact_lock(hashtextextended($1, 1))', [target.setId]);

  const sameScope = `b.scope_level = $1
        AND b.scope_group_id IS NOT DISTINCT FROM $2::uuid
        AND b.scope_agent_id IS NOT DISTINCT FROM $3::uuid
        AND b.scope_user_id IS NOT DISTINCT FROM $4::uuid
        AND b.tenant_id IS NOT DISTINCT FROM (CASE WHEN $1 = 'system' THEN NULL ELSE core.current_tenant_id() END)`;
  const scopeValues = [input.scopeLevel, group, agent, user];
  const existing = await queryRows<{ bindingId: string; versionId: string; isWall: boolean }>(
    client,
    `SELECT b.binding_id AS "bindingId", b.version_id AS "versionId", v.is_wall AS "isWall"
       FROM core.business_rule_bindings b
       JOIN core.business_rule_versions v ON v.version_id = b.version_id
      WHERE b.active AND v.set_id = $5 AND ${sameScope}
      ORDER BY b.bound_at, b.binding_id`,
    [...scopeValues, target.setId],
  );
  const current = existing.find((b) => b.versionId === target.versionId);
  if (current) {
    return {
      bindingId: current.bindingId,
      setKey,
      version: target.version,
      versionId: target.versionId,
      scopeLevel: input.scopeLevel,
      supersededBindingIds: [],
      created: false,
    };
  }
  // A wall may only be replaced by another wall: walls are never silently weakened.
  if (existing.some((b) => b.isWall) && !target.isWall)
    throw new CommandError(
      'permission_denied',
      'a wall binding cannot be replaced by a non-wall version',
    );
  const inserted = await queryOne<{ bindingId: string }>(
    client,
    `INSERT INTO core.business_rule_bindings (
       tenant_id, version_id, scope_level, scope_group_id, scope_agent_id, scope_user_id, bound_by
     ) VALUES (
       CASE WHEN $1 = 'system' THEN NULL ELSE core.current_tenant_id() END,
       $5, $1, $2, $3, $4, NULLIF(current_setting('agentdb.principal_id', true), '')::uuid
     ) RETURNING binding_id AS "bindingId"`,
    [...scopeValues, target.versionId],
  );
  if (!inserted) throw new CommandError('internal_error', 'binding insert returned no row');
  const superseded = existing.map((b) => b.bindingId);
  if (superseded.length > 0) {
    await queryRows(
      client,
      `UPDATE core.business_rule_bindings SET active = false WHERE binding_id = ANY($1::uuid[])`,
      [superseded],
    );
  }
  return {
    bindingId: inserted.bindingId,
    setKey,
    version: target.version,
    versionId: target.versionId,
    scopeLevel: input.scopeLevel,
    supersededBindingIds: superseded,
    created: true,
  };
}

const SCOPE_RANK: Readonly<Record<BusinessRuleScope, number>> = {
  system: 0,
  tenant: 1,
  agent_group: 2,
  agent: 3,
  agent_user: 4,
};

export interface ActiveBusinessRule {
  readonly bindingId: string;
  readonly setKey: string;
  readonly version: number;
  readonly versionId: string;
  readonly etag: string;
  readonly scopeLevel: BusinessRuleScope;
  readonly effect: BusinessRuleEffectName;
  readonly isWall: boolean;
  readonly rationale: string;
  readonly factsSchema: FactsSchema;
  readonly ruleAst: RuleDefinition;
  readonly obligations: BusinessRuleObligations;
}

export interface BusinessRuleScopeQuery {
  readonly setKey?: string;
  readonly agentId?: string;
  readonly userId?: string;
  readonly groupIds?: readonly string[];
}

async function loadActive(
  client: SqlClient,
  query: BusinessRuleScopeQuery,
): Promise<ActiveBusinessRule[]> {
  if (query.setKey !== undefined) assertSetKey(query.setKey);
  for (const id of [query.agentId, query.userId, ...(query.groupIds ?? [])])
    if (id !== undefined && !UUID.test(id)) invalid('bad scope id');
  const rows = await queryRows<ActiveBusinessRule & Record<string, unknown>>(
    client,
    `SELECT b.binding_id AS "bindingId", s.set_key AS "setKey", v.version, v.version_id AS "versionId",
            v.etag, b.scope_level AS "scopeLevel", v.effect, v.is_wall AS "isWall", v.rationale,
            v.facts_schema AS "factsSchema", v.rule_ast AS "ruleAst", v.obligations
       FROM core.business_rule_bindings b
       JOIN core.business_rule_versions v ON v.version_id = b.version_id
       JOIN core.business_rule_sets s ON s.set_id = v.set_id
      WHERE b.active AND v.status = 'published'
        AND NOT (starts_with(s.set_key,'cogit.universal-policy.') AND v.rationale='universal-policy.v1')
        AND ($1::text IS NULL OR s.set_key = $1)
        AND (
          b.scope_level = 'system'
          OR (b.scope_level = 'tenant' AND b.tenant_id = core.current_tenant_id())
          OR (b.scope_level = 'agent_group' AND b.tenant_id = core.current_tenant_id()
              AND b.scope_group_id = ANY($2::uuid[]))
          OR (b.scope_level = 'agent' AND b.tenant_id = core.current_tenant_id()
              AND b.scope_agent_id = $3::uuid)
          OR (b.scope_level = 'agent_user' AND b.tenant_id = core.current_tenant_id()
              AND b.scope_agent_id = $3::uuid AND b.scope_user_id = $4::uuid)
        )`,
    [
      query.setKey ?? null,
      [...(query.groupIds ?? [])],
      query.agentId ?? null,
      query.userId ?? null,
    ],
  );
  return rows.sort(
    (a, b) =>
      SCOPE_RANK[a.scopeLevel] - SCOPE_RANK[b.scopeLevel] ||
      (a.setKey < b.setKey ? -1 : a.setKey > b.setKey ? 1 : 0) ||
      a.version - b.version ||
      (a.bindingId < b.bindingId ? -1 : 1),
  );
}

/** Strong, quoted ETag over the effective rule set (scope, set, version, version etag). */
export function activeRulesEtag(rules: readonly ActiveBusinessRule[]): string {
  return `"${sha256Hex(
    canonicalJson([
      'active-v2',
      rules.map((r) => [r.scopeLevel, r.setKey, r.version, r.etag, r.bindingId]),
    ]),
  )}"`;
}

function etagMatches(header: string | undefined, etag: string): boolean {
  if (header === undefined) return false;
  const bare = (tag: string): string => tag.trim().replace(/^W\//, '');
  return header
    .split(',')
    .map(bare)
    .some((tag) => tag === '*' || tag === etag);
}

// Runtime PolicyStore consumes op/args trees and ordered rules, while AgentDB
// clients also need the original typed AST and binding metadata.
function runtimePredicate(node: RuleNode): Record<string, unknown> {
  if ('all' in node) return { op: 'all', args: node.all.map(runtimePredicate) };
  if ('any' in node) return { op: 'any', args: node.any.map(runtimePredicate) };
  if ('not' in node) return { op: 'not', args: [runtimePredicate(node.not)] };
  return node;
}

function runtimeRuleSet({ setKey, version, scopeLevel, effect, ruleAst }: ActiveBusinessRule) {
  const rules =
    ruleAst.kind === 'predicate'
      ? [{ ruleId: setKey, priority: 0, effect, predicate: runtimePredicate(ruleAst.when) }]
      : ruleAst.rows.map((row, priority) => {
          const args = Object.entries(row.when).map(([field, cell]) => {
            const op = isRecord(cell) ? Object.keys(cell)[0]! : 'eq';
            return { field, op, value: isRecord(cell) ? cell[op] : cell };
          });
          return {
            ruleId: setKey,
            priority,
            effect: effect === 'signal' ? effect : (row.outcome ?? effect),
            predicate: args.length ? { op: 'all', args } : null,
          };
        });
  return { decisionKey: setKey, ruleSetId: setKey, version, scope: scopeLevel, rules };
}

export type BusinessRuleActiveResult =
  | { readonly notModified: true; readonly etag: string }
  | {
      readonly notModified: false;
      readonly etag: string;
      readonly rules: readonly ActiveBusinessRule[];
      readonly ruleSets: readonly ReturnType<typeof runtimeRuleSet>[];
    };

/** `GET /v1/business-rules/active`; safe inside a read-only (zero-WAL) transaction. */
export async function getActiveBusinessRules(
  client: SqlClient,
  query: BusinessRuleScopeQuery & { readonly ifNoneMatch?: string },
): Promise<BusinessRuleActiveResult> {
  const rules = await loadActive(client, query);
  const etag = activeRulesEtag(rules);
  if (etagMatches(query.ifNoneMatch, etag)) return { notModified: true, etag };
  return { notModified: false, etag, rules, ruleSets: rules.map(runtimeRuleSet) };
}

export interface BusinessRuleEvaluateInput extends BusinessRuleScopeQuery {
  readonly requestId: string;
  readonly facts: Readonly<Record<string, unknown>>;
  readonly fingerprint?: {
    readonly agentVersionId?: string;
    readonly modelId?: string;
    readonly promptDigest?: string;
  };
}
export interface BusinessRuleEvaluateResult {
  readonly requestId: string;
  readonly outcome: BusinessRuleGate;
  readonly winningRuleId: string | null;
  readonly winningScope: BusinessRuleScope | null;
  readonly etag: string;
  readonly matchedRules: ReadonlyArray<{
    readonly ruleId: string;
    readonly version: number;
    readonly scopeLevel: BusinessRuleScope;
    readonly effect: BusinessRuleEffectName;
    readonly outcome: BusinessRuleGate | null;
    readonly rowIndex: number | null;
    readonly isWall: boolean;
  }>;
  readonly signals: ReadonlyArray<{
    readonly signalId: string;
    readonly typeKey: string;
    readonly ruleId: string | null;
    readonly sourceIdentity: string;
    readonly deduplicated: boolean;
  }>;
  readonly configFingerprint: Readonly<Record<string, string>>;
}

/**
 * Evaluates every active binding visible to the caller. Gate outcomes combine with
 * `deny > require_review > require_decision > decide_and_report > allow` (default `allow`);
 * `effect = 'signal'` matches never gate and emit one deduplicated, fingerprinted
 * `policy.shadow_hit` signal per (request, rule version).
 */
export async function evaluateBusinessRules(
  client: SqlClient,
  input: BusinessRuleEvaluateInput,
): Promise<BusinessRuleEvaluateResult> {
  if (
    typeof input.requestId !== 'string' ||
    input.requestId.length < 1 ||
    input.requestId.length > 128
  )
    invalid('bad requestId');
  if (!isRecord(input.facts)) invalid('facts must be an object');
  const rules = await loadActive(client, input);
  const etag = activeRulesEtag(rules);
  const fingerprint: Record<string, string> = {
    policy_set_digest: sha256Hex(etag),
    hook_spec_digest: sha256Hex(BUSINESS_RULE_ENGINE_SPEC),
    agent_version_id: input.fingerprint?.agentVersionId ?? '',
    model_id: input.fingerprint?.modelId ?? '',
    prompt_digest: input.fingerprint?.promptDigest ?? '',
  };

  const matched: Array<BusinessRuleEvaluateResult['matchedRules'][number]> = [];
  const signals: Array<BusinessRuleEvaluateResult['signals'][number]> = [];
  let winner: { rule: ActiveBusinessRule; gate: BusinessRuleGate } | undefined;
  for (const rule of rules) {
    const result = evaluateRuleDefinition(rule.factsSchema, rule.ruleAst, rule.effect, input.facts);
    if (!result.matched) continue;
    matched.push({
      ruleId: rule.setKey,
      version: rule.version,
      scopeLevel: rule.scopeLevel,
      effect: rule.effect,
      outcome: result.outcome,
      rowIndex: result.rowIndex,
      isWall: rule.isWall,
    });
    if (rule.effect === 'signal') {
      const emitted = await queryOne<{ result: BusinessRuleEvaluateResult['signals'][number] }>(
        client,
        `SELECT core.emit_governance_signal(
           core.current_tenant_id(), 'policy.shadow_hit', $1, 'low', 'automatic_retry',
           ARRAY['policy_audit', 'learning'], 'owner_audit', 'BUSINESS_RULE_SHADOW_HIT',
           $2, $3, $4::jsonb, $5::jsonb, $6::jsonb
         ) AS result`,
        [
          `business-rule:${rule.setKey}:v${rule.version}:${input.requestId}`,
          input.requestId,
          rule.setKey,
          JSON.stringify(fingerprint),
          JSON.stringify({
            mode: 'shadow',
            ruleVersion: rule.version,
            scopeLevel: rule.scopeLevel,
            rowIndex: result.rowIndex,
          }),
          JSON.stringify({ ruleEtag: rule.etag, facts: 'withheld' }),
        ],
      );
      if (emitted) signals.push(emitted.result);
      continue;
    }
    const gate = result.outcome;
    if (!gate) continue;
    // Strictly stronger wins; ties keep the earlier (broader-scope, then lexicographic) rule.
    if (
      !winner ||
      BUSINESS_RULE_GATE_PRECEDENCE.indexOf(gate) <
        BUSINESS_RULE_GATE_PRECEDENCE.indexOf(winner.gate)
    )
      winner = { rule, gate };
  }
  return {
    requestId: input.requestId,
    outcome: winner?.gate ?? 'allow',
    winningRuleId: winner?.rule.setKey ?? null,
    winningScope: winner?.rule.scopeLevel ?? null,
    etag,
    matchedRules: matched,
    signals,
    configFingerprint: fingerprint,
  };
}

export const BUSINESS_RULE_COMMANDS: readonly string[] = [
  'businessRules.publish',
  'businessRules.bind',
  'businessRules.evaluate',
  'businessRules.active',
];

/** Dispatches `businessRules.*` commands (W2-INT wires the routes). */
export function dispatchBusinessRuleCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  if (
    (name === 'businessRules.publish' || name === 'businessRules.bind') &&
    String(input['setKey']).startsWith('cogit.universal-policy.')
  )
    throw new CommandError('permission_denied');
  switch (name) {
    case 'businessRules.publish':
      return publishBusinessRule(client, input as unknown as BusinessRulePublishInput);
    case 'businessRules.bind':
      return bindBusinessRule(client, input as unknown as BusinessRuleBindInput);
    case 'businessRules.evaluate':
      return evaluateBusinessRules(client, input as unknown as BusinessRuleEvaluateInput);
    case 'businessRules.active':
      return getActiveBusinessRules(client, input as unknown as BusinessRuleScopeQuery);
    default:
      return undefined;
  }
}
