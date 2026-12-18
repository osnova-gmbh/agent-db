import type { TelemetryPort } from '@agentdb/application';
import {
  resolveRecoverabilityDisposition,
  type RecoverabilityDisposition,
  type SignalRecoverability,
} from './scheduler/recoverability.js';
import { COORDINATOR_METRICS, recordCoordinatorMetric } from './telemetry.js';

export const SIGNAL_NOTIFY_CHANNEL = 'agentdb_signals' as const;
export const WAIT_CONTINUATION_KEY = 'wait.continuation' as const;
export const DEFAULT_SIGNAL_SWEEP_INTERVAL_MS = 500 as const;
export const DEFAULT_SIGNAL_SWEEP_LIMIT = 50 as const;

export interface SignalNotificationEvent {
  readonly event: 'inserted' | 'superseded' | 'resolved';
  readonly tenantId: string;
  readonly signalId: string;
  readonly signalTypeKey: string;
  readonly severity: 'low' | 'medium' | 'high' | 'critical';
  readonly recoverability: SignalRecoverability;
  readonly status: 'active' | 'resolved' | 'superseded';
  readonly visibilityTier: 'worker' | 'orchestrator' | 'owner_audit';
  readonly consumerPlanes: readonly string[];
  readonly requestId: string | null;
  readonly ruleId: string | null;
}

export interface WaitContinuationRecord {
  readonly continued: boolean;
  readonly reason: string;
  readonly tenantId: string;
  readonly waitId: string;
  readonly triggerKind: 'signal' | 'timer';
  readonly signalId: string | null;
  readonly predecessorWorkItemId: string | null;
  readonly successorWorkItemId: string | null;
  readonly successorGeneration: number | null;
  readonly continuationKey: typeof WAIT_CONTINUATION_KEY | null;
  readonly eventId: string | null;
}

export interface SignalWaitContinuationBackend {
  evaluateSignal(input: {
    readonly tenantId: string;
    readonly signalId: string;
    readonly limit?: number;
  }): Promise<readonly WaitContinuationRecord[]>;
  sweepSignalWaits(input?: { readonly limit?: number }): Promise<readonly WaitContinuationRecord[]>;
  sweepDueTimers(input?: { readonly limit?: number }): Promise<readonly WaitContinuationRecord[]>;
}

export interface SignalNotificationSubscriber {
  start(
    onSignal: (payload: SignalNotificationEvent) => void | Promise<void>,
    onError?: (error: unknown) => void,
  ): Promise<void>;
  stop(): Promise<void>;
}

export interface SignalContinuationControllerOptions {
  readonly backend: SignalWaitContinuationBackend;
  readonly subscriber?: SignalNotificationSubscriber;
  readonly telemetry?: TelemetryPort;
  readonly sweepIntervalMs?: number;
  readonly sweepLimit?: number;
  readonly recoverabilityPolicyVersion?: number;
  readonly isFrozen?: () => Promise<boolean>;
  readonly onDisposition?: (
    signal: SignalNotificationEvent,
    disposition: RecoverabilityDisposition,
  ) => void | Promise<void>;
  readonly onError?: (error: unknown) => void;
}

export interface SignalContinuationStats {
  readonly notificationsReceived: number;
  readonly sweepPasses: number;
  readonly waitsContinuedBySignal: number;
  readonly waitsContinuedByTimer: number;
  readonly errors: number;
  readonly running: boolean;
}

export interface SignalContinuationController {
  start(): Promise<void>;
  stop(): Promise<void>;
  triggerSignal(event: SignalNotificationEvent): Promise<readonly WaitContinuationRecord[]>;
  sweepOnce(): Promise<readonly WaitContinuationRecord[]>;
  stats(): SignalContinuationStats;
}

/**
 * WS4-T04..T05 signal-predicate wait continuation controller.
 * Listens on PostgreSQL `NOTIFY agentdb_signals` AND runs a periodic sweep fallback for
 * signal waits and due timers (`timer || signal`). Delegates atomic continuation to the
 * database backend under idempotency key `(tenant_id, wait_id, 'wait.continuation')`.
 */
