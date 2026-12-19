import { describe, expect, it } from 'vitest';
import {
  contentDigestHex,
  evaluateEffective,
  evaluateRuleAst,
  parseFactsSchema,
  parseRuleAst,
  resolveEffective,
  validateFacts,
  versionEtag,
  type EffectiveVersion,
  type RuleExpr,
} from '../../packages/database/src/commands/business-rules-engine.ts';
import {
  parseActiveBusinessRulesQuery,
  parseBindBusinessRuleRequest,
  parseEvaluateBusinessRulesRequest,
  parsePublishBusinessRuleRequest,
} from '../../packages/contracts/src/business-rules.ts';
import {
  etagMatches,
  handleBusinessRulesRead,
} from '../../services/api/src/business-rules-read.ts';
import { dispatchBusinessRulesHttp } from '../../services/api/src/routes-business-rules.ts';

const SCHEMA = parseFactsSchema({
  amount: { type: 'integer' },
  currency: { type: 'enum', values: ['EUR', 'USD'] },
  vendor: { type: 'string', required: false },
  approved: { type: 'boolean' },
});
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ast = (value: unknown): RuleExpr => parseRuleAst(value, SCHEMA);
const facts = { amount: 150, currency: 'EUR', approved: false };

describe('typed business-rules engine', () => {
  it('evaluates comparisons, membership, boolean logic and presence deterministically', () => {
    const big = ast({
      op: 'and',
      args: [
        { op: 'gt', left: { fact: 'amount' }, right: { literal: 100 } },
        { op: 'in', left: { fact: 'currency' }, values: ['EUR', 'USD'] },
        { op: 'not', arg: { op: 'eq', left: { fact: 'approved' }, right: { literal: true } } },
      ],
    });
    expect(evaluateRuleAst(big, facts)).toBe(true);
    expect(evaluateRuleAst(big, { ...facts, amount: 100 })).toBe(false);
    expect(evaluateRuleAst(ast({ op: 'exists', fact: 'vendor' }), facts)).toBe(false);
    expect(evaluateRuleAst(ast({ op: 'exists', fact: 'vendor' }), { ...facts, vendor: 'x' })).toBe(
      true,
    );
    // Absent optional fact: every comparison on it is false, including ne.
    const ne = ast({ op: 'ne', left: { fact: 'vendor' }, right: { literal: 'acme' } });
    expect(evaluateRuleAst(ne, facts)).toBe(false);
    expect(evaluateRuleAst(ne, { ...facts, vendor: 'other' })).toBe(true);
    expect(evaluateRuleAst(ast({ op: 'const', value: true }), {})).toBe(true);
    for (let i = 0; i < 5; i += 1) expect(evaluateRuleAst(big, facts)).toBe(true);
  });

  it('rejects ill-typed, undeclared, oversized and unknown-shape rules at parse time', () => {
    const bad: unknown[] = [
      { op: 'gt', left: { fact: 'currency' }, right: { literal: 'EUR' } },
      { op: 'eq', left: { fact: 'amount' }, right: { literal: 'ten' } },
      { op: 'eq', left: { fact: 'currency' }, right: { literal: 'GBP' } },
      { op: 'eq', left: { fact: 'nope' }, right: { literal: 1 } },
      { op: 'eq', left: { fact: 'amount' }, right: { literal: 1.5 } },
      { op: 'eq', left: { fact: 'amount' }, right: { literal: 1 }, extra: true },
      { op: 'and', args: [{ op: 'const', value: true }] },
      { op: 'in', left: { fact: 'amount' }, values: [1, 'two'] },
      { op: 'exists', fact: 'nope' },
      { op: 'call', fn: 'now' },
      { op: 'eq', left: { fact: 'amount', literal: 1 }, right: { literal: 1 } },
    ];
    for (const node of bad)
      expect(() => ast(node), JSON.stringify(node)).toThrow('validation_failed');
    let deep: unknown = { op: 'const', value: true };
    for (let i = 0; i < 17; i += 1) deep = { op: 'not', arg: deep };
    expect(() => ast(deep)).toThrow('validation_failed');
    expect(() => parseFactsSchema({ 'Bad-Name': { type: 'string' } })).toThrow();
    expect(() => parseFactsSchema({ a: { type: 'float' } })).toThrow();
    expect(() => parseFactsSchema({ a: { type: 'enum' } })).toThrow();
    expect(() => parseFactsSchema({})).toThrow();
  });

  it('validates facts fail-closed but ignores undeclared facts', () => {
    expect(() => validateFacts(SCHEMA, facts)).not.toThrow();
    expect(() => validateFacts(SCHEMA, { ...facts, other: 1 })).not.toThrow();
    expect(() => validateFacts(SCHEMA, { currency: 'EUR', approved: true })).toThrow();
    expect(() => validateFacts(SCHEMA, { ...facts, amount: 1.5 })).toThrow();
    expect(() => validateFacts(SCHEMA, { ...facts, currency: 'GBP' })).toThrow();
    expect(() => validateFacts(SCHEMA, { ...facts, approved: 'yes' })).toThrow();
  });

  it('hashes canonical content independent of key order', () => {
    const a = contentDigestHex({
      factsSchema: SCHEMA,
      ruleAst: ast({ op: 'const', value: true }),
      effect: 'allow',
      isWall: false,
      rationale: 'r',
    });
    const b = contentDigestHex({
      rationale: 'r',
      isWall: false,
      effect: 'allow',
      ruleAst: { value: true, op: 'const' } as RuleExpr,
      factsSchema: SCHEMA,
    });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(versionEtag('s', 1, a)).not.toBe(versionEtag('s', 2, a));
  });
});

