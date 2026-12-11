import { describe, expect, it, vi } from 'vitest';
import {
  createBoundedScheduler,
  createCoordinator,
  DEFAULT_SCHEDULER_FAMILIES,
  createProviderRegistry,
  mapRecoverability,
  RECOVERABILITY_CONTROLLER_VERSION,
} from '../../services/coordinator/src/main.ts';

function maintenanceStub(
  handler: (command: { name: string; input: Record<string, unknown> }) => unknown,
) {
  return vi.fn(async (command: { name: string; input: Record<string, unknown> }) => {
    return handler(command);
  });
}

describe('bounded coordinator scheduler', () => {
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

  it('polls only fetched action and timer queues, not legacy eligibility loops', () => {
    expect(DEFAULT_SCHEDULER_FAMILIES.map((entry) => entry.family).sort()).toEqual([
      'action_dispatch',
      'action_reconcile',
      'timer',
    ]);
  });

  it('refuses production startup without a fetched action queue', async () => {
    const coordinator = createCoordinator({
      maintenance: {
        capability: 'coordinator-maintenance-queue',
        startOrphanCleanup: async () => undefined,
        stop: async () => undefined,
      },
    } as unknown as Parameters<typeof createCoordinator>[0]);
    await expect(coordinator.start()).rejects.toThrow(
      'pg-boss action queue is required for production coordinator',
    );
  });

  it('refuses production startup without a fetched timer queue', async () => {
    const coordinator = createCoordinator({
      maintenance: {
        capability: 'coordinator-maintenance-queue',
        startOrphanCleanup: async () => undefined,
        stop: async () => undefined,
      },
      actionQueue: {
        capability: 'coordinator-action-queue',
        heartbeat: async () => undefined,
        claim: async () => undefined,
        settle: async () => undefined,
        releaseIfDead: async () => undefined,
      },
    } as unknown as Parameters<typeof createCoordinator>[0]);
    await expect(coordinator.start()).rejects.toThrow(
      'pg-boss timer queue is required for production coordinator',
    );
  });

  it('releases one fetched timer only while recovery is active', async () => {
    let frozen = true;
    const commands = {
      capability: 'coordinator-command' as const,
      execute: maintenanceStub(async (command) => {
        if (command.name === 'coordinator.recovery.mode') return frozen ? 'freeze' : 'active';
        throw new Error(`unexpected ${command.name}`);
      }),
    };
    const releaseDue = vi.fn(async () => 1);
    const scheduler = createBoundedScheduler({
      commands,
      queue: {
        capability: 'coordinator-queue',
        start: async () => undefined,
        publish: async () => undefined,
        schedule: async () => undefined,
        redrive: async () => undefined,
        reconcile: async () => undefined,
      },
      timerQueue: { capability: 'coordinator-timer-queue', releaseDue },
      providers: createProviderRegistry(),
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
    });
    expect(await scheduler.runOnce('timer')).toBe(0);
    expect(releaseDue).not.toHaveBeenCalled();
    frozen = false;
    expect(await scheduler.runOnce('timer')).toBe(1);
    expect(releaseDue).toHaveBeenCalledOnce();
    expect(commands.execute).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'coordinator.recovery.mode' }),
    );
  });

  it('skips dispatch families while recovery freeze applies', async () => {
    const commands = {
      capability: 'coordinator-command' as const,
      execute: maintenanceStub(async (command) => {
        if (command.name === 'coordinator.recovery.mode') return 'freeze';
        throw new Error(`unexpected ${command.name}`);
      }),
    };
    const queue = {
      capability: 'coordinator-queue' as const,
      start: vi.fn(async () => undefined),
      publish: vi.fn(),
      schedule: vi.fn(),
      redrive: vi.fn(),
      reconcile: vi.fn(),
    };
    const scheduler = createBoundedScheduler({
      commands,
      queue,
      providers: createProviderRegistry(),
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
    });
    await scheduler.start();
    expect(await scheduler.runOnce('action_dispatch')).toBe(0);
    expect(commands.execute).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'coordinator.recovery.mode' }),
    );
    await scheduler.stop();
  });

  it('fails closed for unregistered providers during dispatch', async () => {
    const recorded: unknown[] = [];
    const commands = {
      capability: 'coordinator-command' as const,
      execute: maintenanceStub(async (command) => {
        if (command.name === 'coordinator.recovery.mode') return 'active';
        throw new Error(`unexpected ${command.name}`);
      }),
    };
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
    const scheduler = createBoundedScheduler({
      commands,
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
      queue: {
        capability: 'coordinator-queue',
        start: async () => undefined,
        publish: async () => undefined,
        schedule: async () => undefined,
        redrive: async () => undefined,
        reconcile: async () => undefined,
      },
      providers: createProviderRegistry(),
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
    });
    await scheduler.runOnce('action_dispatch');
    expect(recorded).toEqual([expect.objectContaining({ actionId: 'a1', lifecycle: 'failed' })]);
  });

  it('runs orphan cleanup only inside the pg-boss maintenance handler', async () => {
    let handler: (() => Promise<void>) | undefined;
    let failedWorkHandler: (() => Promise<void>) | undefined;
    let frozen = false;
    const commands = {
      capability: 'coordinator-command' as const,
      execute: maintenanceStub(async (command) => {
        if (command.name === 'coordinator.recovery.mode') return frozen ? 'freeze' : 'active';
        if (command.name === 'coordinator.artifacts.claim_orphans') {
          return [{ handle: 'orphan-1', retentionClaimId: 'claim-1', auditId: 'audit-1' }];
        }
        if (command.name === 'coordinator.queue.project_failed') return [];
        if (command.name === 'coordinator.actions.release_dead') return [];
        throw new Error(`unexpected ${command.name}`);
      }),
    };
    const queue = {
      capability: 'coordinator-queue' as const,
      start: vi.fn(async () => undefined),
      publish: vi.fn(async () => undefined),
      schedule: vi.fn(),
      redrive: vi.fn(),
      reconcile: vi.fn(),
    };
    const deleted = vi.fn(async () => undefined);
    const maintenance = {
      capability: 'coordinator-maintenance-queue' as const,
      startOrphanCleanup: vi.fn(async (work: () => Promise<void>) => {
        handler = work;
      }),
      startFailedWorkProjection: vi.fn(async (work: () => Promise<void>) => {
        failedWorkHandler = work;
      }),
      stop: vi.fn(async () => undefined),
    };
    const coordinator = createCoordinator({
      commands,
      queue,
      maintenance,
      actionQueue: {
        capability: 'coordinator-action-queue',
        heartbeat: async () => undefined,
        claim: async () => undefined,
        settle: async () => undefined,
        releaseIfDead: async () => undefined,
      },
      timerQueue: {
        capability: 'coordinator-timer-queue',
        releaseDue: async () => 0,
      },
      artifacts: {
        capability: 'coordinator-artifact-retention',
        deleteClaimed: deleted,
        reconcile: async () => undefined,
        deleteTenantPrefix: async () => ({ deleted: 0 }),
      },
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
    });
    await coordinator.start();
    await expect(coordinator.publishPending()).rejects.toThrow(
      'legacy queue publication is disabled',
    );
    await expect(coordinator.reconcileQueue()).rejects.toThrow(
      'legacy queue replacement is disabled',
    );
    expect(deleted).not.toHaveBeenCalled();
    expect(commands.execute).not.toHaveBeenCalledWith(
      expect.objectContaining({ name: 'coordinator.queue.project_failed' }),
    );
    await handler?.();
    await failedWorkHandler?.();
    frozen = true;
    await handler?.();
    await coordinator.stop();
    expect(deleted).toHaveBeenCalledWith({
      handle: 'orphan-1',
      retentionClaimId: 'claim-1',
      auditId: 'audit-1',
    });
    expect(commands.execute).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'coordinator.artifacts.claim_orphans' }),
    );
    expect(commands.execute).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'coordinator.queue.project_failed' }),
    );
    expect(commands.execute).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'coordinator.actions.release_dead' }),
    );
    expect(maintenance.stop).toHaveBeenCalledOnce();
    expect(deleted).toHaveBeenCalledOnce();
  });
});
