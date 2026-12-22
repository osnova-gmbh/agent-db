import { describe, expect, it, vi } from 'vitest';
import {
  createCoordinator,
  createMaintenanceSweep,
  createProviderRegistry,
  MAINTENANCE_SWEEP_STEPS,
  mapRecoverability,
  RECOVERABILITY_CONTROLLER_VERSION,
  type MaintenanceSweepBackend,
  type MaintenanceSweepStep,
} from '../../services/coordinator/src/main.ts';

const telemetry = { capability: 'redacted-telemetry' as const, record: () => undefined };
const artifacts = {
  capability: 'coordinator-artifact-retention' as const,
  deleteClaimed: async () => undefined,
  reconcile: async () => undefined,
  deleteTenantPrefix: async () => ({ deleted: 0 }),
};

function commandStub(
  handler: (command: { name: string; input: Record<string, unknown> }) => unknown = (command) => {
    if (command.name === 'coordinator.artifacts.claim_orphans') return [];
    throw new Error(`unexpected ${command.name}`);
  },
) {
  return {
    capability: 'coordinator-command' as const,
    execute: vi.fn(async (command: { name: string; input: Record<string, unknown> }) =>
      handler(command),
    ),
  };
}

/**
 * One shared database for several coordinators. `sweep_due_timer_waits` behaves like the SQL
 * step: rows are locked with SKIP LOCKED for the length of a transaction (an await), a locked
 * row is invisible to a concurrent sweep, and a settled wait creates exactly one continuation.
 */
function sharedTimerDatabase(timers: Array<{ waitId: string; dueAt: number }>, now: () => number) {
  const settled = new Set<string>();
  const locked = new Set<string>();
  const continuations: Array<{ waitId: string; generation: number; by: string }> = [];
  const calls: Array<{ by: string; step: MaintenanceSweepStep; batchSize: number }> = [];
  function backend(by: string): MaintenanceSweepBackend {
    return {
      async runStep(step, batchSize) {
        calls.push({ by, step, batchSize });
        if (step !== 'sweep_due_timer_waits') return 0;
        const batch = timers
          .filter((t) => t.dueAt <= now() && !settled.has(t.waitId) && !locked.has(t.waitId))
          .slice(0, batchSize);
        for (const t of batch) locked.add(t.waitId);
        // Yield inside the transaction so the other coordinator's sweep runs concurrently.
        await new Promise((resolve) => setImmediate(resolve));
        for (const t of batch) {
          settled.add(t.waitId);
          continuations.push({ waitId: t.waitId, generation: 2, by });
          locked.delete(t.waitId);
        }
        return batch.length;
      },
    };
  }
  return { backend, continuations, calls };
}