function version(
  setKey: string,
  scopeLevel: EffectiveVersion['scopeLevel'],
  n: number,
  over: Partial<EffectiveVersion> = {},
): EffectiveVersion {
  return {
    bindingId: ID(n),
    setKey,
    versionId: ID(100 + n),
    version: 1,
    scopeLevel,
    scopeKey: `${scopeLevel}:::`,
    boundAt: `2026-12-19T00:00:0${n}.000000Z`,
    isWall: false,
    effect: 'allow',
    rationale: 'r',
    etag: `${n}`.padStart(64, '0'),
    factsSchema: SCHEMA,
    ruleAst: ast({ op: 'const', value: true }),
    ...over,
  };
}

describe('effective resolution and verdicts', () => {
  it('lets the most specific scope override, but never overrides walls', () => {
    const effective = resolveEffective([
      version('limits', 'system', 1, { isWall: true, effect: 'deny' }),
      version('limits', 'tenant', 2),
      version('limits', 'agent', 3),
      version('other', 'tenant', 4),
      version('other', 'system', 5),
    ]);
    expect(effective.map((e) => `${e.setKey}:${e.scopeLevel}`)).toEqual([
      'limits:agent',
      'limits:system',
      'other:tenant',
    ]);
  });

  it('picks the strongest matched gate, lists signals and is order independent', () => {
    const list = [
      version('a', 'tenant', 1, { effect: 'allow' }),
      version('b', 'tenant', 2, { effect: 'require_review' }),
      version('c', 'tenant', 3, { effect: 'deny', ruleAst: ast({ op: 'const', value: false }) }),
      version('d', 'tenant', 4, { effect: 'signal' }),
    ];
    const forward = evaluateEffective(resolveEffective(list), facts);
    const reversed = evaluateEffective(resolveEffective([...list].reverse()), facts);
    expect(forward).toEqual(reversed);
    expect(forward.outcome).toBe('require_review');
    expect(forward.decidedBy?.setKey).toBe('b');
    expect(forward.signals).toEqual([{ setKey: 'd', versionId: ID(104) }]);
    expect(forward.items.find((i) => i.setKey === 'c')?.matched).toBe(false);
    expect(evaluateEffective([], facts).outcome).toBe('allow');
    expect(() => evaluateEffective(list, { currency: 'EUR' })).toThrow('validation_failed');
  });
});

