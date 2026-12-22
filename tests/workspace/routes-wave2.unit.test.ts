import { describe, expect, it } from 'vitest';
import type { RequestIdentity } from '@agentdb/contracts';
import { dispatchWave2Http } from '../../services/api/src/routes-wave2.js';

const TENANT = '11111111-1111-4111-8111-111111111111';
const PRINCIPAL = '22222222-2222-4222-8222-222222222222';
const INSTALLATION = '33333333-3333-4333-8333-333333333333';
const identity: RequestIdentity = {
  scope: 'tenant',
  tenantId: TENANT,
  principalId: PRINCIPAL,
  requestId: '44444444-4444-4444-8444-444444444444',
  correlationId: '55555555-5555-4555-8555-555555555555',
};

function harness(queryBody: unknown = {}) {
  const calls: Array<{ kind: string; name: string; input: Record<string, unknown>; key?: string }> =
    [];
  const command = async (name: string, input: object, status: number, key?: string) => {
    calls.push({ kind: 'command', name, input: input as Record<string, unknown>, key });
    return { status, body: {} };
  };
  const query = async (name: string, input: Record<string, unknown>) => {
    calls.push({ kind: 'query', name, input });
    return { status: 200, body: queryBody };
  };
  return { calls, command, query };
}

function call(
  h: ReturnType<typeof harness>,
  method: string,
  path: string,
  body: unknown,
  extra: { raw?: Record<string, string>; inm?: string; id?: RequestIdentity } = {},
) {
  return dispatchWave2Http(
    method,
    path,
    body,
    extra.id ?? identity,
    'idem-1',
    h.command,
    h.query,
    extra.raw,
    extra.inm,
  );
}

