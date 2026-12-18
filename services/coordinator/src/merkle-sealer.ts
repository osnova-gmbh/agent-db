import type { TelemetryPort } from '@agentdb/application';
import { COORDINATOR_METRICS, recordCoordinatorMetric } from './telemetry.js';

export const DEFAULT_MERKLE_SEAL_INTERVAL_MS = 100 as const;
export const DEFAULT_MERKLE_MAX_EVENTS_PER_TENANT = 512 as const;
export const DEFAULT_MERKLE_MAX_TENANTS = 64 as const;

export interface SealedMerkleBatchSummary {
  readonly batchId: string;
  readonly tenantId: string | null;
  readonly firstSeq: string;
  readonly lastSeq: string;
  readonly eventCount: number;
  readonly merkleRootHex: string;
  readonly previousBatchRootHex: string | null;
  readonly sealedAt: string;
}

export interface MerkleSealerBackend {
  sealPendingBatches(options: {
    readonly maxEventsPerTenant: number;
    readonly maxTenants: number;
  }): Promise<readonly SealedMerkleBatchSummary[]>;
}

export interface AsyncMerkleSealerOptions {
  readonly backend: MerkleSealerBackend;
  readonly telemetry?: TelemetryPort;
  readonly intervalMs?: number;
  readonly maxEventsPerTenant?: number;
  readonly maxTenants?: number;
  readonly isFrozen?: () => Promise<boolean>;
  readonly onError?: (error: unknown) => void;
}

export interface AsyncMerkleSealerStats {
  readonly passes: number;
  readonly batchesSealed: number;
  readonly eventsSealed: number;
  readonly errors: number;
  readonly running: boolean;
}

export interface AsyncMerkleSealer {
  start(): Promise<void>;
  stop(): Promise<void>;
  sealOnce(): Promise<readonly SealedMerkleBatchSummary[]>;
  stats(): AsyncMerkleSealerStats;
}

/**
 * 100 ms asynchronous Merkle batch sealer that seals unsealed `core.events` rows into
 * `core.event_merkle_batches` off the hot write path with non-overlapping ticks.
 */
export function createAsyncMerkleSealer(options: AsyncMerkleSealerOptions): AsyncMerkleSealer {
  const intervalMs = options.intervalMs ?? DEFAULT_MERKLE_SEAL_INTERVAL_MS;
  const maxEventsPerTenant = options.maxEventsPerTenant ?? DEFAULT_MERKLE_MAX_EVENTS_PER_TENANT;
  const maxTenants = options.maxTenants ?? DEFAULT_MERKLE_MAX_TENANTS;

  if (!Number.isSafeInteger(intervalMs) || intervalMs < 10) {
    throw new Error('bounded merkle sealer intervalMs (>= 10) required');
  }
  if (!Number.isSafeInteger(maxEventsPerTenant) || maxEventsPerTenant < 1) {
    throw new Error('bounded merkle sealer maxEventsPerTenant (>= 1) required');
  }
  if (!Number.isSafeInteger(maxTenants) || maxTenants < 1) {
    throw new Error('bounded merkle sealer maxTenants (>= 1) required');
  }

  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: Promise<readonly SealedMerkleBatchSummary[]> | undefined;
  let passes = 0;
  let batchesSealed = 0;
  let eventsSealed = 0;
  let errors = 0;

  async function runPass(): Promise<readonly SealedMerkleBatchSummary[]> {
    passes++;
    if (options.isFrozen && (await options.isFrozen())) {
      return [];
    }
    const sealed = await options.backend.sealPendingBatches({
      maxEventsPerTenant,
      maxTenants,
    });
    if (sealed.length > 0) {
      let totalEvents = 0;
      for (const batch of sealed) totalEvents += batch.eventCount;
      batchesSealed += sealed.length;
      eventsSealed += totalEvents;
      recordCoordinatorMetric(options.telemetry, COORDINATOR_METRICS.merkleBatchSealed, {
        batches: sealed.length,
        events: totalEvents,
      });
    }
    return sealed;
  }

  function scheduleNext(): void {
    if (!running) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (!running) return;
      const pass = runPass()
        .catch((error) => {
          errors++;
          options.onError?.(error);
          return [] as readonly SealedMerkleBatchSummary[];
        })
        .finally(() => {
          inFlight = undefined;
          scheduleNext();
        });
      inFlight = pass;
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
      if (inFlight) {
        await inFlight.catch(() => undefined);
      }
    },
    async sealOnce() {
      if (inFlight) {
        return inFlight;
      }
      const pass = runPass().finally(() => {
        if (inFlight === pass) inFlight = undefined;
      });
      inFlight = pass;
      return pass;
    },
    stats() {
      return {
        passes,
        batchesSealed,
        eventsSealed,
        errors,
        running,
      };
    },
  };
}