describe('business-rules contracts and routes', () => {
  const publish = {
    setKey: 'invoice.limits',
    factsSchema: { amount: { type: 'integer' } },
    ruleAst: { op: 'const', value: true },
    effect: 'allow',
    rationale: 'because',
  };
  it('parses publish, bind, evaluate and active queries strictly', () => {
    expect(parsePublishBusinessRuleRequest(publish).setKey).toBe('invoice.limits');
    for (const bad of [
      { ...publish, extra: 1 },
      { ...publish, setKey: 'Bad Key' },
      { ...publish, effect: 'maybe' },
      { ...publish, rationale: '' },
      { ...publish, factsSchema: [] },
    ])
      expect(() => parsePublishBusinessRuleRequest(bad)).toThrow('validation_failed');

    expect(
      parseBindBusinessRuleRequest({ versionId: ID(1), scopeLevel: 'tenant' }).scopeLevel,
    ).toBe('tenant');
    expect(
      parseBindBusinessRuleRequest({
        versionId: ID(1),
        scopeLevel: 'agent_user',
        agentId: ID(2),
        userId: ID(3),
      }),
    ).toMatchObject({ agentId: ID(2), userId: ID(3) });
    expect(() => parseBindBusinessRuleRequest({ versionId: ID(1), scopeLevel: 'agent' })).toThrow();
    expect(() =>
      parseBindBusinessRuleRequest({ versionId: ID(1), scopeLevel: 'tenant', agentId: ID(2) }),
    ).toThrow();
    expect(() =>
      parseBindBusinessRuleRequest({ versionId: ID(1), scopeLevel: 'system' }),
    ).toThrow();
    expect(() =>
      parseBindBusinessRuleRequest({ versionId: ID(1), scopeLevel: 'tenant' }, { platform: true }),
    ).toThrow();
    expect(
      parseBindBusinessRuleRequest({ versionId: ID(1), scopeLevel: 'system' }, { platform: true }),
    ).toMatchObject({ scopeLevel: 'system' });

    expect(parseEvaluateBusinessRulesRequest({ facts: { a: 1 }, groupIds: [ID(1)] }).facts).toEqual(
      {
        a: 1,
      },
    );
    expect(() => parseEvaluateBusinessRulesRequest({ facts: {}, userId: ID(1) })).toThrow();
    expect(() => parseEvaluateBusinessRulesRequest({})).toThrow();
    const q = parseActiveBusinessRulesQuery(
      'invoice.limits',
      new URLSearchParams(`agentId=${ID(1)}&groupIds=${ID(2)},${ID(3)}`),
    );
    expect(q.groupIds).toEqual([ID(2), ID(3)]);
    expect(() => parseActiveBusinessRulesQuery('x', new URLSearchParams('foo=1'))).toThrow();
    expect(() => parseActiveBusinessRulesQuery('X!', new URLSearchParams())).toThrow();
  });

  it('routes publish/bind as idempotent commands and marks the platform variants', async () => {
    const calls: Array<{ name: string; input: Record<string, unknown>; status: number }> = [];
    const command = async (name: string, input: object, status: number) => {
      calls.push({ name, input: input as Record<string, unknown>, status });
      return { status, body: {} };
    };
    await dispatchBusinessRulesHttp('POST', '/v1/business-rules/versions', publish, command);
    await dispatchBusinessRulesHttp('POST', '/v1/admin/business-rules/versions', publish, command);
    await dispatchBusinessRulesHttp(
      'POST',
      '/v1/business-rules/bindings',
      { versionId: ID(1), scopeLevel: 'tenant' },
      command,
    );
    expect(calls.map((c) => [c.name, c.status, c.input['system']])).toEqual([
      ['business_rules.publish', 201, undefined],
      ['business_rules.publish', 201, true],
      ['business_rules.bind', 200, undefined],
    ]);
    expect(
      dispatchBusinessRulesHttp('GET', '/v1/business-rules/versions', {}, command),
    ).toBeUndefined();
    expect(dispatchBusinessRulesHttp('POST', '/v1/other', {}, command)).toBeUndefined();
  });

  it('serves ETag-cached active rules and read-only evaluations', async () => {
    const etag = 'a'.repeat(64);
    const seen: string[] = [];
    const unitOfWork = {
      capability: 'api-request-unit-of-work' as const,
      run: () => Promise.reject(new Error('writes are not allowed on this path')),
      runReadOnly: async (_identity: unknown, work: (scope: never) => Promise<unknown>) =>
        work({
          queries: {
            capability: 'api-core-query',
            execute: async (q: { name: string }) => {
              seen.push(q.name);
              return q.name === 'business_rules.active'
                ? { etag, items: [] }
                : { outcome: 'allow', decidedBy: null, items: [], signals: [], etag };
            },
          },
        } as never),
    };
    const base = {
      identity: {} as never,
      unitOfWork: unitOfWork as never,
      body: {},
    };
    const url = new URL('http://x/v1/business-rules/sets/invoice.limits/active');
    const first = await handleBusinessRulesRead({
      ...base,
      method: 'GET',
      path: url.pathname,
      url,
      ifNoneMatch: undefined,
    });
    expect(first?.status).toBe(200);
    expect(first?.headers['etag']).toBe(`"${etag}"`);
    const cached = await handleBusinessRulesRead({
      ...base,
      method: 'GET',
      path: url.pathname,
      url,
      ifNoneMatch: `"${etag}"`,
    });
    expect(cached).toMatchObject({ status: 304, body: undefined });
    const stale = await handleBusinessRulesRead({
      ...base,
      method: 'GET',
      path: url.pathname,
      url,
      ifNoneMatch: `W/"${etag}"`,
    });
    expect(stale?.status).toBe(200);
    const evaluation = await handleBusinessRulesRead({
      ...base,
      method: 'POST',
      path: '/v1/business-rules/evaluations',
      url: new URL('http://x/v1/business-rules/evaluations'),
      body: { facts: { amount: 1 } },
      ifNoneMatch: undefined,
    });
    expect(evaluation?.status).toBe(200);
    expect(seen).toEqual([
      'business_rules.active',
      'business_rules.active',
      'business_rules.active',
      'business_rules.evaluate',
    ]);
    expect(
      await handleBusinessRulesRead({
        ...base,
        method: 'POST',
        path: '/v1/other',
        url,
        ifNoneMatch: undefined,
      }),
    ).toBeUndefined();
    expect(etagMatches('"b", "' + etag + '"', etag)).toBe(true);
    expect(etagMatches('*', etag)).toBe(true);
    expect(etagMatches(undefined, etag)).toBe(false);
  });
});

