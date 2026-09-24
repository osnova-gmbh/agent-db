import type {
  CoordinatorActionQueuePort,
  CoordinatorCommandPort,
  CoordinatorQueuePort,
  CoordinatorTimerQueuePort,
  TelemetryPort,
} from '@agentdb/application';
import { dispatchPendingActions, reconcilePendingActions } from '../actions.js';
import type { ProviderRegistry } from '../provider-registry.js';
import { COORDINATOR_METRICS, recordCoordinatorMetric } from '../telemetry.js';

/** These loops only poll pg-boss for already eligible deliveries. */
export type SchedulerFamily = 'action_dispatch' | 'action_reconcile' | 'timer';

export interface SchedulerFamilyConfig {
  readonly family: SchedulerFamily;
  readonly intervalMs: number;
  readonly backoffMs: readonly number[];
}

export const DEFAULT_SCHEDULER_FAMILIES: readonly SchedulerFamilyConfig[] = [
  {
    family: 'action_dispatch',
    intervalMs: 1000,
    backoffMs: [1000, 2000, 5000],
  },
  {
    family: 'action_reconcile',
    intervalMs: 2000,
    backoffMs: [2000, 5000, 10000],
  },
  {
    family: 'timer',
    intervalMs: 1000,
    backoffMs: [1000, 2000, 5000],
  },
] as const;

export interface BoundedSchedulerOptions {
  readonly commands: CoordinatorCommandPort;
  readonly actionQueue?: CoordinatorActionQueuePort;
  readonly timerQueue?: CoordinatorTimerQueuePort;
  readonly queue: CoordinatorQueuePort;
  readonly providers: ProviderRegistry;
  readonly telemetry: TelemetryPort;
  readonly families?: readonly SchedulerFamilyConfig[];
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

async function runFamily(
  config: SchedulerFamilyConfig,
  options: BoundedSchedulerOptions,
): Promise<number> {
  const { actionQueue, commands, providers, telemetry, timerQueue } = options;
  if ((await readRecoveryMode(commands)) === 'freeze') {
    recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.queueClaim, {
      queue: config.family,
      frozen: true,
    });
    return 0;
  }
  switch (config.family) {
    case 'action_dispatch':
      return dispatchPendingActions(actionQueue, providers, telemetry);
    case 'action_reconcile':
      return reconcilePendingActions(actionQueue, providers, telemetry);
    case 'timer':
      return timerQueue?.releaseDue() ?? 0;
  }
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
