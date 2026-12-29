import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  evaluateRuleDefinition,
  validateRuleDefinition,
  validateRuleObligations,
  type RuleDefinition,
} from '../../packages/database/src/commands/business-rules.ts';
import {
  parseBusinessRuleActiveQuery,
  parseBusinessRuleBindRequest,
  parseBusinessRuleEvaluateRequest,
  parseBusinessRuleObligations,
  parseBusinessRulePublishRequest,
} from '../../packages/contracts/src/business-rules.ts';

const SCHEMA = {
  'order.amount_cents': { type: 'integer_cents' },
  'order.discount': { type: 'decimal', scale: 2 },
  'order.express': { type: 'boolean' },
  'order.sku': { type: 'string' },
  'customer.rating': { type: 'enum', values: ['A', 'B', 'C'] },
} as const;

const AMOUNT_AND_RATING = {
  kind: 'predicate',
  when: {
    all: [
      { op: 'lt', field: 'order.amount_cents', value: 300000 },
      { op: 'eq', field: 'customer.rating', value: 'A' },
    ],
  },
};

function check(ast: unknown, effect: unknown = 'deny'): RuleDefinition {
  return validateRuleDefinition(SCHEMA, ast, effect).definition;
}
function reject(ast: unknown, detail: RegExp, effect: unknown = 'deny'): void {
  let caught: unknown;
  try {
    validateRuleDefinition(SCHEMA, ast, effect);
  } catch (error) {
    caught = error;
  }
  expect(caught).toMatchObject({ code: 'validation_failed' });
  expect((caught as { detail: string }).detail).toMatch(detail);
}

describe('business rule publish-time type check', () => {
  it('accepts the canonical amount/rating predicate', () => {
    expect(check(AMOUNT_AND_RATING).kind).toBe('predicate');
  });

  it('rejects unknown fields, type mismatches and bad literals', () => {
    const cmp = (op: string, field: string, value: unknown) => ({
      kind: 'predicate',
      when: { op, field, value },
    });
    reject(cmp('eq', 'order.nope', 1), /unknown field/);
    reject(cmp('lt', 'order.amount_cents', '300000'), /safe integer/);
    reject(cmp('lt', 'order.amount_cents', 1.5), /safe integer/);
    reject(cmp('lt', 'customer.rating', 'A'), /numeric/);
    reject(cmp('gt', 'order.express', true), /numeric/);
    reject(cmp('eq', 'customer.rating', 'Z'), /enum/);
    reject(cmp('eq', 'order.express', 'yes'), /boolean/);
    reject(cmp('lt', 'order.discount', '0.123'), /scale/);
    reject(cmp('lt', 'order.discount', 0.1), /decimal string/);
    reject(cmp('prefix', 'order.amount_cents', 'x'), /prefix requires/);
    reject(cmp('in', 'customer.rating', []), /in requires/);
    reject(cmp('regex', 'order.sku', 'a'), /unknown operator/);
    reject(
      { kind: 'predicate', when: { op: 'eq', field: 'order.sku', value: 'a', extra: 1 } },
      /unknown key/,
    );
    reject({ kind: 'script', when: {} }, /kind/);
    reject(AMOUNT_AND_RATING, /unknown effect/, 'maybe');
  });

  it('rejects unbounded depth and node counts', () => {
    let deep: unknown = { op: 'eq', field: 'order.express', value: true };
    for (let i = 0; i < 9; i += 1) deep = { not: deep };
    reject({ kind: 'predicate', when: deep }, /depth/);
    const wide = {
      all: Array.from({ length: 5 }, () => ({
        any: Array.from({ length: 60 }, () => ({ op: 'eq', field: 'order.express', value: true })),
      })),
    };
    reject({ kind: 'predicate', when: wide }, /node bound/);
    reject({ kind: 'predicate', when: { all: [] } }, /children/);
  });

  it('validates decision tables', () => {
    const table = {
      kind: 'decision_table',
      hit_policy: 'first',
      rows: [{ when: { 'customer.rating': 'C' }, outcome: 'deny' }],
    };
    expect(check(table, 'allow').kind).toBe('decision_table');
    reject({ ...table, hit_policy: 'collect' }, /hit_policy/);
    reject({ ...table, rows: [{ when: { 'order.nope': 1 } }] }, /unknown field/);
    reject({ ...table, rows: [{ when: { 'order.amount_cents': { lt: 'x' } } }] }, /safe integer/);
    reject({ ...table, rows: [{ when: {}, outcome: 'signal' }] }, /gate effect/);
    reject({ ...table, rows: [{ when: {}, outcome: 'deny' }] }, /signal tables/, 'signal');
  });

  it('rejects a malformed facts_schema', () => {
    for (const schema of [
      {},
      { 'Bad Path': { type: 'integer' } },
      { x: { type: 'float' } },
      { x: { type: 'decimal' } },
      { x: { type: 'enum', values: [] } },
      { x: { type: 'integer', scale: 2 } },
    ])
      expect(() =>
        validateRuleDefinition(
          schema,
          { kind: 'predicate', when: { op: 'eq', field: 'x', value: 1 } },
          'deny',
        ),
      ).toThrow();
  });
});

