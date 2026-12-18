import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import type {
  CoordinatorArtifactRetentionPort,
  CoordinatorActionQueuePort,
  CoordinatorCommandPort,
  CoordinatorMaintenanceQueuePort,
  CoordinatorQueuePort,
  CoordinatorTimerQueuePort,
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
import { publishPendingOutbox } from './publish.js';
import { dispatchPendingActions, reconcilePendingActions } from './actions.js';
import { reconcileQueueDispatches } from './reconcile.js';
import { createProviderRegistry, type ProviderRegistry } from './provider-registry.js';
import {
  createBoundedScheduler,
  type BoundedScheduler,
  type SchedulerFamily,
} from './scheduler/index.js';
import { runProjectionRebuild, type ProjectionRebuildRequest } from './rebuild.js';
import {
  purgeDeletingTenants,
  type TenantPurgeReceiptSigner,
  type TenantPurgeRunOptions,
} from './tenant-purge.js';
import type { AsyncMerkleSealer } from './merkle-sealer.js';
import type { SignalContinuationController } from './signal-continuation.js';

export const COORDINATOR_SERVICE_KIND: RuntimeServiceKind = 'coordinator';
export const COORDINATOR_RUNTIME_ROLES = [COORDINATOR_CORE_ROLE, COORDINATOR_QUEUE_ROLE] as const;

export interface CoordinatorFactoryOptions {
  commands: CoordinatorCommandPort;
  actionQueue?: CoordinatorActionQueuePort;
  timerQueue?: CoordinatorTimerQueuePort;
  queue: CoordinatorQueuePort;
  maintenance?: CoordinatorMaintenanceQueuePort;
  artifacts: CoordinatorArtifactRetentionPort;
  telemetry: TelemetryPort;
  providers?: ProviderRegistry;
  instanceId?: string;
  /**
   * ML-DSA-65 signer for tenant deletion receipts. Without it the purge runner still
   * clears queue jobs, rows and objects but leaves tenants in phase `finishing`.
   */
  tenantPurgeSigner?: TenantPurgeReceiptSigner;
  merkleSealer?: AsyncMerkleSealer;
  signalContinuation?: SignalContinuationController;
}
export interface Coordinator {
  readonly kind: 'agentdb-coordinator';
  running: boolean;
  publishPending(): Promise<number>;
  dispatchPending(): Promise<number>;
  reconcilePending(): Promise<number>;
  reconcileQueue(): Promise<number>;
  cleanupOrphans(): Promise<number>;
  /** Drive tenants in lifecycle `deleting` through the purge phases; returns how many finished. */
  purgeDeletingTenants(options?: TenantPurgeRunOptions): Promise<number>;
  rebuildProjection(request: ProjectionRebuildRequest): Promise<Record<string, unknown>>;
  runSchedulerFamily(family: SchedulerFamily): Promise<number>;
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function createCoordinator(options: CoordinatorFactoryOptions): Coordinator {
  const providers = options.providers ?? createProviderRegistry();
  const instanceId =
    options.instanceId ?? `${hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`;
  let scheduler: BoundedScheduler | undefined;
  const deleteJobs = options.maintenance?.deleteJobs?.bind(options.maintenance);
  const coordinator: Coordinator = {
    kind: 'agentdb-coordinator',
    running: false,
    publishPending: () =>
      options.maintenance
        ? Promise.reject(new Error('legacy queue publication is disabled'))
        : publishPendingOutbox(options.commands, options.queue, options.telemetry, instanceId),
    dispatchPending: () =>
      dispatchPendingActions(options.actionQueue, providers, options.telemetry),
    reconcilePending: () =>
      reconcilePendingActions(options.actionQueue, providers, options.telemetry),
    reconcileQueue: () =>
      options.maintenance
        ? Promise.reject(new Error('legacy queue replacement is disabled'))
        : reconcileQueueDispatches(options.commands, options.queue),
    rebuildProjection: (request) => runProjectionRebuild(options.commands, instanceId, request),
    runSchedulerFamily: (family) => scheduler?.runOnce(family) ?? Promise.resolve(0),
    async cleanupOrphans() {
      if (
        (await options.commands.execute({
          name: 'coordinator.recovery.mode',
          input: {},
          fence: 'recovery',
        })) === 'freeze'
      )
        return 0;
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
    purgeDeletingTenants: (runOptions) =>
      purgeDeletingTenants(
        {
          commands: options.commands,
          artifacts: options.artifacts,
          telemetry: options.telemetry,
          jobs: deleteJobs ? { deleteJobs } : undefined,
          signer: options.tenantPurgeSigner,
          instanceId,
        },
        runOptions,
      ),
    async start() {
      if (options.maintenance && !options.actionQueue) {
        throw new Error('pg-boss action queue is required for production coordinator');
      }
      if (options.maintenance && !options.timerQueue) {
        throw new Error('pg-boss timer queue is required for production coordinator');
      }
      scheduler = createBoundedScheduler({
        commands: options.commands,
        ...(options.actionQueue ? { actionQueue: options.actionQueue } : {}),
        ...(options.timerQueue ? { timerQueue: options.timerQueue } : {}),
        queue: options.queue,
        providers,
        telemetry: options.telemetry,
      });
      await scheduler.start();
      try {
        await options.maintenance?.startOrphanCleanup(async () => {
          await coordinator.cleanupOrphans();
        });
        await options.maintenance?.startFailedWorkProjection(async () => {
          await options.commands.execute({
            name: 'coordinator.queue.project_failed',
            input: { limit: 20 },
            fence: 'queue',
          });
          // Close action attempts whose pg-boss delivery died, releasing their
          // provider-resource locks (migration 270).
          await options.commands.execute({
            name: 'coordinator.actions.release_dead',
            input: { limit: 20 },
            fence: 'queue',
          });
        });
        await options.maintenance?.startTenantPurge?.(async () => {
          await coordinator.purgeDeletingTenants();
        });
        await options.merkleSealer?.start();
        await options.signalContinuation?.start();
      } catch (error) {
        await options.signalContinuation?.stop().catch(() => undefined);
        await options.merkleSealer?.stop().catch(() => undefined);
        await options.maintenance?.stop().catch(() => undefined);
        await scheduler.stop();
        scheduler = undefined;
        throw error;
      }
      coordinator.running = true;
    },
    async stop() {
      coordinator.running = false;
      try {
        await options.signalContinuation?.stop();
        await options.merkleSealer?.stop();
        await options.maintenance?.stop();
      } finally {
        await scheduler?.stop();
      }
      scheduler = undefined;
    },
  };
  return coordinator;
}

export { publishPendingOutbox } from './publish.js';
export { createFakeProviderAdapter, type ActionProviderAdapter } from './provider.js';
export { createProviderRegistry, type ProviderRegistry } from './provider-registry.js';
export { runProjectionRebuild, type ProjectionRebuildRequest } from './rebuild.js';
export {
  purgeDeletingTenants,
  TENANT_PURGE_TELEMETRY,
  type TenantPurgeDependencies,
  type TenantPurgeJobDeleter,
  type TenantPurgePhase,
  type TenantPurgeReceiptSigner,
  type TenantPurgeRunOptions,
  type TenantPurgeStep,
} from './tenant-purge.js';
export {
  createBoundedScheduler,
  DEFAULT_SCHEDULER_FAMILIES,
  type SchedulerFamily,
} from './scheduler/index.js';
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
