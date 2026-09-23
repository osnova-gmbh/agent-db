import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { providerCallbackHeaders } from './publication-stack.helpers.ts';
import {
  SENTINELS,
  sha256Hex,
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';

describe('safe external actions', () => {
  let stack: ActionArtifactStack;

  beforeAll(async () => {
    stack = await startActionArtifactStack({
      project: 'agentdb-external-actions',
      port: 55466,
      adminPort: 18103,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  async function openCase(title: string, key: string) {
    const created = await stack.post('/v1/cases', { title }, stack.ada(key));
    expect(created.status).toBe(201);
    return String(created.body['caseId']);
  }

  it('does not call a provider before committing action intent', async () => {
    const before = stack.provider.calls.length;
    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'succeed',
        idempotencyKey: 'op-27',
        inputSha256: sha256Hex('intent-27'),
      },
      stack.ada('m4-27'),
    );
    expect(prepared.status).toBe(201);
    expect(prepared.body['lifecycle']).toBe('prepared');
    expect(stack.provider.calls.length).toBe(before);
    await stack.dispatchPending();
    expect(stack.provider.calls.length).toBe(before + 1);
    const got = await stack.get(
      `/v1/actions/${String(prepared.body['actionId'])}`,
      stack.ada('m4-27-g'),
    );
    expect(got.body['lifecycle']).toBe('succeeded');
  }, 120_000);

  it('requires reconciliation for a timed-out possibly dispatched action', async () => {
    stack.provider.nextDispatch.set('timeout:op-28', 'timeout');
    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'timeout',
        idempotencyKey: 'op-28',
        inputSha256: sha256Hex('intent-28'),
      },
      stack.ada('m4-28'),
    );
    await stack.dispatchPending();
    const got = await stack.get(
      `/v1/actions/${String(prepared.body['actionId'])}`,
      stack.ada('m4-28-g'),
    );
    expect(got.body['lifecycle']).toBe('reconciliation_required');
  }, 120_000);

  it('blocks non-idempotent retry until reconciliation proves not_applied', async () => {
    stack.provider.nextDispatch.set('charge:op-29', 'timeout');
    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'charge',
        idempotencyKey: 'op-29',
        inputSha256: sha256Hex('intent-29'),
      },
      stack.ada('m4-29'),
    );
    await stack.dispatchPending();
    const unknown = await stack.get(
      `/v1/actions/${String(prepared.body['actionId'])}`,
      stack.ada('m4-29-g'),
    );
    expect(unknown.body['lifecycle']).toBe('reconciliation_required');
    const replay = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'charge',
        idempotencyKey: 'op-29',
        inputSha256: sha256Hex('intent-29'),
      },
      stack.ada('m4-29-retry'),
    );
    expect(replay.body['lifecycle']).toBe('reconciliation_required');
    expect(replay.body['actionId']).toBe(prepared.body['actionId']);
    await stack.dispatchPending();
    expect(
      (await stack.get(`/v1/actions/${String(prepared.body['actionId'])}`, stack.ada('m4-29-g2')))
        .body['lifecycle'],
    ).toBe('reconciliation_required');
    // Fetched dispatch marks uncertainty for reconciliation immediately.
    // The legacy explicit transition applied only to the old unknown state.
    stack.provider.nextStatus.set('charge:op-29', 'not_applied');
    await stack.reconcilePending();
    const ready = await stack.get(
      `/v1/actions/${String(prepared.body['actionId'])}`,
      stack.ada('m4-29-g3'),
    );
    expect(ready.body['lifecycle']).toBe('retry_authorized');
    stack.provider.nextDispatch.set('charge:op-29', 'succeeded');
    await stack.dispatchPending();
    expect(
      (await stack.get(`/v1/actions/${String(prepared.body['actionId'])}`, stack.ada('m4-29-g4')))
        .body['lifecycle'],
    ).toBe('succeeded');
  }, 120_000);

  it('rejects replayed callbacks without changing the provider operation outcome', async () => {
    const body = {
      provider: 'test',
      credentialAccount: 'acct-shared',
      operation: 'succeed',
      idempotencyKey: 'op-30',
      inputSha256: sha256Hex('intent-30'),
    };
    const first = await stack.post('/v1/actions', body, stack.ada('m4-30-a'));
    const second = await stack.post('/v1/actions', body, stack.cam('m4-30-c'));
    expect(first.status).toBe(201);
    expect(second.body['actionId']).toBe(first.body['actionId']);
    await stack.dispatchPending();
    const firstCallback = {
      credentialAccount: 'acct-shared',
      operation: 'succeed',
      idempotencyKey: 'op-30',
      deliveryId: 'del-30',
      result: 'succeeded',
    };
    const secondCallback = { ...firstCallback, result: 'failed' };
    const cb1 = await stack.post(
      '/v1/provider-callbacks/test',
      firstCallback,
      providerCallbackHeaders(firstCallback, 'm4-30-cb1'),
    );
    const cb2 = await stack.post(
      '/v1/provider-callbacks/test',
      secondCallback,
      providerCallbackHeaders(secondCallback, 'm4-30-cb2'),
    );
    expect(cb1.status).toBe(200);
    expect(cb2.status).toBe(401);
    const rows = await stack.ownerQuery(
      `SELECT lifecycle FROM core.actions WHERE action_id = $1::uuid`,
      [first.body['actionId']],
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]?.['lifecycle']).toBe('succeeded');
  }, 120_000);

  it('creates compensation as a new authorized action', async () => {
    const original = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'succeed',
        idempotencyKey: 'op-31',
        inputSha256: sha256Hex('intent-31'),
      },
      stack.ada('m4-31'),
    );
    await stack.dispatchPending();
    const current = await stack.get(
      `/v1/actions/${String(original.body['actionId'])}`,
      stack.ada('m4-31-g'),
    );
    const compensation = await stack.post(
      `/v1/actions/${String(original.body['actionId'])}/compensate`,
      { expectedVersion: current.body['version'], inputSha256: sha256Hex('compensate-31') },
      stack.ada('m4-31-comp'),
    );
    expect(compensation.status).toBe(201);
    expect(compensation.body['actionId']).not.toBe(original.body['actionId']);
    expect(compensation.body['operation']).toBe('compensate');
    expect(compensation.body['compensatesActionId']).toBe(original.body['actionId']);
  }, 120_000);

  it('keeps seeded sentinels out of logs, errors, traces, and ordinary events', async () => {
    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-secret',
        operation: 'succeed',
        idempotencyKey: 'op-32',
        inputSha256: sha256Hex(SENTINELS.credential),
      },
      stack.ada('m4-32'),
    );
    expect(prepared.status).toBe(201);
    const item = await stack.post(
      '/v1/context-items',
      {
        authorityClass: 'summaries',
        provenance: 'thought',
        classification: 'restricted',
        content: SENTINELS.thought,
      },
      stack.ada('m4-32-cot'),
    );
    expect(item.status).toBe(201);
    const denied = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: SENTINELS.token,
        operation: 'missing',
        idempotencyKey: 'op-32-miss',
        inputSha256: sha256Hex(SENTINELS.personal),
      },
      stack.ada('m4-32-err'),
    );
    expect(JSON.stringify(denied.body)).not.toMatch(/SEN-/);
    const events = await stack.ownerQuery(
      `SELECT payload::text AS payload FROM core.events
        WHERE type_key LIKE 'action.%' OR type_key LIKE 'context.%' OR type_key LIKE 'artifact.%'`,
    );
    for (const row of events.rows) {
      expect(String(row['payload'])).not.toContain(SENTINELS.credential);
      expect(String(row['payload'])).not.toContain(SENTINELS.token);
      expect(String(row['payload'])).not.toContain(SENTINELS.personal);
      expect(String(row['payload'])).not.toContain(SENTINELS.thought);
      expect(String(row['payload'])).not.toContain(SENTINELS.artifactBody);
    }
    expect(JSON.stringify(stack.telemetry)).not.toMatch(/SEN-/);
  }, 120_000);

  it('blocks case completion while a linked action requires reconciliation', async () => {
    const caseId = await openCase('Uncertain', 'm4-case');
    stack.provider.nextDispatch.set('timeout:op-case', 'timeout');
    const action = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'timeout',
        idempotencyKey: 'op-case',
        inputSha256: sha256Hex('case-action'),
        caseId,
      },
      stack.ada('m4-case-a'),
    );
    await stack.dispatchPending();
    expect(
      (await stack.get(`/v1/actions/${String(action.body['actionId'])}`, stack.ada('m4-case-g')))
        .body['lifecycle'],
    ).toBe('reconciliation_required');
    const complete = await stack.post(
      `/v1/cases/${caseId}/complete`,
      { expectedVersion: 1 },
      stack.ada('m4-case-c'),
    );
    expect(complete.status).toBe(409);
    expect(complete.body['code']).toBe('completion_requirements_unmet');
  }, 120_000);

  it('hides actions from another tenant', async () => {
    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'succeed',
        idempotencyKey: 'op-iso',
        inputSha256: sha256Hex('hidden'),
      },
      stack.ada('m4-act-iso'),
    );
    expect(
      (
        await stack.get(
          `/v1/actions/${String(prepared.body['actionId'])}`,
          stack.bev('m4-act-iso-g'),
        )
      ).status,
    ).toBe(404);
  }, 120_000);
});