describe('business rule deterministic evaluation', () => {
  const ev = (
    ast: unknown,
    facts: Record<string, unknown>,
    effect: 'deny' | 'signal' | 'allow' = 'deny',
  ) =>
    evaluateRuleDefinition(
      validateRuleDefinition(SCHEMA, ast, effect).schema,
      check(ast, effect),
      effect,
      facts,
    );

  it('evaluates order.amount_cents < 300000 AND customer.rating == "A" exactly', () => {
    const facts = (amount: number, rating: string) => ({
      order: { amount_cents: amount },
      customer: { rating },
    });
    expect(ev(AMOUNT_AND_RATING, facts(299999, 'A')).matched).toBe(true);
    expect(ev(AMOUNT_AND_RATING, facts(300000, 'A')).matched).toBe(false);
    expect(ev(AMOUNT_AND_RATING, facts(10, 'B')).matched).toBe(false);
    // flat dotted keys resolve the same way
    expect(ev(AMOUNT_AND_RATING, { 'order.amount_cents': 5, 'customer.rating': 'A' }).outcome).toBe(
      'deny',
    );
  });

  it('compares decimals exactly and supports any/not/in/prefix/neq', () => {
    const dec = (op: string, value: string, fact: string) =>
      ev(
        { kind: 'predicate', when: { op, field: 'order.discount', value } },
        { order: { discount: fact } },
        'allow',
      ).matched;
    expect(dec('eq', '0.10', '0.1')).toBe(true);
    expect(dec('lt', '0.30', '0.29')).toBe(true);
    expect(dec('gte', '12.50', '12.5')).toBe(true);
    expect(dec('gt', '-1.00', '-1.01')).toBe(false);
    const composite = {
      kind: 'predicate',
      when: {
        any: [
          { not: { op: 'in', field: 'customer.rating', value: ['A', 'B'] } },
          { op: 'prefix', field: 'order.sku', value: 'EU-' },
          { op: 'neq', field: 'order.express', value: false },
        ],
      },
    };
    expect(ev(composite, { customer: { rating: 'C' } }).matched).toBe(true);
    expect(ev(composite, { customer: { rating: 'A' }, order: { sku: 'EU-1' } }).matched).toBe(true);
    expect(
      ev(composite, { customer: { rating: 'A' }, order: { sku: 'US-1', express: true } }).matched,
    ).toBe(true);
    expect(
      ev(composite, { customer: { rating: 'B' }, order: { sku: 'US-1', express: false } }).matched,
    ).toBe(false);
  });

  it('fails closed on missing facts and rejects mistyped facts', () => {
    expect(ev(AMOUNT_AND_RATING, {}).matched).toBe(false);
    expect(() =>
      ev(AMOUNT_AND_RATING, { order: { amount_cents: '5' }, customer: { rating: 'A' } }),
    ).toThrow();
  });

  it('first-hit decision tables return the first matching row outcome', () => {
    const table = {
      kind: 'decision_table',
      hit_policy: 'first',
      rows: [
        { when: { 'customer.rating': 'C' }, outcome: 'deny' },
        { when: { 'order.amount_cents': { gte: 1000000 } }, outcome: 'require_review' },
        { when: { 'customer.rating': { in: ['A', 'B'] }, 'order.amount_cents': { lt: 1000000 } } },
      ],
    };
    const t = (rating: string, amount: number) =>
      ev(table, { customer: { rating }, order: { amount_cents: amount } }, 'allow');
    expect(t('C', 5000000)).toMatchObject({ outcome: 'deny', rowIndex: 0 });
    expect(t('A', 5000000)).toMatchObject({ outcome: 'require_review', rowIndex: 1 });
    expect(t('B', 5)).toMatchObject({ outcome: 'allow', rowIndex: 2 });
    expect(ev(table, { customer: { rating: 'B' } }, 'allow').matched).toBe(false);
  });

  it('signal effect never yields a gate outcome', () => {
    expect(
      ev(AMOUNT_AND_RATING, { order: { amount_cents: 1 }, customer: { rating: 'A' } }, 'signal'),
    ).toEqual({
      matched: true,
      outcome: null,
      rowIndex: null,
    });
  });

  it('canonicalJson is key-order independent', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 1, c: 2 }] })).toBe(
      canonicalJson({ a: [{ c: 2, d: 1 }], b: 1 }),
    );
  });
});

