import type { TelemetryPort } from '@agentdb/application';
import { COORDINATOR_METRICS, recordCoordinatorMetric } from './telemetry.js';
import type { AsyncMerkleSealer } from './merkle-sealer.js';

/**
 * The SQL sweep functions of the maintenance sweep, in the order one pass runs them.
 * Each takes a batch size, works `FOR UPDATE SKIP LOCKED` and returns the rows it handled,
 * so several coordinators can sweep side by side without handling a row twice.
 */
export const MAINTENANCE_SWEEP_STEPS = [
  'sweep_due_timer_waits',
  'sweep_expired_leases',
  'sweep_queue_retention',
  'sweep_outbox_retention',
] as const;

export type MaintenanceSweepStep = (typeof MAINTENANCE_SWEEP_STEPS)[number];

export const DEFAULT_MAINTENANCE_SWEEP_INTERVAL_MS = 1000 as const;
export const DEFAULT_MAINTENANCE_SWEEP_BATCH_SIZE = 100 as const;

export interface MaintenanceSweepBackend {
  /** Runs `core.<step>(batchSize)` in its own transaction and returns the rows handled. */
  runStep(step: MaintenanceSweepStep, batchSize: number): Promise<number>;
}

export type MaintenanceSweepResult = Readonly<Record<MaintenanceSweepStep, number>> & {
  readonly merkleBatches: number;
  readonly orphanArtifacts: number;
};

export interface MaintenanceSweepOptions {
  readonly backend: MaintenanceSweepBackend;
  readonly merkleSealer?: Pick<AsyncMerkleSealer, 'sealOnce'>;
  /** Artifact retention: claims and deletes orphaned objects; returns how many. */
  readonly orphanCleanup?: () => Promise<number>;
  readonly telemetry?: TelemetryPort;
  readonly intervalMs?: number;
  readonly batchSize?: number;
  readonly onError?: (
    step: MaintenanceSweepStep | 'merkle_seal' | 'orphan_cleanup',
    error: unknown,
  ) => void;
}

export interface MaintenanceSweepStats {
  readonly passes: number;
  readonly errors: number;
  readonly handled: Readonly<Record<MaintenanceSweepStep, number>>;
  readonly running: boolean;
}

export interface MaintenanceSweep {
  start(): Promise<void>;
  stop(): Promise<void>;
  /** One pass over every step; a failing step is reported and does not stop the others. */
  sweepOnce(): Promise<MaintenanceSweepResult>;
  stats(): MaintenanceSweepStats;
}

function emptyCounts(): Record<MaintenanceSweepStep, number> {
  return {
    sweep_due_timer_waits: 0,
    sweep_expired_leases: 0,
    sweep_queue_retention: 0,
    sweep_outbox_retention: 0,
  };
}

/**
 * The coordinator's single maintenance loop (replaces the pg-boss timer, recovery and
 * review loops): due timer waits, expired attempt leases, queue and outbox retention, and
 * the Merkle sealer, then artifact orphan cleanup, with non-overlapping ticks.
 */
export function createMaintenanceSweep(options: MaintenanceSweepOptions): MaintenanceSweep {
  const intervalMs = options.intervalMs ?? DEFAULT_MAINTENANCE_SWEEP_INTERVAL_MS;
  const batchSize = options.batchSize ?? DEFAULT_MAINTENANCE_SWEEP_BATCH_SIZE;
  if (!Number.isSafeInteger(intervalMs) || intervalMs < 10) {
    throw new Error('maintenance sweep intervalMs (>= 10) required');
  }
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 10_000) {
    throw new Error('maintenance sweep batchSize (1..10000) required');
  }

  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: Promise<MaintenanceSweepResult> | undefined;
  let passes = 0;
  let errors = 0;
  const handled = emptyCounts();

  async function runPass(): Promise<MaintenanceSweepResult> {
    passes++;
    const counts = emptyCounts();
    for (const step of MAINTENANCE_SWEEP_STEPS) {
      try {
        const count = await options.backend.runStep(step, batchSize);
        if (!Number.isSafeInteger(count) || count < 0) {
          throw new Error(`maintenance sweep step ${step} returned an invalid count`);
        }
        counts[step] = count;
        handled[step] += count;
      } catch (error) {
        errors++;
        options.onError?.(step, error);
      }
    }
    let merkleBatches = 0;
    if (options.merkleSealer) {
      try {
        merkleBatches = (await options.merkleSealer.sealOnce()).length;
      } catch (error) {
        errors++;
        options.onError?.('merkle_seal', error);
      }
    }
    let orphanArtifacts = 0;
    if (options.orphanCleanup) {
      try {
        orphanArtifacts = await options.orphanCleanup();
      } catch (error) {
        errors++;
        options.onError?.('orphan_cleanup', error);
      }
    }
    recordCoordinatorMetric(options.telemetry, COORDINATOR_METRICS.maintenanceSweep, {
      timers: counts.sweep_due_timer_waits,
      leases: counts.sweep_expired_leases,
      queueRetention: counts.sweep_queue_retention,
      outboxRetention: counts.sweep_outbox_retention,
      merkleBatches,
      orphanArtifacts,
    });
    return { ...counts, merkleBatches, orphanArtifacts };
  }

  function sweepOnce(): Promise<MaintenanceSweepResult> {
    if (inFlight) return inFlight;
    const pass = runPass().finally(() => {
      if (inFlight === pass) inFlight = undefined;
    });
    inFlight = pass;
    return pass;
  }

  function scheduleNext(): void {
    if (!running) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (!running) return;
      void sweepOnce().finally(scheduleNext);
    }, intervalMs);
  }

  return {
    async start() {
      if (running) return;
      running = true;
      scheduleNext();
    },
    async stop() {
      running = false;
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      if (inFlight) await inFlight.catch(() => undefined);
    },
    sweepOnce,
    stats() {
      return { passes, errors, handled: { ...handled }, running };
    },
  };
}
