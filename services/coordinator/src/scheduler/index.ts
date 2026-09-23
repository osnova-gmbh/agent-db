import type {
  CoordinatorActionQueuePort,
  CoordinatorCommandPort,
  CoordinatorQueuePort,
  TelemetryPort,
} from '@agentdb/application';
import { publishPendingOutbox } from '../publish.js';
import { dispatchPendingActions, reconcilePendingActions } from '../actions.js';
import { reconcileQueueDispatches } from '../reconcile.js';
import type { ProviderRegistry } from '../provider-registry.js';
import { COORDINATOR_METRICS, recordCoordinatorMetric } from '../telemetry.js';

export type SchedulerFamily =
  | 'outbox'
  | 'timers'
  | 'stale_attempts'
  | 'queue_reconcile'
  | 'action_dispatch'
  | 'action_reconcile'
  | 'artifact_orphans'
  | 'compatibility';

export interface SchedulerFamilyConfig {
  readonly family: SchedulerFamily;
  readonly intervalMs: number;
  readonly batchLimit: number;
  readonly fence: string;
  readonly dispatchFamily: boolean;
  readonly backoffMs: readonly number[];
}

export const FAMILY_RESOURCE_IDS: Record<SchedulerFamily, string> = {
  outbox: '00000000-0000-4000-8000-000000000001',
  timers: '00000000-0000-4000-8000-000000000002',
  stale_attempts: '00000000-0000-4000-8000-000000000003',
  queue_reconcile: '00000000-0000-4000-8000-000000000004',
  action_dispatch: '00000000-0000-4000-8000-000000000005',
  action_reconcile: '00000000-0000-4000-8000-000000000006',
  artifact_orphans: '00000000-0000-4000-8000-000000000007',
  compatibility: '00000000-0000-4000-8000-000000000008',
};

export const DEFAULT_SCHEDULER_FAMILIES: readonly SchedulerFamilyConfig[] = [
  {
    family: 'outbox',
    intervalMs: 1000,
    batchLimit: 20,
    fence: 'outbox',
    dispatchFamily: true,
    backoffMs: [1000, 2000, 5000],
  },
  {
    family: 'timers',
    intervalMs: 2000,
    batchLimit: 20,
    fence: 'timer',
    dispatchFamily: true,
    backoffMs: [2000, 5000, 10000],
  },
  {
    family: 'stale_attempts',
    intervalMs: 5000,
    batchLimit: 20,
    fence: 'attempt',
    dispatchFamily: true,
    backoffMs: [2000, 5000, 10000],
  },
  {
    family: 'queue_reconcile',
    intervalMs: 5000,
    batchLimit: 50,
    fence: 'reconcile',
    dispatchFamily: true,
    backoffMs: [2000, 5000, 10000],
  },
  {
    family: 'action_dispatch',
    intervalMs: 1000,
    batchLimit: 10,
    fence: 'dispatch',
    dispatchFamily: true,
    backoffMs: [1000, 2000, 5000],
  },
  {
    family: 'action_reconcile',
    intervalMs: 2000,
    batchLimit: 10,
    fence: 'reconcile',
    dispatchFamily: true,
    backoffMs: [2000, 5000, 10000],
  },
  {
    family: 'artifact_orphans',
    intervalMs: 15000,
    batchLimit: 20,
    fence: 'orphan',
    dispatchFamily: true,
    backoffMs: [5000, 15000, 30000],
  },
  {
    family: 'compatibility',
    intervalMs: 30000,
    batchLimit: 1,
    fence: 'compatibility',
    dispatchFamily: false,
    backoffMs: [30000],
  },
] as const;

export interface BoundedSchedulerOptions {
  readonly instanceId: string;
  readonly commands: CoordinatorCommandPort;
  readonly actionQueue?: CoordinatorActionQueuePort;
  readonly queue: CoordinatorQueuePort;
  readonly artifacts: {
    deleteClaimed(input: {
      handle: string;
      retentionClaimId: string;
      auditId: string;
    }): Promise<void>;
  };
  readonly providers: ProviderRegistry;
  readonly telemetry: TelemetryPort;
  readonly families?: readonly SchedulerFamilyConfig[];
  readonly now?: () => number;
}

interface FamilyState {
  timer: ReturnType<typeof setTimeout> | undefined;
  inFlight: Promise<number> | undefined;
  backoffIndex: number;
  stopped: boolean;
}

async function readRecoveryMode(commands: CoordinatorCommandPort): Promise<string> {
  return String(
    await commands.execute({ name: 'coordinator.recovery.mode', input: {}, fence: 'recovery' }),
  );
}

