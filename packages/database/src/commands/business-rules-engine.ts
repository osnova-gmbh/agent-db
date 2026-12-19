import { createHash } from 'node:crypto';

/**
 * Slice 3B: typed, deterministic business-rules engine.
 *
 * A rule version is `(factsSchema, ruleAst, effect)`. The facts schema declares typed facts;
 * the AST is a closed, side-effect-free expression language that is type-checked against that
 * schema at publish time and evaluated here with no clock, randomness, I/O or floating point
 * arithmetic. The same `(version, facts)` pair therefore always yields the same verdict.
 *
 * Semantics worth knowing:
 * - Only `string`, `integer` (safe integers), `boolean` and closed `enum` facts exist.
 * - An *optional* fact that is absent makes every comparison that reads it `false` (including
 *   `ne`); use `exists` to test for presence. Required facts missing from the input fail closed.
 * - Facts not declared by the schema are ignored, so one fact bag can serve several rule sets.
 */
export type FactType = 'string' | 'integer' | 'boolean' | 'enum';
export interface FactDeclaration {
  readonly type: FactType;
  readonly values?: readonly string[];
  readonly required?: boolean;
  readonly maxLength?: number;
}
export type FactsSchema = Readonly<Record<string, FactDeclaration>>;
export type Literal = string | number | boolean;
export type Operand = { readonly fact: string } | { readonly literal: Literal };
export type RuleExpr =
  | { readonly op: 'const'; readonly value: boolean }
  | { readonly op: 'and' | 'or'; readonly args: readonly RuleExpr[] }
  | { readonly op: 'not'; readonly arg: RuleExpr }
  | {
      readonly op: 'eq' | 'ne' | 'lt' | 'lte' | 'gt' | 'gte';
      readonly left: Operand;
      readonly right: Operand;
    }
  | { readonly op: 'in'; readonly left: Operand; readonly values: readonly Literal[] }
  | { readonly op: 'exists'; readonly fact: string };

export const RULE_EFFECTS = [
  'deny',
  'require_review',
  'require_decision',
  'decide_and_report',
  'allow',
  'signal',
] as const;
export type RuleEffect = (typeof RULE_EFFECTS)[number];
export type GateEffect = Exclude<RuleEffect, 'signal'>;
/** Strongest first; equals the 3A gate precedence. */
export const GATE_PRECEDENCE: readonly GateEffect[] = [
  'deny',
  'require_review',
  'require_decision',
  'decide_and_report',
  'allow',
];

export const SCOPE_LEVELS = ['system', 'tenant', 'agent_group', 'agent', 'agent_user'] as const;
export type ScopeLevel = (typeof SCOPE_LEVELS)[number];
export const SCOPE_SPECIFICITY: Readonly<Record<ScopeLevel, number>> = {
  system: 0,
  tenant: 1,
  agent_group: 2,
  agent: 3,
  agent_user: 4,
};

export const MAX_FACTS = 64;
export const MAX_ENUM_VALUES = 64;
export const MAX_AST_DEPTH = 16;
export const MAX_AST_NODES = 512;
export const MAX_NARY_ARGS = 32;
export const MAX_STRING_LITERAL = 256;
const FACT_NAME = /^[a-z][a-zA-Z0-9_]{0,63}$/;
const ENUM_VALUE = /^[A-Za-z0-9._:-]{1,64}$/;

export class RuleValidationError extends Error {
  constructor(readonly detail: string) {
    super('validation_failed');
    this.name = 'RuleValidationError';
  }
}
function fail(detail: string): never {
  throw new RuleValidationError(detail);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function exactKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  where: string,
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) fail(`${where}: unknown field ${key}`);
  }
}

