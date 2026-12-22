import { describe, expect, it } from 'vitest';
import type { RequestIdentity } from '@agentdb/contracts';
import { HTTP_OPERATIONS } from '@agentdb/contracts';
import {
  ACTIVE_HTTP_OPERATIONS,
  V2_HTTP_OPERATIONS,
  isRemovedV1Operation,
  resolveHttpAuthClass,
} from '../../services/api/src/auth-catalog.js';
import { dispatchQueueCleanupHttp } from '../../services/api/src/routes-queue-cleanup.js';
import { dispatchGovernanceCoverageHttp } from '../../services/api/src/routes-governance-coverage.js';
import {
  dispatchQueueCleanupCommand,
  dispatchQueueCleanupQuery,
} from '../../packages/database/src/commands/queue-cleanup.js';
import type { SqlClient } from '../../packages/database/src/sql.js';

const TENANT = '11111111-1111-4111-8111-111111111111';
const ITEM = '33333333-3333-4333-8333-333333333333';
const DEFINITION = '66666666-6666-4666-8666-666666666666';
const tenant: RequestIdentity = {
  scope: 'tenant',
  tenantId: TENANT,
  principalId: '22222222-2222-4222-8222-222222222222',
  requestId: '44444444-4444-4444-8444-444444444444',
  correlationId: '55555555-5555-4555-8555-555555555555',
};
const platform: RequestIdentity = { ...tenant, scope: 'platform', tenantId: undefined };

function harness() {
  const calls: Array<{ kind: string; name: string; input: Record<string, unknown> }> = [];
  const command = async (name: string, input: object, status: number) => {
    calls.push({ kind: 'command', name, input: input as Record<string, unknown> });
    return { status, body: {} };
  };
  const query = async (name: string, input: Record<string, unknown>) => {
    calls.push({ kind: 'query', name, input });
    return { status: 200, body: {} };
  };
  return { calls, command, query };
}

function recordingClient() {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const client = {
    query: async (sql: string, params: unknown[] = []) => {
      statements.push({ sql, params });
      return { rows: [{ result: { ok: true } }], rowCount: 1 };
    },
  } as unknown as SqlClient;
  return { client, statements };
}

