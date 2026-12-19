import { describe, expect, it } from 'vitest';
import type { RequestIdentity } from '@agentdb/contracts';
import { dispatchWave1Http } from '../../services/api/src/routes-wave1.js';

const TENANT = '11111111-1111-4111-8111-111111111111';
const PRINCIPAL = '22222222-2222-4222-8222-222222222222';
const ITEM = '33333333-3333-4333-8333-333333333333';
const identity: RequestIdentity = {
  scope: 'tenant',
  tenantId: TENANT,
  principalId: PRINCIPAL,
  requestId: '44444444-4444-4444-8444-444444444444',
  correlationId: '55555555-5555-4555-8555-555555555555',
};

function harness() {
  const calls: Array<{
    kind: string;
    name: string;
    input: Record<string, unknown>;
    status?: number;
  }> = [];
  const command = async (name: string, input: object, status: number) => {
    calls.push({ kind: 'command', name, input: input as Record<string, unknown>, status });
    return { status, body: {} };
  };
  const query = async (name: string, input: Record<string, unknown>) => {
    calls.push({ kind: 'query', name, input });
    return { status: 200, body: {} };
  };
  return { calls, command, query };
}

describe('dispatchWave1Http', () => {
  it('routes hold and release with tenant and actor taken from the identity', async () => {
    const h = harness();
    await dispatchWave1Http(
      'POST',
      `/v1/processing-items/${ITEM}/hold`,
      { reason: 'audit' },
      identity,
      h.command,
      h.query,
    );
    await dispatchWave1Http(
      'POST',
      `/v1/processing-items/${ITEM}/release`,
      undefined,
      identity,
      h.command,
      h.query,
    );
    expect(h.calls.map((c) => c.name)).toEqual(['processing.hold', 'processing.release']);
    expect(h.calls[0]!.input).toMatchObject({
      tenantId: TENANT,
      processingId: ITEM,
      actorPrincipalId: PRINCIPAL,
      reason: 'audit',
    });
    expect(h.calls[1]!.input).toEqual({
      tenantId: TENANT,
      processingId: ITEM,
      actorPrincipalId: PRINCIPAL,
    });
  });

  it('rejects unknown hold body keys and non-tenant scopes', () => {
    const h = harness();
    expect(() =>
      dispatchWave1Http(
        'POST',
        `/v1/processing-items/${ITEM}/hold`,
        { reason: 'x', tenantId: TENANT },
        identity,
        h.command,
        h.query,
      ),
    ).toThrow();
    expect(() =>
      dispatchWave1Http(
        'GET',
        '/v1/evolution/learnings',
        undefined,
        { ...identity, scope: 'platform' },
        h.command,
        h.query,
        {},
      ),
    ).toThrow();
  });

  it('routes the list reads with coerced limit and requires the signal role', async () => {
    const h = harness();
    await dispatchWave1Http('GET', '/v1/signals', undefined, identity, h.command, h.query, {
      role: 'worker',
      limit: '5',
    });
    expect(h.calls[0]).toMatchObject({
      kind: 'query',
      name: 'signals.list',
      input: { role: 'worker', limit: 5, tenantId: TENANT },
    });
    expect(() =>
      dispatchWave1Http('GET', '/v1/signals', undefined, identity, h.command, h.query, {}),
    ).toThrow();
    await dispatchWave1Http(
      'GET',
      '/v1/evolution/experiments',
      undefined,
      identity,
      h.command,
      h.query,
      { limit: '3' },
    );
    expect(h.calls[1]!.name).toBe('evolution.experiments.list');
  });

  it('ignores unrelated paths', () => {
    const h = harness();
    expect(
      dispatchWave1Http('GET', '/v1/other', undefined, identity, h.command, h.query),
    ).toBeUndefined();
  });
});
