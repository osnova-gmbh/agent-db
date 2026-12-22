import { describe, expect, it, vi } from 'vitest';
import type { RequestIdentity } from '@agentdb/contracts';
import { dispatchQueueCleanupHttp } from '../../services/api/src/queue-cleanup-routes.ts';
import { dispatchGovernanceCoverageHttp } from '../../services/api/src/governance-coverage-routes.ts';
import { resolveHttpAuthClass } from '../../services/api/src/auth-catalog.ts';
import {
  dispatchQueueCleanupCommand,
  dispatchQueueCleanupQuery,
} from '../../packages/database/src/commands/queue-cleanup.ts';

const item = '0b4f3c9e-2a1d-4c3b-9f00-1234567890ab';
const definition = '7d2e1f00-aaaa-4bbb-8ccc-0123456789ab';
const tenant: RequestIdentity = { scope: 'tenant', tenantId: 't', principalId: 'p' };
const worker: RequestIdentity = { scope: 'worker', principalId: 'w' };
const platform: RequestIdentity = { scope: 'platform', principalId: 'op' };

function ports() {
  return {
    command: vi.fn((...args: [string, object, number]) =>
      Promise.resolve({ status: args[2], body: {} }),
    ),
    query: vi.fn((...args: [string, Record<string, unknown>]) =>
      Promise.resolve({ status: 200, body: { name: args[0] } }),
    ),
  };
}

function call(
  method: string,
  path: string,
  body: unknown,
  raw?: Record<string, string>,
  identity: RequestIdentity = tenant,
) {
  const p = ports();
  return {
    p,
    run: () => dispatchQueueCleanupHttp(method, path, body, identity, p.command, p.query, raw),
  };
}

describe('auth catalog registers the v2 cleanup and coverage routes', () => {
  it.each([
    ['GET', '/v1/queue/dead'],
    ['GET', '/v1/queue/stats'],
    ['POST', `/v1/queue/dead/${item}/redrive`],
    ['POST', `/v1/queue/dead/${item}/discard`],
    ['GET', '/v1/outbox/dead'],
    ['POST', `/v1/outbox/dead/${item}/redrive`],
    ['GET', '/v1/governance/coverage'],
  ])('%s %s is a client route', (method, path) => {
    expect(resolveHttpAuthClass(method, path)).toBe('client');
  });

  it.each([
    ['GET', `/v1/queue/dead/${item}/redrive`],
    ['POST', '/v1/queue/stats'],
    ['POST', '/v1/queue/dead'],
    ['POST', `/v1/queue/dead/not-a-uuid/redrive`],
  ])('%s %s is not routable', (method, path) => {
    expect(resolveHttpAuthClass(method, path)).toBeUndefined();
  });
});