/**
 * Cases ported from #422's parallel 3B engine, translated to this engine's AST. Not ported,
 * because this engine's closed language deliberately omits them: first-hit decision tables,
 * scaled `decimal` facts, `prefix` matching and nested dotted fact paths.
 */
describe('ported #422 engine cases', () => {
  const RATED = parseFactsSchema({
    amountCents: { type: 'integer' },
    express: { type: 'boolean' },
    sku: { type: 'string', required: false },
    rating: { type: 'enum', values: ['A', 'B', 'C'] },
  });
  const rated = (value: unknown): RuleExpr => parseRuleAst(value, RATED);
  const AMOUNT_AND_RATING = {
    op: 'and',
    args: [
      { op: 'lt', left: { fact: 'amountCents' }, right: { literal: 300000 } },
      { op: 'eq', left: { fact: 'rating' }, right: { literal: 'A' } },
    ],
  };

  it('evaluates amountCents < 300000 AND rating == "A" exactly at the boundary', () => {
    const rule = rated(AMOUNT_AND_RATING);
    const f = (amountCents: number, rating: string) => ({ amountCents, rating, express: false });
    expect(evaluateRuleAst(rule, f(299999, 'A'))).toBe(true);
    expect(evaluateRuleAst(rule, f(300000, 'A'))).toBe(false);
    expect(evaluateRuleAst(rule, f(10, 'B'))).toBe(false);
  });

  it('rejects mistyped literals, enum misuse, unknown operators and unbounded shapes', () => {
    const cmp = (op: string, fact: string, literal: unknown) => ({
      op,
      left: { fact },
      right: { literal },
    });
    for (const node of [
      cmp('lt', 'amountCents', '300000'),
      cmp('lt', 'amountCents', 1.5),
      cmp('lt', 'rating', 'A'),
      cmp('gt', 'express', true),
      cmp('eq', 'rating', 'Z'),
      cmp('eq', 'express', 'yes'),
      cmp('regex', 'sku', 'a'),
      { op: 'in', left: { fact: 'rating' }, values: [] },
      { op: 'and', args: [] },
    ])
      expect(() => rated(node), JSON.stringify(node)).toThrow('validation_failed');
    const wide = {
      op: 'and',
      args: Array.from({ length: 20 }, () => ({
        op: 'or',
        args: Array.from({ length: 30 }, () => cmp('eq', 'express', true)),
      })),
    };
    expect(() => rated(wide)).toThrow('validation_failed');
  });

  it('supports or/not/in/ne composites and fails closed on missing optional facts', () => {
    const composite = rated({
      op: 'or',
      args: [
        { op: 'not', arg: { op: 'in', left: { fact: 'rating' }, values: ['A', 'B'] } },
        { op: 'eq', left: { fact: 'sku' }, right: { literal: 'EU-1' } },
        { op: 'ne', left: { fact: 'express' }, right: { literal: false } },
      ],
    });
    const base = { amountCents: 1, express: false };
    expect(evaluateRuleAst(composite, { ...base, rating: 'C' })).toBe(true);
    expect(evaluateRuleAst(composite, { ...base, rating: 'A', sku: 'EU-1' })).toBe(true);
    expect(evaluateRuleAst(composite, { ...base, rating: 'A', express: true })).toBe(true);
    expect(evaluateRuleAst(composite, { ...base, rating: 'B', sku: 'US-1' })).toBe(false);
    expect(evaluateRuleAst(composite, { ...base, rating: 'B' })).toBe(false);
    expect(() => validateFacts(RATED, { ...base, amountCents: '5', rating: 'A' })).toThrow();
  });

  it('a matched signal rule never gates, alone or beside a live gate', () => {
    const v = (setKey: string, effect: EffectiveVersion['effect'], n: number) =>
      version(setKey, 'tenant', n, {
        effect,
        factsSchema: RATED,
        ruleAst: rated(AMOUNT_AND_RATING),
      });
    const f = { amountCents: 1, rating: 'A', express: false };
    const alone = evaluateEffective([v('order.shadow', 'signal', 1)], f);
    expect(alone).toMatchObject({ outcome: 'allow', decidedBy: null });
    expect(alone.signals).toHaveLength(1);
    const beside = evaluateEffective(
      [v('order.limit', 'deny', 2), v('order.shadow', 'signal', 3)],
      f,
    );
    expect(beside.outcome).toBe('deny');
    expect(beside.decidedBy?.setKey).toBe('order.limit');
    expect(beside.signals.map((s) => s.setKey)).toEqual(['order.shadow']);
  });
});

