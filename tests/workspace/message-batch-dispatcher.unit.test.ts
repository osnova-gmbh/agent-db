import { describe, expect, it } from 'vitest';
import {
  startBatchedMessageDeliveryHost,
  type BatchedDeliveryBackend,
  type BatchedDeliveryLimits,
} from '../../services/coordinator/src/message-delivery-host.ts';
import { parseBatchingSettings } from '../../services/agentdb/src/message-batching.ts';
import type { RequestIdentity } from '../../packages/contracts/src/index.ts';

type Claim = { recipientId: string; id: number; caller: string };
type Attempt = { claim: Claim };

const identity = (principal: string): RequestIdentity => ({
  scope: 'tenant',
  tenantId: '00000000-0000-4000-8000-000000000001',
  principalId: principal,
  requestId: '00000000-0000-4000-8000-000000000002',
  correlationId: '00000000-0000-4000-8000-000000000003',
});
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

/** A fake backend: per-caller job queues, gated adapter calls and recorded transactions. */
function fakeBackend(jobs: Record<string, string[]>) {
  let next = 0;
  const claims: { caller: string; limit: number; got: number }[] = [];
  const settles: { caller: string; ids: number[] }[] = [];
  const active = new Map<string, number>();
  let maxActivePerRecipient = 0;
  let inflight = 0;
  let maxInflight = 0;
  const gates: (() => void)[] = [];
  let gated = true;
  const backend: BatchedDeliveryBackend<Claim, Attempt> & { reconciled: number } = {
    reconciled: 0,
    async reconcile() {
      this.reconciled++;
      return 0;
    },
    async claimBatch(who, limit) {
      await tick(1);
      const queue = jobs[who.principalId] ?? [];
      const taken = queue.splice(0, limit).map((recipientId) => ({
        recipientId,
        id: next++,
        caller: who.principalId,
      }));
      claims.push({ caller: who.principalId, limit, got: taken.length });
      inflight += taken.length;
      maxInflight = Math.max(maxInflight, inflight);
      return taken;
    },
    async attempt(_who, claim) {
      const n = (active.get(claim.recipientId) ?? 0) + 1;
      active.set(claim.recipientId, n);
      maxActivePerRecipient = Math.max(maxActivePerRecipient, n);
      if (gated) await new Promise<void>((resolve) => gates.push(resolve));
      active.set(claim.recipientId, active.get(claim.recipientId)! - 1);
      return { claim };
    },
    async settleBatch(who, attempts) {
      await tick(1);
      settles.push({ caller: who.principalId, ids: attempts.map((a) => a.claim.id) });
      inflight -= attempts.length;
      return 0;
    },
  };
  return {
    backend,
    claims,
    settles,
    get maxActivePerRecipient() {
      return maxActivePerRecipient;
    },
    get maxInflight() {
      return maxInflight;
    },
    open() {
      gated = false;
      for (const gate of gates.splice(0)) gate();
    },
    pending: () => gates.length,
  };
}
const limits = (overrides: Partial<BatchedDeliveryLimits> = {}): BatchedDeliveryLimits => ({
  claimBatch: 4,
  inflightPerCaller: 8,
  inflightTotal: 12,
  inflightPerRecipient: 3,
  ...overrides,
});

