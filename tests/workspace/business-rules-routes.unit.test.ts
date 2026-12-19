import { describe, expect, it } from 'vitest';
import { handleBusinessRulesRead } from '../../services/api/src/business-rules-read.ts';
import { dispatchBusinessRulesHttp } from '../../services/api/src/routes-business-rules.ts';

const ID = '00000000-0000-4000-8000-000000000001';
const publish = {
  setKey: 'invoice.limits',
  factsSchema: { amount: { type: 'integer' } },
  ruleAst: { op: 'const', value: true },
  effect: 'allow',
  rationale: 'because',
};

describe('business-rules HTTP routes', () => {
  it('routes publish, bind and evaluate as idempotent commands with the right statuses', async () => {
    const calls: Array<[string, number]> = [];
    const command = async (name: string, _input: object, status: number) => {
      calls.push([name, status]);
      return { status, body: {} };
    };
    await dispatchBusinessRulesHttp('POST', '/v1/business-rules/publish', publish, command);
    await dispatchBusinessRulesHttp(
      'POST',
      '/v1/business-rules/bind',
      { setKey: 'invoice.limits', scopeLevel: 'tenant' },
      command,
    );
    await dispatchBusinessRulesHttp(
      'POST',
      '/v1/business-rules/evaluate',
      { requestId: 'r1', facts: { amount: 1 } },
      command,
    );
    expect(calls).toEqual([
      ['businessRules.publish', 201],
      ['businessRules.bind', 200],
      ['businessRules.evaluate', 200],
    ]);
    expect(() =>
      dispatchBusinessRulesHttp(
        'POST',
        '/v1/business-rules/publish',
        { ...publish, x: 1 },
        command,
      ),
    ).toThrow('validation_failed');
    expect(
      dispatchBusinessRulesHttp('GET', '/v1/business-rules/publish', {}, command),
    ).toBeUndefined();
    expect(dispatchBusinessRulesHttp('POST', '/v1/other', {}, command)).toBeUndefined();
  });

  it('serves the active rules with a strong ETag, 304 on If-None-Match, in a read-only unit', async () => {
    const etag = `"${'a'.repeat(64)}"`;
    const seen: Array<{ name: string; input: Record<string, unknown> }> = [];
    const unitOfWork = {
      capability: 'api-request-unit-of-work' as const,
      run: () => Promise.reject(new Error('the GET must use runReadOnly')),
      runReadOnly: async (_identity: unknown, work: (scope: never) => Promise<unknown>) =>
        work({
          queries: {
            capability: 'api-core-query',
            execute: async (q: { name: string; input: Record<string, unknown> }) => {
              seen.push(q);
              return q.input['ifNoneMatch'] === etag
                ? { notModified: true, etag }
                : { notModified: false, etag, rules: [] };
            },
          },
        } as never),
    };
    const base = {
      method: 'GET',
      path: '/v1/business-rules/active',
      url: new URL(`http://x/v1/business-rules/active?setKey=invoice.limits&agentId=${ID}`),
      identity: {} as never,
      unitOfWork: unitOfWork as never,
    };
    const first = await handleBusinessRulesRead({ ...base, ifNoneMatch: undefined });
    expect(first).toMatchObject({ status: 200, body: { etag, rules: [] } });
    expect(first?.headers['etag']).toBe(etag);
    expect(seen[0]).toMatchObject({
      name: 'businessRules.active',
      input: { setKey: 'invoice.limits', agentId: ID },
    });
    const cached = await handleBusinessRulesRead({ ...base, ifNoneMatch: etag });
    expect(cached).toMatchObject({ status: 304, body: undefined });
    expect(cached?.headers['etag']).toBe(etag);
    await expect(
      handleBusinessRulesRead({
        ...base,
        url: new URL('http://x/v1/business-rules/active?bogus=1'),
        ifNoneMatch: undefined,
      }),
    ).rejects.toThrow('validation_failed');
    expect(
      await handleBusinessRulesRead({ ...base, method: 'POST', ifNoneMatch: undefined }),
    ).toBeUndefined();
  });
});
