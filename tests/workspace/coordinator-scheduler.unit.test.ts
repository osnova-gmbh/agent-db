import { Buffer } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import {
  createBoundedScheduler,
  DEFAULT_SCHEDULER_FAMILIES,
  createProviderRegistry,
  mapRecoverability,
  RECOVERABILITY_CONTROLLER_VERSION,
} from '../../services/coordinator/src/main.ts';

function maintenanceStub(
  handler: (command: { name: string; input: Record<string, unknown> }) => unknown,
) {
  return vi.fn(async (command: { name: string; input: Record<string, unknown> }) => {
    if (command.name === 'coordinator.maintenance.claim') {
      return { claimId: 'claim-1', generation: 1, token: Buffer.alloc(32), renewed: false };
    }
    if (
      command.name === 'coordinator.maintenance.finish' ||
      command.name === 'coordinator.maintenance.fail'
    ) {
      return {};
    }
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

  it('covers every coordinator maintenance family', () => {
    expect(DEFAULT_SCHEDULER_FAMILIES.map((entry) => entry.family).sort()).toEqual(
      [
        'action_dispatch',
        'action_reconcile',
        'artifact_orphans',
        'compatibility',
        'outbox',
        'queue_reconcile',
        'stale_attempts',
        'timers',
      ].sort(),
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
      instanceId: 'test-coordinator',
      commands,
      queue,
      artifacts: { deleteClaimed: vi.fn() },
      providers: createProviderRegistry(),
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
    });
    await scheduler.start();
    expect(await scheduler.runOnce('action_dispatch')).toBe(0);
    expect(await scheduler.runOnce('outbox')).toBe(0);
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
        if (command.name === 'coordinator.actions.claim') {
          if (recorded.length > 0) return [];
          return [
            {
              actionId: 'a1',
              attemptId: 't1',
              generation: 1,
              provider: 'missing',
              operation: 'op',
              credentialAccount: 'acct',
              idempotencyKey: 'key',
              inputSha256: 'abc',
            },
          ];
        }
        if (command.name === 'coordinator.actions.record') {
          recorded.push(command.input);
          return {};
        }
        return [];
      }),
    };
    const scheduler = createBoundedScheduler({
      instanceId: 'test-coordinator',
      commands,
      queue: {
        capability: 'coordinator-queue',
        start: async () => undefined,
        publish: async () => undefined,
        schedule: async () => undefined,
        redrive: async () => undefined,
        reconcile: async () => undefined,
      },
      artifacts: { deleteClaimed: async () => undefined },
      providers: createProviderRegistry(),
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
    });
    await scheduler.runOnce('action_dispatch');
    expect(recorded).toEqual([expect.objectContaining({ actionId: 'a1', lifecycle: 'failed' })]);
  });

  it('drains in-flight work on stop without abandoning claims mid-record', async () => {
    let resolvePublish: (() => void) | undefined;
    const publishGate = new Promise<void>((resolve) => {
      resolvePublish = resolve;
    });
    const commands = {
      capability: 'coordinator-command' as const,
      execute: maintenanceStub(async (command) => {
        if (command.name === 'coordinator.recovery.mode') return 'active';
        if (command.name === 'coordinator.outbox.claim') {
          return [{ outboxId: 'o1', generation: 1, payload: { queueName: 'q', jobId: 'j1' } }];
        }
        if (command.name === 'coordinator.outbox.finish') {
          await publishGate;
          return {};
        }
        return [];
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
    const scheduler = createBoundedScheduler({
      instanceId: 'test-coordinator',
      commands,
      queue,
      artifacts: { deleteClaimed: async () => undefined },
      providers: createProviderRegistry(),
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
      families: DEFAULT_SCHEDULER_FAMILIES.filter((entry) => entry.family === 'outbox'),
    });
    await scheduler.start();
    const run = scheduler.runOnce('outbox');
    resolvePublish?.();
    await run;
    await scheduler.stop();
    expect(commands.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'coordinator.outbox.finish',
        input: { outboxId: 'o1', generation: 1 },
      }),
    );
    expect(commands.execute).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'coordinator.maintenance.finish' }),
    );
  });
});