/** Validates a facts schema declaration and returns it in canonical (typed) form. */
export function parseFactsSchema(value: unknown): FactsSchema {
  if (!isRecord(value)) fail('factsSchema must be an object');
  const names = Object.keys(value);
  if (names.length === 0 || names.length > MAX_FACTS) fail('factsSchema must declare 1..64 facts');
  const out: Record<string, FactDeclaration> = {};
  for (const name of names.sort()) {
    if (!FACT_NAME.test(name)) fail(`factsSchema: invalid fact name ${name}`);
    const decl = value[name];
    if (!isRecord(decl)) fail(`factsSchema.${name} must be an object`);
    exactKeys(decl, ['type', 'values', 'required', 'maxLength'], `factsSchema.${name}`);
    const type = decl['type'];
    if (type !== 'string' && type !== 'integer' && type !== 'boolean' && type !== 'enum')
      fail(`factsSchema.${name}.type must be string|integer|boolean|enum`);
    const entry: { type: FactType; values?: string[]; required?: boolean; maxLength?: number } = {
      type,
    };
    if (decl['required'] !== undefined) {
      if (typeof decl['required'] !== 'boolean') fail(`factsSchema.${name}.required`);
      entry.required = decl['required'];
    }
    if (type === 'enum') {
      const values = decl['values'];
      if (!Array.isArray(values) || values.length < 1 || values.length > MAX_ENUM_VALUES)
        fail(`factsSchema.${name}.values must hold 1..64 entries`);
      const list = values.map((v) => {
        if (typeof v !== 'string' || !ENUM_VALUE.test(v)) fail(`factsSchema.${name}.values entry`);
        return v;
      });
      if (new Set(list).size !== list.length) fail(`factsSchema.${name}.values must be unique`);
      entry.values = [...list].sort();
    } else if (decl['values'] !== undefined) {
      fail(`factsSchema.${name}.values only applies to enum facts`);
    }
    if (decl['maxLength'] !== undefined) {
      const max = decl['maxLength'];
      if (type !== 'string') fail(`factsSchema.${name}.maxLength only applies to string facts`);
      if (typeof max !== 'number' || !Number.isSafeInteger(max) || max < 1 || max > 65536)
        fail(`factsSchema.${name}.maxLength`);
      entry.maxLength = max;
    }
    out[name] = entry;
  }
  return out;
}

type StaticType =
  | { readonly kind: 'string' | 'integer' | 'boolean' }
  | { readonly kind: 'enum'; readonly values: readonly string[] };

function operandType(operand: Operand, schema: FactsSchema): StaticType {
  if ('fact' in operand) {
    const decl = schema[operand.fact];
    if (!decl) fail(`ast: undeclared fact ${operand.fact}`);
    return decl.type === 'enum' ? { kind: 'enum', values: decl.values ?? [] } : { kind: decl.type };
  }
  const literal = operand.literal;
  if (typeof literal === 'string') return { kind: 'string' };
  if (typeof literal === 'boolean') return { kind: 'boolean' };
  return { kind: 'integer' };
}
function compatible(a: StaticType, b: StaticType, aOperand: Operand, bOperand: Operand): boolean {
  if (a.kind === 'enum' && b.kind === 'enum') {
    return a.values.length === b.values.length && a.values.every((v, i) => v === b.values[i]);
  }
  if (a.kind === 'enum' && b.kind === 'string' && 'literal' in bOperand) {
    return a.values.includes(bOperand.literal as string);
  }
  if (b.kind === 'enum' && a.kind === 'string' && 'literal' in aOperand) {
    return b.values.includes(aOperand.literal as string);
  }
  return a.kind === b.kind;
}
function parseOperand(value: unknown, where: string): Operand {
  if (!isRecord(value)) fail(`${where} must be an operand object`);
  exactKeys(value, ['fact', 'literal'], where);
  const hasFact = value['fact'] !== undefined;
  const hasLiteral = value['literal'] !== undefined;
  if (hasFact === hasLiteral) fail(`${where} needs exactly one of fact|literal`);
  if (hasFact) {
    if (typeof value['fact'] !== 'string' || !FACT_NAME.test(value['fact'])) fail(`${where}.fact`);
    return { fact: value['fact'] };
  }
  return { literal: parseLiteral(value['literal'], `${where}.literal`) };
}
function parseLiteral(value: unknown, where: string): Literal {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) fail(`${where}: only safe integers are allowed`);
    return value;
  }
  if (typeof value === 'string') {
    if (value.length > MAX_STRING_LITERAL) fail(`${where}: string literal too long`);
    return value;
  }
  return fail(`${where}: literal must be string|integer|boolean`);
}

/**
 * Validates and type-checks an AST against its facts schema. Returns the canonical AST
 * (unknown keys are rejected, never dropped silently).
 */