describe('v2 edge catalog', () => {
  it('drops every removed v1 route family from the edge', () => {
    const removed = [
      ['POST', '/v1/universal-policy/evaluations'],
      ['POST', '/v1/admin/universal-policy/versions'],
      ['POST', '/v1/agent-settings'],
      ['POST', '/v1/agent-specializations/lookup'],
      ['POST', '/v1/governance/snapshots'],
      ['POST', '/v1/policy-versions'],
      ['POST', '/v1/policy-bindings'],
      ['GET', `/v1/worker/attempts/${ITEM}/governance-snapshot`],
      ['POST', `/v1/worker/executions/${ITEM}/governance/evaluations`],
      ['POST', `/v1/worker/executions/${ITEM}/governance/coverage`],
      ['POST', '/v1/modules/cogit.invoice/settings'],
      ['POST', `/v1/worker/attempts/${ITEM}/human-decisions`],
      ['POST', `/v1/human-decisions/${ITEM}/decide`],
      ['POST', '/v1/discovery-checkpoints'],
      ['POST', `/v1/case-intakes/${ITEM}/triage`],
      ['POST', `/v1/case-intakes/${ITEM}/resolution-candidates`],
      ['POST', `/v1/case-intakes/${ITEM}/resolve`],
      ['POST', `/v1/mailbox-sources/${ITEM}/scan-claims`],
      ['POST', '/v1/action-reviews/claims'],
      ['POST', '/v1/admin/recovery/unfreeze'],
      ['POST', `/v1/admin/tenants/${TENANT}/purge`],
      ['GET', `/v1/admin/tenants/${TENANT}/purge`],
      ['POST', `/v1/runs/${ITEM}/grants`],
      ['POST', `/v1/cases/${ITEM}/participants`],
      ['POST', '/v1/case-start-templates'],
      ['GET', '/v1/queue/items'],
      ['GET', '/v1/queue/dead-letter'],
      ['POST', '/v1/context-items'],
      ['GET', `/v1/provider-dispatches/${ITEM}`],
      ['POST', `/v1/worker/executions/${ITEM}/model-spend/reservations`],
      ['POST', `/v1/admin/installations/${ITEM}/retain`],
      ['POST', `/v1/admin/installations/${ITEM}/retire`],
    ] as const;
    for (const [method, path] of removed) {
      expect(resolveHttpAuthClass(method, path), `${method} ${path}`).toBeUndefined();
    }
  });

  it('keeps the kept v1 names and adds the v2 cleanup and coverage routes', () => {
    expect(resolveHttpAuthClass('POST', '/v1/processing-items/admit')).toBeDefined();
    expect(resolveHttpAuthClass('POST', '/v1/worker/claims')).toBeDefined();
    expect(resolveHttpAuthClass('POST', '/v1/governance/decisions')).toBeDefined();
    expect(resolveHttpAuthClass('POST', '/v1/governance/hooks/pre-tool')).toBeDefined();
    expect(resolveHttpAuthClass('GET', '/v1/governance/coverage')).toBe('client');
    expect(resolveHttpAuthClass('GET', '/v1/queue/dead')).toBe('client');
    expect(resolveHttpAuthClass('GET', '/v1/queue/stats')).toBe('client');
    expect(resolveHttpAuthClass('POST', `/v1/queue/dead/${ITEM}/redrive`)).toBe('client');
    expect(resolveHttpAuthClass('POST', `/v1/queue/dead/${ITEM}/discard`)).toBe('client');
    expect(resolveHttpAuthClass('GET', '/v1/outbox/dead')).toBe('client');
    expect(resolveHttpAuthClass('POST', `/v1/outbox/dead/${ITEM}/redrive`)).toBe('client');
    expect(resolveHttpAuthClass('POST', `/v1/outbox/dead/${ITEM}/discard`)).toBe('client');
    expect(resolveHttpAuthClass('POST', '/v1/queue/dead/not-a-uuid/redrive')).toBeUndefined();
  });

  it('lists each active operation once and none that is removed', () => {
    const keys = ACTIVE_HTTP_OPERATIONS.map((op) => `${op.method} ${op.path}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(ACTIVE_HTTP_OPERATIONS.some(isRemovedV1Operation)).toBe(false);
    for (const added of V2_HTTP_OPERATIONS) expect(isRemovedV1Operation(added)).toBe(false);
    expect(ACTIVE_HTTP_OPERATIONS.length).toBeLessThan(HTTP_OPERATIONS.length);
  });
});

describe('queue and outbox cleanup routes', () => {
  it('maps the dead-letter list, redrive, discard and stats onto their commands', async () => {
    const h = harness();
    await dispatchQueueCleanupHttp('GET', '/v1/queue/dead', undefined, tenant, h.command, h.query, {
      definition_id: DEFINITION,
      limit: '25',
    });
    await dispatchQueueCleanupHttp('GET', '/v1/queue/stats', undefined, tenant, h.command, h.query);
    await dispatchQueueCleanupHttp(
      'POST',
      `/v1/queue/dead/${ITEM}/redrive`,
      { reason: 'poison fixed' },
      tenant,
      h.command,
      h.query,
    );
    await dispatchQueueCleanupHttp(
      'POST',
      `/v1/queue/dead/${ITEM}/discard`,
      { reason: 'obsolete' },
      tenant,
      h.command,
      h.query,
    );
    await dispatchQueueCleanupHttp('GET', '/v1/outbox/dead', undefined, tenant, h.command, h.query);
    await dispatchQueueCleanupHttp(
      'POST',
      `/v1/outbox/dead/${ITEM}/redrive`,
      { reason: 'peer back' },
      tenant,
      h.command,
      h.query,
    );
    await dispatchQueueCleanupHttp(
      'POST',
      `/v1/outbox/dead/${ITEM}/discard`,
      { reason: 'peer gone' },
      tenant,
      h.command,
      h.query,
    );
    expect(h.calls).toEqual([
      { kind: 'query', name: 'queue.dead.list', input: { definitionId: DEFINITION, limit: 25 } },
      { kind: 'query', name: 'queue.stats', input: {} },
      {
        kind: 'command',
        name: 'queue.dead.redrive',
        input: { itemId: ITEM, reason: 'poison fixed' },
      },
      { kind: 'command', name: 'queue.dead.discard', input: { itemId: ITEM, reason: 'obsolete' } },
      { kind: 'query', name: 'outbox.dead.list', input: {} },
      {
        kind: 'command',
        name: 'outbox.dead.redrive',
        input: { deliveryId: ITEM, reason: 'peer back' },
      },
      {
        kind: 'command',
        name: 'outbox.dead.discard',
        input: { deliveryId: ITEM, reason: 'peer gone' },
      },
    ]);
  });

  it('requires a reason, a tenant scope and known query parameters', async () => {
    const h = harness();
    const post = (body: unknown, identity = tenant) =>
      dispatchQueueCleanupHttp(
        'POST',
        `/v1/queue/dead/${ITEM}/redrive`,
        body,
        identity,
        h.command,
        h.query,
      );
    await expect(post({})).rejects.toMatchObject({ code: 'validation_failed' });
    await expect(post({ reason: '   ' })).rejects.toMatchObject({ code: 'validation_failed' });
    await expect(post({ reason: 'x', attemptCount: 0 })).rejects.toMatchObject({
      code: 'validation_failed',
    });
    await expect(post({ reason: 'x' }, platform)).rejects.toMatchObject({
      code: 'permission_denied',
    });
    await expect(
      dispatchQueueCleanupHttp('GET', '/v1/queue/dead', undefined, tenant, h.command, h.query, {
        queue_name: 'agentdb.work',
      }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    await expect(
      dispatchQueueCleanupHttp('GET', '/v1/queue/dead', undefined, tenant, h.command, h.query, {
        limit: '0',
      }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    expect(h.calls).toEqual([]);
    await expect(
      dispatchQueueCleanupHttp('GET', '/v1/queue/items', undefined, tenant, h.command, h.query),
    ).resolves.toBeUndefined();
  });

  it('calls one kept SQL function per command with the idempotency key and hash', async () => {
    const { client, statements } = recordingClient();
    const hash = Buffer.from('ab', 'hex');
    await dispatchQueueCleanupCommand(
      client,
      'queue.dead.redrive',
      { itemId: ITEM, reason: 'r' },
      'k1',
      hash,
    );
    await dispatchQueueCleanupCommand(
      client,
      'queue.dead.discard',
      { itemId: ITEM, reason: 'r' },
      'k2',
      hash,
    );
    await dispatchQueueCleanupCommand(
      client,
      'outbox.dead.redrive',
      { deliveryId: ITEM, reason: 'r' },
      'k3',
      hash,
    );
    await dispatchQueueCleanupCommand(
      client,
      'outbox.dead.discard',
      { deliveryId: ITEM, reason: 'r' },
      'k4',
      hash,
    );
    await dispatchQueueCleanupQuery(client, 'queue.dead.list', { definitionId: DEFINITION });
    await dispatchQueueCleanupQuery(client, 'queue.stats', {});
    await dispatchQueueCleanupQuery(client, 'outbox.dead.list', { limit: 10 });
    await dispatchQueueCleanupQuery(client, 'governance.coverage', {
      enforcementPoint: 'action.mail.send',
    });
    expect(statements.map((s) => /core\.(?!current_tenant_id)([a-z_]+)/.exec(s.sql)?.[1])).toEqual([
      'cmd_redrive_queue_item',
      'cmd_discard_queue_item',
      'outbox_redrive',
      'outbox_discard',
      'cmd_list_dead_queue_items',
      'queue_stats',
      'outbox_list_dead',
      'get_governance_coverage',
    ]);
    expect(statements[0]!.params).toEqual([ITEM, 'r', 'k1', hash]);
    expect(statements[2]!.params).toEqual([ITEM, 'r']);
    expect(statements[2]!.sql).toContain('core.current_tenant_id()');
    expect(statements[4]!.params).toEqual([DEFINITION, null, null]);
    expect(statements[5]!.params).toEqual([null]);
    expect(statements[6]!.params).toEqual([10]);
    expect(statements[7]!.params).toEqual([
      JSON.stringify({ enforcementPoint: 'action.mail.send' }),
    ]);
    expect(statements.every((s) => !/queue_name|work_items|processing_items/.test(s.sql))).toBe(
      true,
    );
    await expect(
      dispatchQueueCleanupCommand(
        client,
        'queue.dead.redrive',
        { itemId: 'x', reason: 'r' },
        'k',
        hash,
      ),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    expect(dispatchQueueCleanupCommand(client, 'queue.redrive', {}, 'k', hash)).toBeUndefined();
  });
});

describe('GET /v1/governance/coverage', () => {
  it('maps enforcement_point and requires a tenant scope', async () => {
    const h = harness();
    await dispatchGovernanceCoverageHttp('GET', '/v1/governance/coverage', tenant, h.query, {
      enforcement_point: 'tool.shell',
    });
    await dispatchGovernanceCoverageHttp('GET', '/v1/governance/coverage', tenant, h.query);
    expect(h.calls).toEqual([
      { kind: 'query', name: 'governance.coverage', input: { enforcementPoint: 'tool.shell' } },
      { kind: 'query', name: 'governance.coverage', input: {} },
    ]);
    await expect(
      dispatchGovernanceCoverageHttp('GET', '/v1/governance/coverage', platform, h.query),
    ).rejects.toMatchObject({ code: 'permission_denied' });
    await expect(
      dispatchGovernanceCoverageHttp('GET', '/v1/governance/coverage', tenant, h.query, {
        enforcement_point: 'Bad Point',
      }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    await expect(
      dispatchGovernanceCoverageHttp('POST', '/v1/governance/coverage', tenant, h.query),
    ).resolves.toBeUndefined();
  });
});