describe('batched message delivery dispatcher', () => {
  it('claims round-robin within per-caller, total and per-recipient quotas', async () => {
    const fake = fakeBackend({
      a: Array.from({ length: 20 }, () => 'r1'),
      b: Array.from({ length: 20 }, (_, i) => (i % 2 ? 'r2' : 'r3')),
    });
    const errors: unknown[] = [];
    const host = startBatchedMessageDeliveryHost({
      registrations: ['a', 'b'].map((p) => ({ identity: identity(p), backend: fake.backend })),
      limits: limits(),
      pollIntervalMs: 20,
      onError: (error) => errors.push(error),
    });
    await tick(50);
    // Both callers were claimed, each up to its quota, and no more than the total.
    const claimed = (caller: string) =>
      fake.claims.filter((c) => c.caller === caller).reduce((n, c) => n + c.got, 0);
    expect(claimed('a') + claimed('b')).toBe(12);
    for (const caller of ['a', 'b']) {
      expect(claimed(caller)).toBeGreaterThanOrEqual(4);
      expect(claimed(caller)).toBeLessThanOrEqual(8);
    }
    expect(fake.maxInflight).toBe(12);
    expect(fake.claims.every((c) => c.limit <= 4)).toBe(true);
    // Recipient r1 has 8 claimed attempts but only 3 adapter calls at a time.
    expect(fake.maxActivePerRecipient).toBe(3);
    fake.open();
    await tick(150);
    expect(fake.claims.reduce((n, c) => n + c.got, 0)).toBe(40);
    const settled = fake.settles.flatMap((s) => s.ids);
    expect(new Set(settled).size).toBe(40);
    // Settlements were coalesced per caller.
    expect(fake.settles.length).toBeLessThan(40);
    expect(fake.settles.every((s) => s.ids.length >= 1)).toBe(true);
    await host.stop();
    expect(errors).toEqual([]);
    expect(fake.backend.reconciled).toBeGreaterThanOrEqual(2);
  });

  it('runs more than one claim of a caller at once', async () => {
    let concurrent = 0;
    let most = 0;
    const backend: BatchedDeliveryBackend<Claim, Attempt> = {
      reconcile: async () => 0,
      async claimBatch(_who, limit) {
        concurrent++;
        most = Math.max(most, concurrent);
        await tick(10);
        concurrent--;
        return Array.from({ length: limit }, (_, id) => ({ recipientId: 'r', id, caller: 'a' }));
      },
      attempt: async (_who, claim) => ({ claim }),
      settleBatch: async () => 0,
    };
    const host = startBatchedMessageDeliveryHost({
      registrations: [{ identity: identity('a'), backend }],
      limits: limits({ claimBatch: 2, inflightPerCaller: 100, inflightTotal: 100 }),
      pollIntervalMs: 20,
      onError: () => undefined,
    });
    await tick(40);
    await host.stop();
    expect(most).toBe(2);
  });

  it('polls an idle caller after the interval and at once when woken', async () => {
    const jobs: Record<string, string[]> = { a: [] };
    const fake = fakeBackend(jobs);
    fake.open();
    const host = startBatchedMessageDeliveryHost({
      registrations: [{ identity: identity('a'), backend: fake.backend }],
      limits: limits(),
      pollIntervalMs: 10_000,
      onError: () => undefined,
    });
    await tick(30);
    const idle = fake.claims.length;
    expect(idle).toBe(1);
    jobs['a']!.push('r1', 'r1');
    await tick(30);
    expect(fake.claims.length).toBe(idle);
    host.wake(identity('a'));
    await tick(30);
    // Keep the wake deadline, then drain both asynchronous settlements before counting.
    const claimedOnWake = fake.claims.at(-1)?.got;
    await host.stop();
    expect(claimedOnWake).toBe(2);
    expect(fake.settles.flatMap((s) => s.ids)).toHaveLength(2);
  });

  it('rests a caller after a claim that found fewer jobs than its room', async () => {
    const jobs: Record<string, string[]> = { a: ['r1', 'r1'] };
    const fake = fakeBackend(jobs);
    fake.open();
    const host = startBatchedMessageDeliveryHost({
      registrations: [{ identity: identity('a'), backend: fake.backend }],
      limits: limits(),
      pollIntervalMs: 10_000,
      onError: () => undefined,
    });
    await tick(60);
    // One claim emptied the queue; no claim transaction followed only to find nothing.
    expect(fake.claims).toEqual([{ caller: 'a', limit: 4, got: 2 }]);
    expect(fake.settles.flatMap((s) => s.ids)).toHaveLength(2);
    await host.stop();
  });

  it('claims again at once when woken during a claim that came back short', async () => {
    const queue: number[] = [];
    let next = 0;
    const calls: number[] = [];
    let release: (() => void) | undefined;
    const backend: BatchedDeliveryBackend<Claim, Attempt> = {
      reconcile: async () => 0,
      async claimBatch(_who, limit) {
        const seen = queue.splice(0, limit);
        calls.push(seen.length);
        // The first claim takes its snapshot, then waits while a message is admitted.
        if (calls.length === 1) await new Promise<void>((resolve) => (release = resolve));
        return seen.map((id) => ({ recipientId: 'r', id, caller: 'a' }));
      },
      attempt: async (_who, claim) => ({ claim }),
      settleBatch: async () => 0,
    };
    const host = startBatchedMessageDeliveryHost({
      registrations: [{ identity: identity('a'), backend }],
      limits: limits(),
      pollIntervalMs: 10_000,
      onError: () => undefined,
    });
    await tick(10);
    expect(calls).toEqual([0]);
    queue.push(next++);
    host.wake(identity('a'));
    release!();
    await tick(30);
    // The admitted message was claimed at once, not after the poll interval.
    expect(calls).toEqual([0, 1]);
    await host.stop();
  });

  it('reports a stale settlement with its own error class', async () => {
    const errors: unknown[] = [];
    let calls = 0;
    const backend: BatchedDeliveryBackend<Claim, Attempt> = {
      reconcile: async () => 0,
      claimBatch: async () => (calls++ === 0 ? [{ recipientId: 'r', id: 0, caller: 'a' }] : []),
      attempt: async (_who, claim) => ({ claim }),
      settleBatch: async () => 1,
    };
    const host = startBatchedMessageDeliveryHost({
      registrations: [{ identity: identity('a'), backend }],
      limits: limits(),
      pollIntervalMs: 10_000,
      onError: (error) => errors.push(error),
    });
    await tick(30);
    await host.stop();
    expect(errors).toHaveLength(1);
    expect((errors[0] as { code?: string }).code).toBe('stale_attempt');
  });

  it('retries a failed settlement per attempt and stops after in-flight work', async () => {
    const errors: unknown[] = [];
    let calls = 0;
    const settled: number[][] = [];
    const backend: BatchedDeliveryBackend<Claim, Attempt> = {
      reconcile: async () => 0,
      claimBatch: async (_who, limit) =>
        calls++ === 0
          ? Array.from({ length: Math.min(limit, 3) }, (_, id) => ({
              recipientId: 'r',
              id,
              caller: 'a',
            }))
          : [],
      attempt: async (_who, claim) => {
        await tick(20);
        return { claim };
      },
      async settleBatch(_who, attempts) {
        await tick(10);
        if (attempts.length > 1) throw new Error('database unavailable');
        settled.push(attempts.map((a) => a.claim.id));
        return 0;
      },
    };
    const host = startBatchedMessageDeliveryHost({
      registrations: [{ identity: identity('a'), backend }],
      limits: limits(),
      pollIntervalMs: 50,
      onError: (error) => errors.push(error),
    });
    await tick(5);
    await host.stop();
    // stop() waited for the running attempts and their settlement.
    expect(settled.flat().sort()).toEqual([0, 1, 2]);
    expect(errors.length).toBeGreaterThanOrEqual(1);
  });

  it('refuses unbounded limits', () => {
    const backend = fakeBackend({}).backend;
    for (const bad of [
      { claimBatch: 0 },
      { claimBatch: 257 },
      { inflightPerCaller: 0 },
      { inflightTotal: 20000 },
      { inflightPerRecipient: 1.5 },
    ])
      expect(() =>
        startBatchedMessageDeliveryHost({
          registrations: [{ identity: identity('a'), backend }],
          limits: limits(bad),
          pollIntervalMs: 20,
          onError: () => undefined,
        }),
      ).toThrow(/bounded/);
  });
});

describe('message host batching settings', () => {
  const complete = {
    enabled: true,
    admitWindowMs: 5,
    admitBatch: 256,
    claimBatch: 64,
    inflightPerCaller: 256,
    inflightTotal: 1024,
    inflightPerRecipient: 128,
  };
  it('is off by default and when disabled', () => {
    expect(parseBatchingSettings(undefined)).toBeUndefined();
    expect(parseBatchingSettings({ enabled: false })).toBeUndefined();
  });
  it('accepts a complete bounded block', () => {
    expect(parseBatchingSettings(complete)).toEqual(complete);
  });
  it('refuses a missing, unknown or out-of-range setting', () => {
    for (const bad of [
      null,
      [],
      { enabled: 'yes' },
      { ...complete, admitWindowMs: 6 },
      { ...complete, admitBatch: 257 },
      { ...complete, claimBatch: 0 },
      { ...complete, inflightTotal: 16385 },
      { ...complete, inflightPerCaller: 2048, inflightTotal: 1024 },
      { ...complete, inflightPerRecipient: undefined },
      { ...complete, extra: 1 },
    ])
      expect(() => parseBatchingSettings(bad)).toThrow(/batching/);
  });
});