async function withMaintenanceFence(
  config: SchedulerFamilyConfig,
  options: BoundedSchedulerOptions,
  run: () => Promise<number>,
): Promise<number> {
  const claim = (await options.commands.execute({
    name: 'coordinator.maintenance.claim',
    input: {
      jobKind: `scheduler.${config.family}`,
      resourceType: 'family',
      resourceId: FAMILY_RESOURCE_IDS[config.family],
      claimedBy: options.instanceId,
      leaseSeconds: Math.max(30, Math.ceil(config.intervalMs / 1000) + 15),
    },
    fence: config.fence,
  })) as { claimId: string; generation: number; token: Buffer; renewed?: boolean };
  try {
    const count = await run();
    await options.commands.execute({
      name: 'coordinator.maintenance.finish',
      input: {
        claimId: claim.claimId,
        generation: claim.generation,
        token: claim.token,
      },
      fence: config.fence,
    });
    return count;
  } catch (error) {
    await options.commands
      .execute({
        name: 'coordinator.maintenance.fail',
        input: {
          claimId: claim.claimId,
          generation: claim.generation,
          token: claim.token,
          error: { message: error instanceof Error ? error.message : 'scheduler failure' },
        },
        fence: config.fence,
      })
      .catch(() => undefined);
    throw error;
  }
}

async function runFamily(
  config: SchedulerFamilyConfig,
  options: BoundedSchedulerOptions,
): Promise<number> {
  return withMaintenanceFence(config, options, async () => {
    const { commands, queue, actionQueue, artifacts, providers, telemetry } = options;
    if (config.dispatchFamily && (await readRecoveryMode(commands)) === 'freeze') {
      recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.queueClaim, {
        queue: config.family,
        frozen: true,
      });
      return 0;
    }
    switch (config.family) {
      case 'outbox':
        return publishPendingOutbox(commands, queue, telemetry, options.instanceId);
      case 'timers':
        return asCount(
          await commands.execute({
            name: 'coordinator.timers.release',
            input: { limit: config.batchLimit },
            fence: config.fence,
          }),
        );
      case 'stale_attempts': {
        const expired = asCount(
          await commands.execute({
            name: 'coordinator.attempts.expire',
            input: { limit: config.batchLimit },
            fence: config.fence,
          }),
        );
        if (expired > 0) {
          recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.staleAttempt, { count: expired });
        }
        return expired;
      }
      case 'queue_reconcile':
        return reconcileQueueDispatches(commands, queue);
      case 'action_dispatch':
        return dispatchPendingActions(actionQueue, providers, telemetry);
      case 'action_reconcile':
        return reconcilePendingActions(actionQueue, providers, telemetry);
      case 'artifact_orphans': {
        const claimed = (await commands.execute({
          name: 'coordinator.artifacts.claim_orphans',
          input: { limit: config.batchLimit },
          fence: config.fence,
        })) as Array<{ handle: string; retentionClaimId: string; auditId: string }>;
        for (const claim of claimed) await artifacts.deleteClaimed(claim);
        return claimed.length;
      }
      case 'compatibility':
        recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.componentDrift, {
          surface: 'scheduler',
        });
        return 0;
      default:
        return 0;
    }
  });
}

function asCount(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

function scheduleFamily(
  config: SchedulerFamilyConfig,
  state: FamilyState,
  options: BoundedSchedulerOptions,
): void {
  if (state.stopped) return;
  const delay =
    state.backoffIndex === 0
      ? config.intervalMs
      : (config.backoffMs[Math.min(state.backoffIndex - 1, config.backoffMs.length - 1)] ??
        config.intervalMs);
  state.timer = setTimeout(() => {
    state.timer = undefined;
    if (state.stopped || state.inFlight) {
      scheduleFamily(config, state, options);
      return;
    }
    state.inFlight = runFamily(config, options)
      .then((count) => {
        state.backoffIndex = 0;
        recordCoordinatorMetric(options.telemetry, COORDINATOR_METRICS.queueClaim, {
          queue: config.family,
          processed: count,
        });
        return count;
      })
      .catch(() => {
        state.backoffIndex = Math.min(state.backoffIndex + 1, config.backoffMs.length);
        return 0;
      })
      .finally(() => {
        state.inFlight = undefined;
        scheduleFamily(config, state, options);
      });
  }, delay);
}

export interface BoundedScheduler {
  start(): Promise<void>;
  stop(): Promise<void>;
  runOnce(family: SchedulerFamily): Promise<number>;
}

export function createBoundedScheduler(options: BoundedSchedulerOptions): BoundedScheduler {
  const families = options.families ?? DEFAULT_SCHEDULER_FAMILIES;
  const states = new Map<SchedulerFamily, FamilyState>(
    families.map((config) => [
      config.family,
      { timer: undefined, inFlight: undefined, backoffIndex: 0, stopped: false },
    ]),
  );
  let started = false;
  return {
    async start() {
      if (started) return;
      await options.queue.start();
      started = true;
      for (const config of families) {
        const state = states.get(config.family);
        if (state) scheduleFamily(config, state, options);
      }
    },
    async stop() {
      for (const state of states.values()) {
        state.stopped = true;
        if (state.timer) clearTimeout(state.timer);
      }
      await Promise.all(
        [...states.values()]
          .map((state) => state.inFlight)
          .filter((promise): promise is Promise<number> => promise !== undefined),
      );
    },
    async runOnce(family) {
      const config = families.find((entry) => entry.family === family);
      if (!config) return 0;
      return runFamily(config, options);
    },
  };
}