describe('dispatchWave2Http', () => {
  it('routes all six lifecycle hooks and falls back to requestId as the idempotency key', async () => {
    const h = harness();
    for (const hook of ['pre-agent', 'post-agent', 'pre-llm', 'post-llm', 'pre-tool', 'post-tool'])
      await call(h, 'POST', `/v1/governance/hooks/${hook}`, { requestId: 'req-1' });
    expect(h.calls.map((c) => c.name)).toEqual([
      'governance.hook.pre-agent',
      'governance.hook.post-agent',
      'governance.hook.pre-llm',
      'governance.hook.post-llm',
      'governance.hook.pre-tool',
      'governance.hook.post-tool',
    ]);
    expect(h.calls.every((c) => c.key === 'req-1')).toBe(true);
  });

  it('rejects usage on a hook that does not meter tokens and unknown hook names', async () => {
    const h = harness();
    expect(() =>
      call(h, 'POST', '/v1/governance/hooks/pre-tool', { requestId: 'r', usage: { tokens: 1 } }),
    ).toThrow('validation_failed');
    expect(call(h, 'POST', '/v1/governance/hooks/pre-nothing', { requestId: 'r' })).toBeUndefined();
  });

  it('requires tenant scope for governance and business rule routes', () => {
    const h = harness();
    const platform = { ...identity, scope: 'platform' } as unknown as RequestIdentity;
    expect(() =>
      call(h, 'POST', '/v1/governance/hooks/pre-llm', { requestId: 'r' }, { id: platform }),
    ).toThrow('tenant scope required');
    expect(() => call(h, 'GET', '/v1/business-rules/active', undefined, { id: platform })).toThrow(
      'tenant scope required',
    );
  });

  it('passes the verified attempt credential to governance commands of an attempt caller', async () => {
    const h = harness();
    const worker = {
      scope: 'worker',
      tenantId: TENANT,
      principalId: PRINCIPAL,
      attemptId: '66666666-6666-4666-8666-666666666666',
      attemptToken: 'e'.repeat(64),
      requestId: identity.requestId,
      correlationId: identity.correlationId,
    } as RequestIdentity;
    await call(h, 'POST', '/v1/governance/hooks/pre-llm', { requestId: 'r' }, { id: worker });
    await call(
      h,
      'POST',
      '/v1/governance/decisions',
      { requestId: 'r', ruleId: 'rule-1', predictedAnswer: true },
      { id: worker },
    );
    const attempt = {
      attemptId: worker.attemptId,
      attemptToken: worker.attemptToken,
      workerPrincipalId: PRINCIPAL,
    };
    expect(h.calls.map((c) => c.input['attempt'])).toEqual([attempt, attempt]);
    // A client caller never carries an attempt, and a body cannot supply one.
    await call(h, 'POST', '/v1/governance/hooks/pre-llm', { requestId: 'r' });
    expect(h.calls[2]!.input).not.toHaveProperty('attempt');
    expect(() =>
      call(h, 'POST', '/v1/governance/hooks/pre-llm', { requestId: 'r', attempt }),
    ).toThrow('validation_failed');
    // A worker without a verified attempt is refused as before.
    const { attemptId: _a, attemptToken: _t, ...bare } = worker;
    void _a;
    void _t;
    expect(() =>
      call(
        h,
        'POST',
        '/v1/governance/hooks/pre-llm',
        { requestId: 'r' },
        {
          id: bare as RequestIdentity,
        },
      ),
    ).toThrow('tenant scope required');
  });

  it('accepts enforcementPoint and subjectId on hooks and decisions', async () => {
    const h = harness();
    const subjectId = '77777777-7777-4777-8777-777777777777';
    await call(h, 'POST', '/v1/governance/hooks/pre-llm', {
      requestId: 'model-spend:c1',
      enforcementPoint: 'llm.call',
      subjectId,
      usage: { tokens: 10 },
    });
    expect(h.calls[0]!.input).toMatchObject({ enforcementPoint: 'llm.call', subjectId });
    for (const enforcementPoint of ['LLM.CALL', 'model.call', '', 'x'.repeat(161)])
      expect(() =>
        call(h, 'POST', '/v1/governance/hooks/pre-llm', { requestId: 'r', enforcementPoint }),
      ).toThrow('validation_failed');
    expect(() =>
      call(h, 'POST', '/v1/governance/hooks/pre-llm', { requestId: 'r', subjectId: 'run-1' }),
    ).toThrow('validation_failed');
    await call(h, 'POST', '/v1/governance/decisions', {
      requestId: 'r',
      ruleId: 'rule-1',
      predictedAnswer: true,
      enforcementPoint: 'tool.search',
      subjectId,
    });
    expect(h.calls[1]!.input).toMatchObject({ enforcementPoint: 'tool.search', subjectId });
  });

  it('routes admin control-plane commands with path ids', async () => {
    const h = harness();
    await call(h, 'POST', `/v1/admin/tenants/${TENANT}/modules/apply`, {
      moduleKey: 'ledger',
      version: '1.0.0',
      sql: 'select 1',
    });
    await call(h, 'GET', `/v1/admin/tenants/${TENANT}/modules`, undefined);
    await call(h, 'POST', `/v1/admin/installations/${INSTALLATION}/successor`, {
      semanticVersion: '2.0.0',
      policySetDigest: `sha256:${'a'.repeat(64)}`,
      hookSpecDigest: `sha256:${'b'.repeat(64)}`,
      modelId: 'model-1',
      promptDigest: `sha256:${'c'.repeat(64)}`,
      workerTokens: [],
    });
    expect(h.calls.map((c) => c.name)).toEqual([
      'admin.modules.apply',
      'admin.modules.list',
      'admin.installations.successor',
    ]);
    expect(h.calls[0]!.input).toMatchObject({ tenantId: TENANT, actorPrincipalId: PRINCIPAL });
    expect(h.calls[2]!.input).toMatchObject({ installationId: INSTALLATION });
  });

  it('serves active business rules with a strong ETag and 304 on If-None-Match', async () => {
    const fresh = harness({ notModified: false, etag: '"abc"', rules: [], ruleSets: [] });
    const ok = await call(fresh, 'GET', '/v1/business-rules/active', undefined, {
      raw: { setKey: 'limits.spend' },
    });
    expect(ok).toMatchObject({
      status: 200,
      body: { rules: [], ruleSets: [] },
      headers: { etag: '"abc"' },
    });
    const cached = harness({ notModified: true, etag: '"abc"' });
    const notModified = await call(cached, 'GET', '/v1/business-rules/active', undefined, {
      inm: '"abc"',
    });
    expect(notModified).toMatchObject({ status: 304, headers: { etag: '"abc"' } });
    expect(cached.calls[0]!.input).toMatchObject({ ifNoneMatch: '"abc"' });
  });

  it('routes the four-eyes approve and reject commands for exactly one change, tenant scope only', async () => {
    const h = harness();
    const versionId = '66666666-6666-4666-8666-666666666666';
    await call(h, 'POST', '/v1/business-rules/approve', { versionId });
    await call(h, 'POST', '/v1/business-rules/reject', { bindingId: versionId });
    expect(h.calls).toMatchObject([
      { kind: 'command', name: 'businessRules.approve', input: { versionId } },
      { kind: 'command', name: 'businessRules.reject', input: { bindingId: versionId } },
    ]);
    for (const body of [{}, { versionId, bindingId: versionId }, { versionId: 'x' }, { other: 1 }])
      expect(() => call(h, 'POST', '/v1/business-rules/approve', body)).toThrow(
        'validation_failed',
      );
    const platform = { ...identity, scope: 'platform' } as unknown as RequestIdentity;
    expect(() =>
      call(h, 'POST', '/v1/business-rules/approve', { versionId }, { id: platform }),
    ).toThrow('tenant scope required');
    expect(h.calls).toHaveLength(2);
  });

  it('serves an attempt its effective rules with the verified attempt credential only', async () => {
    const attemptId = '77777777-7777-4777-8777-777777777777';
    const path = `/v1/worker/attempts/${attemptId}/business-rules`;
    const worker = {
      scope: 'worker',
      tenantId: TENANT,
      principalId: PRINCIPAL,
      attemptId,
      attemptToken: 'token-1',
      requestId: identity.requestId,
      correlationId: identity.correlationId,
    } as RequestIdentity;
    const h = harness({
      notModified: false,
      etag: '"e"',
      attemptId,
      runId: INSTALLATION,
      rules: [],
      ruleSets: [],
    });
    const ok = await call(h, 'GET', path, undefined, {
      id: worker,
      raw: { setKey: 'refund.limit' },
    });
    expect(ok).toMatchObject({ status: 200, body: { attemptId, runId: INSTALLATION, rules: [] } });
    expect(h.calls[0]).toMatchObject({
      kind: 'query',
      name: 'businessRules.attempt',
      input: {
        setKey: 'refund.limit',
        attempt: { attemptId, attemptToken: 'token-1', workerPrincipalId: PRINCIPAL },
      },
    });
    // A client, a worker without its attempt token, or another attempt's path is refused.
    for (const id of [
      identity,
      { ...worker, attemptToken: undefined } as unknown as RequestIdentity,
      { ...worker, attemptId: INSTALLATION },
    ])
      expect(() => call(h, 'GET', path, undefined, { id })).toThrow(
        expect.objectContaining({ code: 'authentication_required' }),
      );
    expect(() =>
      call(h, 'GET', path, undefined, { id: worker, raw: { tenantId: TENANT } }),
    ).toThrow('validation_failed');
    const cached = harness({ notModified: true, etag: '"e"' });
    expect(await call(cached, 'GET', path, undefined, { id: worker, inm: '"e"' })).toMatchObject({
      status: 304,
    });
  });

  it('does not claim unrelated routes', () => {
    const h = harness();
    expect(call(h, 'GET', '/v1/signals', undefined)).toBeUndefined();
  });
});