describe('shadow-hit recording on the evaluation route', () => {
  it('stays read-only without signals and records matched signals in one write unit', async () => {
    const etag = 'c'.repeat(64);
    const calls: string[] = [];
    let signals: unknown[] = [];
    const unitOfWork = {
      capability: 'api-request-unit-of-work' as const,
      runReadOnly: async (_identity: unknown, work: (scope: never) => Promise<unknown>) =>
        work({
          queries: {
            capability: 'api-core-query',
            execute: async (q: { name: string }) => {
              calls.push(`read:${q.name}`);
              return { outcome: 'allow', decidedBy: null, items: [], signals, etag };
            },
          },
        } as never),
      run: async (_identity: unknown, work: (scope: never) => Promise<unknown>) =>
        work({
          commands: {
            capability: 'api-core-command',
            execute: async (c: { name: string; input: Record<string, unknown> }) => {
              calls.push(`write:${c.name}:${String(c.input['requestId'])}`);
              expect(c.input['idempotencyKey']).toBe('business-rule-shadow:req-1');
              expect(c.input['facts']).toEqual({ amount: 1 });
              return { outcome: 'allow', decidedBy: null, items: [], signals: ['s'], etag };
            },
          },
        } as never),
    };
    const call = () =>
      handleBusinessRulesRead({
        method: 'POST',
        path: '/v1/business-rules/evaluations',
        url: new URL('http://x/v1/business-rules/evaluations'),
        body: { facts: { amount: 1 } },
        identity: { requestId: 'req-1' } as never,
        ifNoneMatch: undefined,
        unitOfWork: unitOfWork as never,
      });
    expect((await call())?.body).toMatchObject({ signals: [] });
    expect(calls).toEqual(['read:business_rules.evaluate']);
    signals = [{ setKey: 'order.shadow', versionId: ID(1) }];
    const recorded = await call();
    expect(recorded).toMatchObject({ status: 200, body: { signals: ['s'] } });
    expect(calls).toEqual([
      'read:business_rules.evaluate',
      'read:business_rules.evaluate',
      'write:business_rules.record_shadow_hits:req-1',
    ]);
  });
});