export function createSignalContinuationController(
  options: SignalContinuationControllerOptions,
): SignalContinuationController {
  const sweepIntervalMs = options.sweepIntervalMs ?? DEFAULT_SIGNAL_SWEEP_INTERVAL_MS;
  const sweepLimit = options.sweepLimit ?? DEFAULT_SIGNAL_SWEEP_LIMIT;

  if (!Number.isSafeInteger(sweepIntervalMs) || sweepIntervalMs < 20) {
    throw new Error('bounded signal continuation sweepIntervalMs (>= 20) required');
  }
  if (!Number.isSafeInteger(sweepLimit) || sweepLimit < 1) {
    throw new Error('bounded signal continuation sweepLimit (>= 1) required');
  }

  let running = false;
  let sweepTimer: ReturnType<typeof setTimeout> | undefined;
  const inFlight = new Set<Promise<unknown>>();

  let notificationsReceived = 0;
  let sweepPasses = 0;
  let waitsContinuedBySignal = 0;
  let waitsContinuedByTimer = 0;
  let errors = 0;

  function track<T>(task: Promise<T>): Promise<T> {
    inFlight.add(task);
    void task.finally(() => inFlight.delete(task));
    return task;
  }

  function recordOutcomes(outcomes: readonly WaitContinuationRecord[]): void {
    for (const outcome of outcomes) {
      if (!outcome.continued) continue;
      if (outcome.triggerKind === 'signal') waitsContinuedBySignal++;
      else waitsContinuedByTimer++;
      recordCoordinatorMetric(options.telemetry, COORDINATOR_METRICS.waitContinued, {
        trigger: outcome.triggerKind,
        continued: true,
      });
    }
  }

  async function handleSignalEvent(
    event: SignalNotificationEvent,
  ): Promise<readonly WaitContinuationRecord[]> {
    notificationsReceived++;
    if (options.isFrozen && (await options.isFrozen())) {
      return [];
    }
    const disposition = resolveRecoverabilityDisposition(
      event.recoverability,
      options.recoverabilityPolicyVersion,
    );
    if (options.onDisposition) {
      await options.onDisposition(event, disposition);
    }
    if (event.event !== 'inserted' && event.event !== 'resolved') {
      return [];
    }
    const outcomes = await options.backend.evaluateSignal({
      tenantId: event.tenantId,
      signalId: event.signalId,
      limit: sweepLimit,
    });
    recordOutcomes(outcomes);
    return outcomes;
  }

  async function runSweep(): Promise<readonly WaitContinuationRecord[]> {
    sweepPasses++;
    if (options.isFrozen && (await options.isFrozen())) {
      return [];
    }
    const [signalOutcomes, timerOutcomes] = await Promise.all([
      options.backend.sweepSignalWaits({ limit: sweepLimit }),
      options.backend.sweepDueTimers({ limit: sweepLimit }),
    ]);
    const combined = [...signalOutcomes, ...timerOutcomes];
    recordOutcomes(combined);
    return combined;
  }

  function scheduleSweep(): void {
    if (!running) return;
    sweepTimer = setTimeout(() => {
      sweepTimer = undefined;
      if (!running) return;
      void track(
        runSweep()
          .catch((error) => {
            errors++;
            options.onError?.(error);
            return [] as readonly WaitContinuationRecord[];
          })
          .finally(() => {
            scheduleSweep();
          }),
      );
    }, sweepIntervalMs);
  }

  return {
    async start() {
      if (running) return;
      running = true;
      if (options.subscriber) {
        await options.subscriber.start(
          (payload) => {
            if (!running) return;
            void track(
              handleSignalEvent(payload).catch((error) => {
                errors++;
                options.onError?.(error);
              }),
            );
          },
          (error) => {
            errors++;
            options.onError?.(error);
          },
        );
      }
      scheduleSweep();
    },
    async stop() {
      running = false;
      if (sweepTimer) {
        clearTimeout(sweepTimer);
        sweepTimer = undefined;
      }
      if (options.subscriber) {
        await options.subscriber.stop().catch((error) => {
          errors++;
          options.onError?.(error);
        });
      }
      while (inFlight.size > 0) {
        await Promise.allSettled([...inFlight]);
      }
    },
    triggerSignal(event) {
      return track(handleSignalEvent(event));
    },
    sweepOnce() {
      return track(runSweep());
    },
    stats() {
      return {
        notificationsReceived,
        sweepPasses,
        waitsContinuedBySignal,
        waitsContinuedByTimer,
        errors,
        running,
      };
    },
  };
}