describe('business rule request contracts', () => {
  it('parses publish, bind, evaluate and active requests with exact keys', () => {
    expect(
      parseBusinessRulePublishRequest({
        setKey: 'order.limits',
        factsSchema: SCHEMA,
        ruleAst: AMOUNT_AND_RATING,
        effect: 'deny',
        rationale: 'limit',
      }).setKey,
    ).toBe('order.limits');
    expect(() => parseBusinessRulePublishRequest({ setKey: 'X', rationale: 'r' })).toThrow();
    expect(() =>
      parseBusinessRulePublishRequest({
        setKey: 'order.limits',
        factsSchema: SCHEMA,
        ruleAst: AMOUNT_AND_RATING,
        effect: 'permit',
        rationale: 'limit',
      }),
    ).toThrow();
    const agent = '11111111-1111-4111-8111-111111111111';
    expect(
      parseBusinessRuleBindRequest({ setKey: 'order.limits', scopeLevel: 'tenant' }).scopeLevel,
    ).toBe('tenant');
    expect(() =>
      parseBusinessRuleBindRequest({ setKey: 'order.limits', scopeLevel: 'agent' }),
    ).toThrow();
    expect(
      parseBusinessRuleBindRequest({
        setKey: 'order.limits',
        scopeLevel: 'agent',
        scopeAgentId: agent,
      }).scopeAgentId,
    ).toBe(agent);
    expect(parseBusinessRuleEvaluateRequest({ requestId: 'r', facts: { a: 1 } }).requestId).toBe(
      'r',
    );
    expect(() => parseBusinessRuleEvaluateRequest({ requestId: 'r', facts: [] })).toThrow();
    expect(
      parseBusinessRuleActiveQuery({ groupIds: `${agent},${agent}`, ifNoneMatch: '"x"' }).groupIds,
    ).toHaveLength(2);
  });

  it('validates review and evidence obligations on publish requests', () => {
    const reviewerId = '22222222-2222-4222-8222-222222222222';
    const obligations = {
      review: {
        eligible: {
          capabilities: ['governance.review'],
          principals: [reviewerId],
        },
        exclude_actor: true,
      },
      evidence: [{ kind: 'approval.receipt', artifact_required: true }],
    };
    const parsed = parseBusinessRulePublishRequest({
      setKey: 'dev.approval',
      factsSchema: SCHEMA,
      ruleAst: AMOUNT_AND_RATING,
      effect: 'require_review',
      obligations,
      rationale: 'require eligible reviewer',
    });
    expect(parsed.obligations).toEqual(obligations);
    expect(validateRuleObligations(obligations)).toEqual(obligations);
    expect(validateRuleObligations(undefined)).toEqual({});
    expect(parseBusinessRuleObligations({})).toEqual({});

    for (const bad of [
      null,
      [],
      { unknown: true },
      { review: {} },
      { review: { eligible: {} } },
      { review: { eligible: { capabilities: [] } } },
      { review: { eligible: { capabilities: ['Bad Cap'] } } },
      { review: { eligible: { principals: ['not-a-uuid'] } } },
      { review: { eligible: { groups: ['not-a-uuid'] } } },
      { review: { eligible: { capabilities: ['governance.review'] }, exclude_actor: 'yes' } },
      { review: { eligible: { capabilities: ['governance.review'] }, extra: 1 } },
      { evidence: [] },
      { evidence: [{ kind: 'Bad Kind' }] },
      { evidence: [{ kind: 'receipt', artifact_required: 'yes' }] },
    ]) {
      expect(() => parseBusinessRuleObligations(bad)).toThrow();
      expect(() => validateRuleObligations(bad)).toThrow();
    }
  });
});