export function parseRuleAst(value: unknown, schema: FactsSchema): RuleExpr {
  let nodes = 0;
  const walk = (node: unknown, depth: number, where: string): RuleExpr => {
    if (depth > MAX_AST_DEPTH) fail(`ast deeper than ${MAX_AST_DEPTH}`);
    nodes += 1;
    if (nodes > MAX_AST_NODES) fail(`ast larger than ${MAX_AST_NODES} nodes`);
    if (!isRecord(node)) fail(`${where} must be an object`);
    const op = node['op'];
    switch (op) {
      case 'const': {
        exactKeys(node, ['op', 'value'], where);
        if (typeof node['value'] !== 'boolean') fail(`${where}.value must be boolean`);
        return { op, value: node['value'] };
      }
      case 'and':
      case 'or': {
        exactKeys(node, ['op', 'args'], where);
        const args = node['args'];
        if (!Array.isArray(args) || args.length < 2 || args.length > MAX_NARY_ARGS)
          fail(`${where}.args must hold 2..${MAX_NARY_ARGS} expressions`);
        return { op, args: args.map((a, i) => walk(a, depth + 1, `${where}.args[${i}]`)) };
      }
      case 'not': {
        exactKeys(node, ['op', 'arg'], where);
        return { op, arg: walk(node['arg'], depth + 1, `${where}.arg`) };
      }
      case 'eq':
      case 'ne':
      case 'lt':
      case 'lte':
      case 'gt':
      case 'gte': {
        exactKeys(node, ['op', 'left', 'right'], where);
        const left = parseOperand(node['left'], `${where}.left`);
        const right = parseOperand(node['right'], `${where}.right`);
        const lt = operandType(left, schema);
        const rt = operandType(right, schema);
        if (!compatible(lt, rt, left, right)) fail(`${where}: operand types differ`);
        if (op !== 'eq' && op !== 'ne' && lt.kind !== 'integer')
          fail(`${where}: ${op} is only defined for integers`);
        return { op, left, right };
      }
      case 'in': {
        exactKeys(node, ['op', 'left', 'values'], where);
        const left = parseOperand(node['left'], `${where}.left`);
        const values = node['values'];
        if (!Array.isArray(values) || values.length < 1 || values.length > MAX_ENUM_VALUES)
          fail(`${where}.values must hold 1..${MAX_ENUM_VALUES} literals`);
        const lt = operandType(left, schema);
        const literals = values.map((v, i) => {
          const lit = parseLiteral(v, `${where}.values[${i}]`);
          const operand: Operand = { literal: lit };
          if (!compatible(lt, operandType(operand, schema), left, operand))
            fail(`${where}.values[${i}]: type differs from the left operand`);
          return lit;
        });
        return { op, left, values: literals };
      }
      case 'exists': {
        exactKeys(node, ['op', 'fact'], where);
        const fact = node['fact'];
        if (typeof fact !== 'string' || schema[fact] === undefined)
          fail(`${where}.fact must name a declared fact`);
        return { op, fact };
      }
      default:
        return fail(`${where}: unknown op`);
    }
  };
  return walk(value, 1, 'ast');
}

export type FactBag = Readonly<Record<string, unknown>>;

/** Checks the declared facts of `facts`; undeclared facts are ignored. Fails closed. */
export function validateFacts(schema: FactsSchema, facts: FactBag): void {
  for (const [name, decl] of Object.entries(schema)) {
    const value = facts[name];
    if (value === undefined) {
      if (decl.required !== false) fail(`facts: missing required fact ${name}`);
      continue;
    }
    switch (decl.type) {
      case 'string':
        if (typeof value !== 'string' || value.length > (decl.maxLength ?? 4096))
          fail(`facts.${name} must be a string`);
        break;
      case 'integer':
        if (typeof value !== 'number' || !Number.isSafeInteger(value))
          fail(`facts.${name} must be a safe integer`);
        break;
      case 'boolean':
        if (typeof value !== 'boolean') fail(`facts.${name} must be a boolean`);
        break;
      case 'enum':
        if (typeof value !== 'string' || !(decl.values ?? []).includes(value))
          fail(`facts.${name} must be one of the declared enum values`);
        break;
    }
  }
}

/** Pure evaluation. `facts` must already satisfy `validateFacts` for the version's schema. */
export function evaluateRuleAst(expr: RuleExpr, facts: FactBag): boolean {
  const read = (operand: Operand): Literal | undefined =>
    'fact' in operand ? (facts[operand.fact] as Literal | undefined) : operand.literal;
  switch (expr.op) {
    case 'const':
      return expr.value;
    case 'and':
      return expr.args.every((a) => evaluateRuleAst(a, facts));
    case 'or':
      return expr.args.some((a) => evaluateRuleAst(a, facts));
    case 'not':
      return !evaluateRuleAst(expr.arg, facts);
    case 'exists':
      return facts[expr.fact] !== undefined;
    case 'in': {
      const left = read(expr.left);
      return left !== undefined && expr.values.includes(left);
    }
    default: {
      const left = read(expr.left);
      const right = read(expr.right);
      if (left === undefined || right === undefined) return false;
      switch (expr.op) {
        case 'eq':
          return left === right;
        case 'ne':
          return left !== right;
        case 'lt':
          return (left as number) < (right as number);
        case 'lte':
          return (left as number) <= (right as number);
        case 'gt':
          return (left as number) > (right as number);
        default:
          return (left as number) >= (right as number);
      }
    }
  }
}

