import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import type {
  CoordinatorArtifactRetentionPort,
  CoordinatorActionQueuePort,
  CoordinatorCommandPort,
  TelemetryPort,
} from '@agentdb/application';
import {
  COORDINATOR_CORE_ROLE,
  COORDINATOR_QUEUE_ROLE,
  createRuntimePools,
  createProbeServer,
  parseProbePort,
  runProcessShell,
  type RuntimeServiceKind,
} from '@agentdb/platform-runtime';
import { dispatchPendingActions, reconcilePendingActions } from './actions.js';
import { createProviderRegistry, type ProviderRegistry } from './provider-registry.js';
import { runProjectionRebuild, type ProjectionRebuildRequest } from './rebuild.js';
import type { AsyncMerkleSealer } from './merkle-sealer.js';
import type { SignalContinuationController } from './signal-continuation.js';
import {
  createMaintenanceSweep,
  type MaintenanceSweep,
  type MaintenanceSweepBackend,
  type MaintenanceSweepResult,
} from './maintenance-sweep.js';

export const COORDINATOR_SERVICE_KIND: RuntimeServiceKind = 'coordinator';
export const COORDINATOR_RUNTIME_ROLES = [COORDINATOR_CORE_ROLE, COORDINATOR_QUEUE_ROLE] as const;