describe('queue dead letter and stats routes', () => {
  it('lists the dead rows of the caller tenant, filtered by definition', async () => {
    const { p, run } = call('GET', '/v1/queue/dead', undefined, {
      definition_id: definition,
      limit: '25',
    });
    await run();
    expect(p.query).toHaveBeenCalledWith('queue.dead.list', {
      definitionId: definition,
      limit: 25,
    });
    expect(p.command).not.toHaveBeenCalled();
  });

  it.each([
    { tenant_id: definition },
    { limit: '0' },
    { limit: '501' },
    { limit: 'x' },
    { queue_name: 'q' },
  ])('rejects list query %j', (raw) => {
    const { p, run } = call('GET', '/v1/queue/dead', undefined, raw);
    expect(run).toThrow(expect.objectContaining({ code: 'validation_failed' }));
    expect(p.query).not.toHaveBeenCalled();
  });

  it('reads stats with an optional definition filter only', async () => {
    const { p, run } = call('GET', '/v1/queue/stats', undefined, { definition_id: definition });
    await run();
    expect(p.query).toHaveBeenCalledWith('queue.stats', { definitionId: definition });
    expect(call('GET', '/v1/queue/stats', undefined, { limit: '5' }).run).toThrow(
      expect.objectContaining({ code: 'validation_failed' }),
    );
  });

  it.each(['redrive', 'discard'] as const)(
    '%s requires a non-empty reason and nothing else',
    async (op) => {
      const path = `/v1/queue/dead/${item}/${op}`;
      for (const body of [
        undefined,
        null,
        [],
        {},
        { reason: '   ' },
        { reason: 7 },
        { reason: 'x'.repeat(513) },
        { reason: 'x', tenantId: 't' },
      ]) {
        const { p, run } = call('POST', path, body);
        expect(run).toThrow(expect.objectContaining({ code: 'validation_failed' }));
        expect(p.command).not.toHaveBeenCalled();
      }
      const { p, run } = call('POST', path, { reason: 'payload fixed' });
      await run();
      expect(p.command).toHaveBeenCalledWith(
        `queue.dead.${op}`,
        { itemId: item, reason: 'payload fixed' },
        200,
      );
    },
  );

  it('refuses worker callers before any command runs', () => {
    for (const [method, path, body] of [
      ['GET', '/v1/queue/dead', undefined],
      ['GET', '/v1/queue/stats', undefined],
      ['GET', '/v1/outbox/dead', undefined],
      ['POST', `/v1/queue/dead/${item}/redrive`, { reason: 'r' }],
      ['POST', `/v1/queue/dead/${item}/discard`, { reason: 'r' }],
      ['POST', `/v1/outbox/dead/${item}/redrive`, { reason: 'r' }],
    ] as const) {
      const { p, run } = call(method, path, body, undefined, worker);
      expect(run).toThrow(expect.objectContaining({ code: 'permission_denied' }));
      expect(p.command).not.toHaveBeenCalled();
      expect(p.query).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['redrive', 'queue.dead.redrive', `/v1/queue/dead/${item}/redrive`, { itemId: item }],
    ['discard', 'queue.dead.discard', `/v1/queue/dead/${item}/discard`, { itemId: item }],
  ] as const)('a platform operator may %s (CONTEXT 3.2)', async (_label, name, path, ids) => {
    const { p, run } = call('POST', path, { reason: 'operator fix' }, undefined, platform);
    await run();
    expect(p.command).toHaveBeenCalledWith(name, { ...ids, reason: 'operator fix' }, 200);
  });

  it('the outbox redrive stays tenant scoped: core.outbox_redrive takes the caller tenant', () => {
    const { p, run } = call(
      'POST',
      `/v1/outbox/dead/${item}/redrive`,
      { reason: 'r' },
      undefined,
      platform,
    );
    expect(run).toThrow(expect.objectContaining({ code: 'permission_denied' }));
    expect(p.command).not.toHaveBeenCalled();
  });

  it('platform scope does not read a tenant dead list or stats', () => {
    for (const path of ['/v1/queue/dead', '/v1/queue/stats', '/v1/outbox/dead'])
      expect(call('GET', path, undefined, {}, platform).run).toThrow(
        expect.objectContaining({ code: 'permission_denied' }),
      );
  });

  it('serves the outbox dead letter list and redrive', async () => {
    const list = call('GET', '/v1/outbox/dead', undefined, { limit: '5' });
    await list.run();
    expect(list.p.query).toHaveBeenCalledWith('outbox.dead.list', { limit: 5 });
    for (const raw of [{ definition_id: definition }, { after: item }, { limit: '501' }])
      expect(call('GET', '/v1/outbox/dead', undefined, raw).run).toThrow(
        expect.objectContaining({ code: 'validation_failed' }),
      );
    const redrive = call('POST', `/v1/outbox/dead/${item}/redrive`, { reason: 'smtp back' });
    await redrive.run();
    expect(redrive.p.command).toHaveBeenCalledWith(
      'outbox.dead.redrive',
      { deliveryId: item, reason: 'smtp back' },
      200,
    );
  });

  it('leaves unrelated paths to other routers', () => {
    expect(call('GET', '/v1/queue/items', undefined).run()).toBeUndefined();
    expect(call('PUT', '/v1/queue/dead', undefined).run()).toBeUndefined();
    expect(call('POST', `/v1/queue/dead/${item}/delete`, { reason: 'r' }).run()).toBeUndefined();
  });
});

describe('governance coverage route', () => {
  it('passes the enforcement point through', async () => {
    const p = ports();
    await dispatchGovernanceCoverageHttp('GET', '/v1/governance/coverage', tenant, p.query, {
      enforcement_point: 'action.mail.send',
    });
    expect(p.query).toHaveBeenCalledWith('governance.coverage.report', {
      enforcementPoint: 'action.mail.send',
    });
    await dispatchGovernanceCoverageHttp('GET', '/v1/governance/coverage', tenant, p.query, {});
    expect(p.query).toHaveBeenLastCalledWith('governance.coverage.report', {});
  });

  it.each([{ enforcement_point: 'Bad Point' }, { enforcement_point: '' }, { policy_id: 'x' }])(
    'rejects %j',
    (raw) => {
      const p = ports();
      expect(() =>
        dispatchGovernanceCoverageHttp('GET', '/v1/governance/coverage', tenant, p.query, raw),
      ).toThrow(expect.objectContaining({ code: 'validation_failed' }));
      expect(p.query).not.toHaveBeenCalled();
    },
  );

  it('requires tenant scope', () => {
    const p = ports();
    expect(() =>
      dispatchGovernanceCoverageHttp('GET', '/v1/governance/coverage', worker, p.query, {}),
    ).toThrow(expect.objectContaining({ code: 'permission_denied' }));
  });
});

describe('database dispatch binds tenant-free SQL parameters', () => {
  const client = () => ({ query: vi.fn(async () => ({ rows: [{ result: { ok: true } }] })) });
  const hash = Buffer.from('abcd', 'hex');

  it.each([
    ['queue.dead.redrive', 'core.cmd_redrive_queue_item', { itemId: item }],
    ['queue.dead.discard', 'core.cmd_discard_queue_item', { itemId: item }],
  ])('%s calls %s with id, reason, key and hash', async (name, fn, ids) => {
    const c = client();
    await expect(
      dispatchQueueCleanupCommand(c as never, name, { ...ids, reason: 'r' }, 'k1', hash),
    ).resolves.toEqual({ ok: true });
    const [sql, params] = c.query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain(`${fn}(`);
    expect(params).toEqual([item, 'r', 'k1', hash]);
  });

  it('outbox redrive binds S8 core.outbox_redrive with the context tenant', async () => {
    const c = client();
    await expect(
      dispatchQueueCleanupCommand(
        c as never,
        'outbox.dead.redrive',
        { deliveryId: item, reason: 'r' },
        'k',
        hash,
      ),
    ).resolves.toEqual({ deliveryId: item, outcome: 'pending' });
    const [sql, params] = c.query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('core.outbox_redrive(core.current_tenant_id(), $1::uuid, $2::text)');
    expect(params).toEqual([item, 'r']);
  });

  it('outbox dead list binds core.outbox_list_dead and maps rows to camelCase', async () => {
    const c = {
      query: vi.fn(async () => ({
        rows: [
          {
            delivery_id: item,
            recipient_id: 'r1',
            message_id: 'm1',
            attempt_count: 5,
            dead_reason: 'max_attempts',
            dead_at: '2026-12-22T14:00:00.000Z',
          },
        ],
      })),
    };
    await expect(dispatchQueueCleanupQuery(c as never, 'outbox.dead.list', {})).resolves.toEqual({
      items: [
        {
          deliveryId: item,
          recipientId: 'r1',
          messageId: 'm1',
          attemptCount: 5,
          deadReason: 'max_attempts',
          deadAt: '2026-12-22T14:00:00.000Z',
        },
      ],
    });
    const [sql, params] = c.query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain(
      'core.outbox_list_dead(core.current_tenant_id(), coalesce($1::integer, 100))',
    );
    expect(params).toEqual([null]);
  });

  it('rejects a missing reason or a malformed id before SQL', () => {
    const c = client();
    expect(() =>
      dispatchQueueCleanupCommand(c as never, 'queue.dead.redrive', { itemId: item }, 'k', hash),
    ).toThrow();
    expect(() =>
      dispatchQueueCleanupCommand(
        c as never,
        'queue.dead.discard',
        { itemId: 'x', reason: 'r' },
        'k',
        hash,
      ),
    ).toThrow();
    expect(c.query).not.toHaveBeenCalled();
    expect(dispatchQueueCleanupCommand(c as never, 'queue.redrive', {}, 'k', hash)).toBeUndefined();
  });

  it('queries pass nulls for omitted filters and never a tenant id', async () => {
    const c = client();
    await dispatchQueueCleanupQuery(c as never, 'queue.dead.list', {});
    await dispatchQueueCleanupQuery(c as never, 'governance.coverage.report', {});
    await dispatchQueueCleanupQuery(c as never, 'governance.coverage.report', {
      enforcementPoint: 'tool.search',
    });
    const calls = c.query.mock.calls as unknown as [string, unknown[]][];
    expect(calls.map(([sql]) => /core\.([a-z_]+)\(/.exec(sql)?.[1])).toEqual([
      'cmd_list_dead_queue_items',
      'get_governance_coverage',
      'get_governance_coverage',
    ]);
    expect(calls.map(([, params]) => params)).toEqual([
      [null, null, null],
      [{}],
      [{ enforcementPoint: 'tool.search' }],
    ]);
    for (const [sql] of calls) expect(sql).not.toMatch(/tenant|queue_name/);
  });

  it('stats read the invoker-rights view and map it to camelCase', async () => {
    const c = {
      query: vi.fn(async () => ({
        rows: [
          {
            tenant_id: 't',
            definition_id: definition,
            state: 'ready',
            item_count: '2',
            oldest_ready_age_seconds: 91.5,
          },
          {
            tenant_id: 't',
            definition_id: definition,
            state: 'dead',
            item_count: '1',
            oldest_ready_age_seconds: null,
          },
        ],
      })),
    };
    await expect(
      dispatchQueueCleanupQuery(c as never, 'queue.stats', { definitionId: definition }),
    ).resolves.toEqual({
      items: [
        {
          tenantId: 't',
          definitionId: definition,
          state: 'ready',
          count: 2,
          oldestReadyAgeSeconds: 91.5,
        },
        { tenantId: 't', definitionId: definition, state: 'dead', count: 1 },
      ],
    });
    const [sql, params] = c.query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('FROM core.queue_stats');
    expect(params).toEqual([definition]);
  });
});