/** Canonical JSON: object keys sorted recursively, no insignificant whitespace. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}
export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export interface VersionContent {
  readonly factsSchema: FactsSchema;
  readonly ruleAst: RuleExpr;
  readonly effect: RuleEffect;
  readonly isWall: boolean;
  readonly rationale: string;
}
/** Content digest committed by `content_sha256`; independent of set key, version and scope. */
export function contentDigestHex(content: VersionContent): string {
  return sha256Hex(canonicalJson(content));
}
/** Version etag: binds the content digest to the set key and version number. */
export function versionEtag(setKey: string, version: number, contentHex: string): string {
  return sha256Hex(canonicalJson({ setKey, version, content: contentHex }));
}

export interface EffectiveVersion {
  readonly bindingId: string;
  readonly setKey: string;
  readonly versionId: string;
  readonly version: number;
  readonly scopeLevel: ScopeLevel;
  readonly scopeKey: string;
  readonly boundAt: string;
  readonly isWall: boolean;
  readonly effect: RuleEffect;
  readonly rationale: string;
  readonly etag: string;
  readonly factsSchema: FactsSchema;
  readonly ruleAst: RuleExpr;
}

/**
 * Resolves the effective version per set. The most specific applicable binding overrides
 * less specific ones (ties inside one level resolve by `boundAt`, then `bindingId`), but a
 * wall version bound at any level can never be overridden and always stays effective.
 */
export function resolveEffective(candidates: readonly EffectiveVersion[]): EffectiveVersion[] {
  const bySet = new Map<string, EffectiveVersion[]>();
  for (const c of candidates) bySet.set(c.setKey, [...(bySet.get(c.setKey) ?? []), c]);
  const out: EffectiveVersion[] = [];
  for (const [, list] of [...bySet.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const ranked = [...list].sort(
      (a, b) =>
        SCOPE_SPECIFICITY[b.scopeLevel] - SCOPE_SPECIFICITY[a.scopeLevel] ||
        (a.boundAt < b.boundAt ? -1 : a.boundAt > b.boundAt ? 1 : 0) ||
        (a.bindingId < b.bindingId ? -1 : a.bindingId > b.bindingId ? 1 : 0),
    );
    const winner = ranked[0];
    if (!winner) continue;
    const kept = new Map<string, EffectiveVersion>([[winner.bindingId, winner]]);
    for (const c of ranked) if (c.isWall) kept.set(c.bindingId, c);
    out.push(...ranked.filter((c) => kept.has(c.bindingId)));
  }
  return out;
}

export interface RuleEvaluationItem {
  readonly setKey: string;
  readonly versionId: string;
  readonly version: number;
  readonly scopeLevel: ScopeLevel;
  readonly isWall: boolean;
  readonly effect: RuleEffect;
  readonly matched: boolean;
  readonly etag: string;
  readonly rationale: string;
}
export interface RuleEvaluationResult {
  readonly outcome: GateEffect;
  readonly decidedBy: { readonly setKey: string; readonly versionId: string } | null;
  readonly items: readonly RuleEvaluationItem[];
  readonly signals: readonly { readonly setKey: string; readonly versionId: string }[];
  readonly etag: string;
}

/** Deterministically evaluates every effective version; strongest matched gate effect wins. */
export function evaluateEffective(
  effective: readonly EffectiveVersion[],
  facts: FactBag,
): RuleEvaluationResult {
  const items: RuleEvaluationItem[] = effective.map((e) => {
    validateFacts(e.factsSchema, facts);
    return {
      setKey: e.setKey,
      versionId: e.versionId,
      version: e.version,
      scopeLevel: e.scopeLevel,
      isWall: e.isWall,
      effect: e.effect,
      matched: evaluateRuleAst(e.ruleAst, facts),
      etag: e.etag,
      rationale: e.rationale,
    };
  });
  let outcome: GateEffect = 'allow';
  let decidedBy: RuleEvaluationResult['decidedBy'] = null;
  let bestRank = Number.POSITIVE_INFINITY;
  for (const item of items) {
    if (!item.matched || item.effect === 'signal') continue;
    const rank = GATE_PRECEDENCE.indexOf(item.effect);
    if (rank < bestRank) {
      bestRank = rank;
      outcome = item.effect;
      decidedBy = { setKey: item.setKey, versionId: item.versionId };
    }
  }
  return {
    outcome,
    decidedBy,
    items,
    signals: items
      .filter((i) => i.matched && i.effect === 'signal')
      .map((i) => ({ setKey: i.setKey, versionId: i.versionId })),
    etag: effectiveEtag(effective),
  };
}

/** Strong validator for the effective rule set: changes iff versions or scopes change. */
export function effectiveEtag(effective: readonly EffectiveVersion[]): string {
  return sha256Hex(
    canonicalJson(effective.map((e) => [e.setKey, e.versionId, e.etag, e.scopeLevel, e.scopeKey])),
  );
}