export interface CoordinatorFactoryOptions {
  commands: CoordinatorCommandPort;
  /** Provider dispatch of approved actions (kept until the action slice drops it). */
  actionQueue?: CoordinatorActionQueuePort;
  /** The SQL maintenance sweep: timers, leases, queue and outbox retention. */
  sweep: MaintenanceSweepBackend;
  sweepIntervalMs?: number;
  sweepBatchSize?: number;
  artifacts: CoordinatorArtifactRetentionPort;
  telemetry: TelemetryPort;
  providers?: ProviderRegistry;
  instanceId?: string;
  /** Sealed by the maintenance sweep and, when started, on its own 100 ms loop. */
  merkleSealer?: AsyncMerkleSealer;
  signalContinuation?: SignalContinuationController;
}
export interface Coordinator {
  readonly kind: 'agentdb-coordinator';
  running: boolean;
  dispatchPending(): Promise<number>;
  reconcilePending(): Promise<number>;
  cleanupOrphans(): Promise<number>;
  /** One pass of the maintenance sweep (what the loop runs every interval). */
  sweepOnce(): Promise<MaintenanceSweepResult>;
  rebuildProjection(request: ProjectionRebuildRequest): Promise<Record<string, unknown>>;
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function createCoordinator(options: CoordinatorFactoryOptions): Coordinator {
  const providers = options.providers ?? createProviderRegistry();
  const instanceId =
    options.instanceId ?? `${hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`;
  const coordinator: Coordinator = {
    kind: 'agentdb-coordinator',
    running: false,
    dispatchPending: () =>
      dispatchPendingActions(options.actionQueue, providers, options.telemetry),
    reconcilePending: () =>
      reconcilePendingActions(options.actionQueue, providers, options.telemetry),
    rebuildProjection: (request) => runProjectionRebuild(options.commands, instanceId, request),
    sweepOnce: () => sweep.sweepOnce(),
    async cleanupOrphans() {
      const claimed = (await options.commands.execute({
        name: 'coordinator.artifacts.claim_orphans',
        input: { limit: 20 },
        fence: 'orphan',
      })) as Array<{ handle: string; retentionClaimId: string; auditId: string }>;
      for (const claim of claimed) {
        await options.artifacts.deleteClaimed(claim);
      }
      return claimed.length;
    },
    async start() {
      await sweep.start();
      try {
        await options.merkleSealer?.start();
        await options.signalContinuation?.start();
      } catch (error) {
        await options.signalContinuation?.stop().catch(() => undefined);
        await options.merkleSealer?.stop().catch(() => undefined);
        await sweep.stop();
        throw error;
      }
      coordinator.running = true;
    },
    async stop() {
      coordinator.running = false;
      try {
        await options.signalContinuation?.stop();
        await options.merkleSealer?.stop();
      } finally {
        await sweep.stop();
      }
    },
  };
  const sweep: MaintenanceSweep = createMaintenanceSweep({
    backend: options.sweep,
    ...(options.merkleSealer ? { merkleSealer: options.merkleSealer } : {}),
    orphanCleanup: () => coordinator.cleanupOrphans(),
    telemetry: options.telemetry,
    ...(options.sweepIntervalMs !== undefined ? { intervalMs: options.sweepIntervalMs } : {}),
    ...(options.sweepBatchSize !== undefined ? { batchSize: options.sweepBatchSize } : {}),
  });
  return coordinator;
}

export {
  createMaintenanceSweep,
  DEFAULT_MAINTENANCE_SWEEP_BATCH_SIZE,
  DEFAULT_MAINTENANCE_SWEEP_INTERVAL_MS,
  MAINTENANCE_SWEEP_STEPS,
  type MaintenanceSweep,
  type MaintenanceSweepBackend,
  type MaintenanceSweepOptions,
  type MaintenanceSweepResult,
  type MaintenanceSweepStats,
  type MaintenanceSweepStep,
} from './maintenance-sweep.js';
export { createFakeProviderAdapter, type ActionProviderAdapter } from './provider.js';
export { createProviderRegistry, type ProviderRegistry } from './provider-registry.js';
export { runProjectionRebuild, type ProjectionRebuildRequest } from './rebuild.js';
export {
  mapRecoverability,
  resolveRecoverabilityDisposition,
  RECOVERABILITY_CONTROLLER_VERSION,
  RECOVERABILITY_DISPOSITIONS_V1,
  type RecoverabilityControllerAction,
  type RecoverabilityDisposition,
  type SignalRecoverability,
} from './scheduler/recoverability.js';
export {
  createAsyncMerkleSealer,
  DEFAULT_MERKLE_MAX_EVENTS_PER_TENANT,
  DEFAULT_MERKLE_MAX_TENANTS,
  DEFAULT_MERKLE_SEAL_INTERVAL_MS,
  type AsyncMerkleSealer,
  type AsyncMerkleSealerOptions,
  type AsyncMerkleSealerStats,
  type MerkleSealerBackend,
  type SealedMerkleBatchSummary,
} from './merkle-sealer.js';
export {
  createSignalContinuationController,
  DEFAULT_SIGNAL_SWEEP_INTERVAL_MS,
  DEFAULT_SIGNAL_SWEEP_LIMIT,
  SIGNAL_NOTIFY_CHANNEL,
  WAIT_CONTINUATION_KEY,
  type SignalContinuationController,
  type SignalContinuationControllerOptions,
  type SignalContinuationStats,
  type SignalNotificationEvent,
  type SignalNotificationSubscriber,
  type SignalWaitContinuationBackend,
  type WaitContinuationRecord,
} from './signal-continuation.js';

export async function bootCoordinatorShell(options: { hold?: boolean } = {}): Promise<() => void> {
  const probePort = parseProbePort(
    process.env['AGENTDB_COORDINATOR_PROBE_PORT'],
    'AGENTDB_COORDINATOR_PROBE_PORT',
  );
  const pools = createRuntimePools({
    service: COORDINATOR_SERVICE_KIND,
    onError: () => {
      process.stderr.write('coordinator database connection unavailable\n');
    },
  });
  const probes = createProbeServer({ service: COORDINATOR_SERVICE_KIND, pools, port: probePort });
  return runProcessShell({
    service: COORDINATOR_SERVICE_KIND,
    hold: options.hold ?? false,
    onStart: async () => {
      await pools.connect();
      await probes.listen();
    },
    onStop: async () => {
      const results = await Promise.allSettled([probes.close(), pools.close()]);
      if (results.some((result) => result.status === 'rejected')) {
        throw new Error('coordinator shutdown failed');
      }
    },
  });
}

export {
  createHttpActionProviderAdapter,
  type HttpActionProviderOptions,
} from './http-provider.js';

export {
  startMessageDeliveryHost,
  startBatchedMessageDeliveryHost,
  validBatchedDeliveryLimits,
  type MessageDeliveryRegistration,
  type BatchedDeliveryBackend,
  type BatchedDeliveryClaim,
  type BatchedDeliveryLimits,
  type BatchedDeliveryRegistration,
} from './message-delivery-host.js';
