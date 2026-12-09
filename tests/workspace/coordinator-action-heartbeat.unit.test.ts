import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoordinatorActionClaim, CoordinatorActionQueuePort } from '@agentdb/application';
import {
  dispatchPendingActions,
  reconcilePendingActions,
} from '../../services/coordinator/src/actions.ts';
import { createProviderRegistry } from '../../services/coordinator/src/provider-registry.ts';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function fixture(kind: 'dispatch' | 'reconcile') {
  const claim: CoordinatorActionClaim = {
    tenantId: 'tenant',
    actionId: 'action',
    attemptId: 'attempt',
    generation: 1,
    queueName: `agentdb.action.${kind}`,
    jobId: 'job',
    deliveryGeneration: 0,
    provider: 'test',
    operation: 'succeed',
    credentialAccount: 'account',
    idempotencyKey: 'key',
    inputSha256: 'hash',
  };
  const provider = deferred<void>();
  const heartbeat = vi.fn(async () => undefined);
  const settle = vi.fn(async () => undefined);
  const releaseIfDead = vi.fn(async () => undefined);
  const queue: CoordinatorActionQueuePort = {
    capability: 'coordinator-action-queue',
    claim: vi.fn().mockResolvedValueOnce(claim).mockResolvedValue(undefined),
    heartbeat,
    settle,
    releaseIfDead,
  };
  const providers = createProviderRegistry({
    test: {
      dispatch: async () => {
        await provider.promise;
        return { status: 'succeeded' };
      },
      lookupStatus: async () => {
        await provider.promise;
        return 'applied';
      },
    },
  });
  const run = () =>
    kind === 'dispatch'
      ? dispatchPendingActions(queue, providers)
      : reconcilePendingActions(queue, providers);
  return { claim, provider, heartbeat, settle, releaseIfDead, run };
}

describe.each(['dispatch', 'reconcile'] as const)('action %s heartbeat', (kind) => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps renewing beyond the original 60-second lease and stops before settlement', async () => {
    const f = fixture(kind);
    const running = f.run();
    await vi.advanceTimersByTimeAsync(65_000);
    expect(f.heartbeat).toHaveBeenCalledTimes(3);
    expect(f.heartbeat).toHaveBeenLastCalledWith(f.claim);
    expect(f.settle).not.toHaveBeenCalled();
    f.provider.resolve();
    await expect(running).resolves.toBe(1);
    expect(f.settle).toHaveBeenCalledWith(
      f.claim,
      kind,
      kind === 'dispatch' ? 'succeeded' : 'applied',
    );
    expect(f.releaseIfDead).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.heartbeat).toHaveBeenCalledTimes(3);
  });

  it('surfaces heartbeat failure without abandoning provider work or settling', async () => {
    const f = fixture(kind);
    const failure = new Error('stale_attempt');
    f.heartbeat.mockRejectedValueOnce(failure);
    const running = f.run();
    const failed = expect(running).rejects.toBe(failure);
    await vi.advanceTimersByTimeAsync(65_000);
    expect(f.heartbeat).toHaveBeenCalledTimes(1);
    expect(f.settle).not.toHaveBeenCalled();
    f.provider.resolve();
    await failed;
    expect(f.settle).not.toHaveBeenCalled();
    // The lost delivery is handed back so a dead job's attempt and lock are closed.
    expect(f.releaseIfDead).toHaveBeenCalledExactlyOnceWith(f.claim);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('serializes renewals and awaits an in-flight heartbeat before settlement', async () => {
    const f = fixture(kind);
    const heartbeat = deferred<undefined>();
    f.heartbeat.mockImplementation(() => heartbeat.promise);
    const running = f.run();
    await vi.advanceTimersByTimeAsync(45_000);
    expect(f.heartbeat).toHaveBeenCalledTimes(1);
    f.provider.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.settle).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    heartbeat.resolve(undefined);
    await expect(running).resolves.toBe(1);
    expect(f.settle).toHaveBeenCalledTimes(1);
  });

  it('does not settle when the final in-flight heartbeat fails', async () => {
    const f = fixture(kind);
    const heartbeat = deferred<undefined>();
    f.heartbeat.mockImplementation(() => heartbeat.promise);
    const running = f.run();
    const failure = new Error('lease lost');
    const failed = expect(running).rejects.toBe(failure);
    await vi.advanceTimersByTimeAsync(25_000);
    f.provider.resolve();
    await vi.advanceTimersByTimeAsync(0);
    heartbeat.reject(failure);
    await failed;
    expect(f.settle).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cleans up when provider work fails and records the existing unknown outcome', async () => {
    const f = fixture(kind);
    const running = f.run();
    await vi.advanceTimersByTimeAsync(25_000);
    f.provider.reject(new Error('provider unavailable'));
    await expect(running).resolves.toBe(1);
    expect(f.settle).toHaveBeenCalledWith(f.claim, kind, 'unknown');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves no heartbeat running after settlement fails', async () => {
    const f = fixture(kind);
    const failure = new Error('settlement failed');
    f.settle.mockRejectedValueOnce(failure);
    const running = f.run();
    const failed = expect(running).rejects.toBe(failure);
    await vi.advanceTimersByTimeAsync(25_000);
    f.provider.resolve();
    await failed;
    expect(f.releaseIfDead).toHaveBeenCalledExactlyOnceWith(f.claim);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.heartbeat).toHaveBeenCalledTimes(1);
  });
});
