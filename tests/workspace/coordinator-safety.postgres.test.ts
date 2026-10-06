import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createProviderRegistry } from '../../services/coordinator/src/provider-registry.ts';
import { dispatchPendingActions } from '../../services/coordinator/src/actions.ts';
import {
  sha256Hex,
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';

describe('external actions and coordinator safety', () => {
  let stack: ActionArtifactStack;

  beforeAll(async () => {
    stack = await startActionArtifactStack({
      project: 'agentdb-gate-f',
      port: 55492,
      adminPort: 18222,
    });
  }, 240_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('committed intent exists before provider dispatch', async () => {
    const before = stack.provider.calls.length;
    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'succeed',
        idempotencyKey: 'gate-f-intent',
        inputSha256: sha256Hex('gate-f-intent'),
      },
      stack.ada('gate-f-intent'),
    );
    expect(prepared.status).toBe(201);
    expect(stack.provider.calls.length).toBe(before);
    await stack.dispatchPending();
    expect(stack.provider.calls.length).toBe(before + 1);
  }, 120_000);

  it('unregistered provider fails closed without external effect', async () => {
    const before = stack.provider.calls.length;
    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'succeed',
        idempotencyKey: 'gate-f-missing',
        inputSha256: sha256Hex('gate-f-missing'),
      },
      stack.ada('gate-f-missing'),
    );
    expect(prepared.status).toBe(201);
    await dispatchPendingActions(stack.actionQueue, createProviderRegistry());
    expect(stack.provider.calls.length).toBe(before);
    const got = await stack.get(
      `/v1/actions/${String(prepared.body['actionId'])}`,
      stack.ada('gate-f-missing-g'),
    );
    expect(got.body['lifecycle']).toBe('failed');
  }, 120_000);

  it('recovery freeze prevents coordinator dispatch', async () => {
    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'succeed',
        idempotencyKey: 'gate-f-freeze',
        inputSha256: sha256Hex('gate-f-freeze'),
      },
      stack.ada('gate-f-freeze'),
    );
    expect(prepared.status).toBe(201);
    await stack.ownerQuery(`SELECT core.enter_recovery_freeze()`);
    try {
      const frozenAdmission = await stack.post(
        '/v1/actions',
        {
          provider: 'test',
          credentialAccount: 'acct-1',
          operation: 'succeed',
          idempotencyKey: 'gate-f-freeze-new',
          inputSha256: sha256Hex('gate-f-freeze-new'),
        },
        stack.ada('gate-f-freeze-new'),
      );
      expect(frozenAdmission.status).toBe(503);
      const before = stack.provider.calls.length;
      await expect(stack.dispatchPending()).rejects.toThrow();
      expect(stack.provider.calls.length).toBe(before);
      const frozenRead = await stack.get(
        `/v1/actions/${String(prepared.body['actionId'])}`,
        stack.ada('gate-f-freeze-g'),
      );
      expect(frozenRead.status, JSON.stringify(frozenRead.body)).toBe(200);
      expect(frozenRead.body['lifecycle']).toBe('prepared');
    } finally {
      await stack.ownerQuery(
        `UPDATE core.recovery_state SET mode = 'active', updated_at = core.now() WHERE state_key = 'singleton'`,
      );
    }
    await stack.dispatchPending();
  }, 120_000);

  it('two coordinator dispatches converge without duplicate provider effects', async () => {
    const body = {
      provider: 'test',
      credentialAccount: 'acct-1',
      operation: 'succeed',
      idempotencyKey: 'gate-f-dedupe',
      inputSha256: sha256Hex('gate-f-dedupe'),
    };
    const prepared = await stack.post('/v1/actions', body, stack.ada('gate-f-dedupe'));
    await stack.dispatchPending();
    await stack.dispatchPending();
    const callsForAction = stack.provider.calls.filter(
      (call) => call.idempotencyKey === 'gate-f-dedupe',
    );
    expect(callsForAction.length).toBeLessThanOrEqual(1);
    expect(
      (
        await stack.get(
          `/v1/actions/${String(prepared.body['actionId'])}`,
          stack.ada('gate-f-dedupe-g'),
        )
      ).body['lifecycle'],
    ).toBe('succeeded');
  }, 120_000);
});