describe('coordinator maintenance sweep', () => {
  it('maps every recoverability class through policy v1', () => {
    expect(RECOVERABILITY_CONTROLLER_VERSION).toBe(1);
    expect(mapRecoverability('automatic_retry')).toBe('retry');
    expect(mapRecoverability('agent_replan')).toBe('replan');
    expect(mapRecoverability('requires_user_input')).toBe('wait_for_input');
    expect(mapRecoverability('requires_operator')).toBe('request_attention');
    expect(mapRecoverability('nonrecoverable')).toBe('fail');
  });

  it('fails closed for an unknown recoverability policy version', () => {
    expect(() => mapRecoverability('automatic_retry', 2)).toThrow(
      'unsupported_recoverability_controller_version',
    );
  });

  it('runs the four SQL sweep steps in order with the configured batch size', async () => {
    const seen: Array<[MaintenanceSweepStep, number]> = [];
    const sweep = createMaintenanceSweep({
      backend: {
        runStep: async (step, batchSize) => {
          seen.push([step, batchSize]);
          return step === 'sweep_queue_retention' ? 3 : 0;
        },
      },
      batchSize: 25,
    });
    const result = await sweep.sweepOnce();
    expect(MAINTENANCE_SWEEP_STEPS).toEqual([
      'sweep_due_timer_waits',
      'sweep_expired_leases',
      'sweep_queue_retention',
      'sweep_outbox_retention',
    ]);
    expect(seen).toEqual(MAINTENANCE_SWEEP_STEPS.map((step) => [step, 25]));
    expect(result).toMatchObject({ sweep_queue_retention: 3, sweep_due_timer_waits: 0 });
  });

  it('keeps sweeping the other steps when one step fails', async () => {
    const errors: string[] = [];
    const sealOnce = vi.fn(async () => []);
    const sweep = createMaintenanceSweep({
      backend: {
        runStep: async (step) => {
          if (step === 'sweep_expired_leases') throw new Error('lease sweep failed');
          return 1;
        },
      },
      merkleSealer: { sealOnce },
      onError: (step) => void errors.push(step),
    });
    const result = await sweep.sweepOnce();
    expect(errors).toEqual(['sweep_expired_leases']);
    expect(result.sweep_outbox_retention).toBe(1);
    expect(sealOnce).toHaveBeenCalledOnce();
    expect(sweep.stats().errors).toBe(1);
  });

  it('rejects an invalid interval, batch size or step count', async () => {
    const backend = { runStep: async () => 0 };
    expect(() => createMaintenanceSweep({ backend, intervalMs: 5 })).toThrow('intervalMs');
    expect(() => createMaintenanceSweep({ backend, batchSize: 0 })).toThrow('batchSize');
    const errors: unknown[] = [];
    const sweep = createMaintenanceSweep({
      backend: { runStep: async () => -1 },
      onError: (_step, error) => void errors.push(error),
    });
    await sweep.sweepOnce();
    expect(errors).toHaveLength(4);
  });

  it('fires a due timer exactly once with two coordinators sweeping side by side', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      const start = Date.now();
      const db = sharedTimerDatabase(
        [
          { waitId: 'due', dueAt: start - 1 },
          { waitId: 'later', dueAt: start + 60_000 },
        ],
        () => Date.now(),
      );
      const coordinators = ['a', 'b'].map((name) =>
        createCoordinator({
          commands: commandStub(),
          sweep: db.backend(name),
          sweepIntervalMs: 1000,
          sweepBatchSize: 10,
          artifacts,
          telemetry,
          instanceId: name,
        }),
      );
      await Promise.all(coordinators.map((c) => c.start()));
      expect(coordinators.every((c) => c.running)).toBe(true);
      // Five ticks of both loops; every tick of each coordinator ran the timer step.
      for (let tick = 0; tick < 5; tick++) {
        await vi.advanceTimersByTimeAsync(1000);
        await new Promise((resolve) => setImmediate(resolve));
      }
      await Promise.all(coordinators.map((c) => c.stop()));
      const timerCalls = db.calls.filter((call) => call.step === 'sweep_due_timer_waits');
      expect(new Set(timerCalls.map((call) => call.by))).toEqual(new Set(['a', 'b']));
      expect(timerCalls.every((call) => call.batchSize === 10)).toBe(true);
      expect(db.continuations.map((c) => c.waitId)).toEqual(['due']);
      // Racing one more pass on both coordinators at once creates nothing new.
      await Promise.all(coordinators.map((c) => c.sweepOnce()));
      expect(db.continuations).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never runs two passes of one coordinator at once', async () => {
    let active = 0;
    let maxActive = 0;
    const sweep = createMaintenanceSweep({
      backend: {
        runStep: async () => {
          active++;
          maxActive = Math.max(maxActive, active);
          await new Promise((resolve) => setImmediate(resolve));
          active--;
          return 0;
        },
      },
    });
    const [first, second] = [sweep.sweepOnce(), sweep.sweepOnce()];
    expect(first).toBe(second);
    await first;
    expect(maxActive).toBe(1);
    expect(sweep.stats().passes).toBe(1);
  });

  it('starts without any pg-boss queue and stops the sweep loop', async () => {
    const runStep = vi.fn(async () => 0);
    const coordinator = createCoordinator({
      commands: commandStub(),
      sweep: { runStep },
      artifacts,
      telemetry,
    });
    await coordinator.start();
    expect(coordinator.running).toBe(true);
    await coordinator.stop();
    expect(coordinator.running).toBe(false);
  });

  it('cleans up orphaned artifacts in each sweep pass', async () => {
    const deleted = vi.fn(async () => undefined);
    const commands = commandStub((command) => {
      if (command.name === 'coordinator.artifacts.claim_orphans') {
        return [{ handle: 'orphan-1', retentionClaimId: 'claim-1', auditId: 'audit-1' }];
      }
      throw new Error(`unexpected ${command.name}`);
    });
    const coordinator = createCoordinator({
      commands,
      sweep: { runStep: async () => 0 },
      artifacts: { ...artifacts, deleteClaimed: deleted },
      telemetry,
    });
    const result = await coordinator.sweepOnce();
    expect(result.orphanArtifacts).toBe(1);
    expect(deleted).toHaveBeenCalledWith({
      handle: 'orphan-1',
      retentionClaimId: 'claim-1',
      auditId: 'audit-1',
    });
    expect(commands.execute).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'coordinator.artifacts.claim_orphans' }),
    );
  });

  it('fails closed for unregistered providers during dispatch', async () => {
    const recorded: unknown[] = [];
    const claim = {
      tenantId: 'tenant-1',
      actionId: 'a1',
      attemptId: 't1',
      generation: 1,
      queueName: 'agentdb.action.dispatch',
      jobId: 'job-1',
      deliveryGeneration: 0,
      provider: 'missing',
      operation: 'op',
      credentialAccount: 'acct',
      idempotencyKey: 'key',
      inputSha256: 'abc',
    };
    let fetched = false;
    const coordinator = createCoordinator({
      commands: commandStub(),
      sweep: { runStep: async () => 0 },
      actionQueue: {
        capability: 'coordinator-action-queue',
        heartbeat: async () => undefined,
        claim: async () => {
          if (fetched) return undefined;
          fetched = true;
          return claim;
        },
        settle: async (row, _kind, lifecycle) => {
          recorded.push({ ...row, lifecycle });
        },
        releaseIfDead: async () => undefined,
      },
      providers: createProviderRegistry(),
      artifacts,
      telemetry,
    });
    await coordinator.dispatchPending();
    expect(recorded).toEqual([expect.objectContaining({ actionId: 'a1', lifecycle: 'failed' })]);
  });
});
