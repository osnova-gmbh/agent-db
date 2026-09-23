import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import type {
  CoordinatorArtifactRetentionPort,
  CoordinatorActionQueuePort,
  CoordinatorCommandPort,
  CoordinatorQueuePort,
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

export const COORDINATOR_SERVICE_KIND: RuntimeServiceKind = 'coordinator';
export const COORDINATOR_RUNTIME_ROLES = [COORDINATOR_CORE_ROLE, COORDINATOR_QUEUE_ROLE] as const;

export interface CoordinatorFactoryOptions {
  commands: CoordinatorCommandPort;
  actionQueue?: CoordinatorActionQueuePort;
  queue: CoordinatorQueuePort;
  artifacts: CoordinatorArtifactRetentionPort;
  telemetry: TelemetryPort;
  providers?: ProviderRegistry;
  instanceId?: string;
}
export interface Coordinator {
  readonly kind: 'agentdb-coordinator';
  running: boolean;
  publishPending(): Promise<number>;
  dispatchPending(): Promise<number>;
  reconcilePending(): Promise<number>;
  reconcileQueue(): Promise<number>;
  cleanupOrphans(): Promise<number>;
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
  const coordinator: Coordinator = {
    kind: 'agentdb-coordinator',
    running: false,
    publishPending: () =>
      publishPendingOutbox(options.commands, options.queue, options.telemetry, instanceId),
    dispatchPending: () => dispatchPendingActions(options.actionQueue, providers, options.telemetry),
    reconcilePending: () => reconcilePendingActions(options.actionQueue, providers, options.telemetry),
    reconcileQueue: () => reconcileQueueDispatches(options.commands, options.queue),
    rebuildProjection: (request) => runProjectionRebuild(options.commands, instanceId, request),
    runSchedulerFamily: (family) => scheduler?.runOnce(family) ?? Promise.resolve(0),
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
      scheduler = createBoundedScheduler({
        instanceId,
        commands: options.commands,
        ...(options.actionQueue ? { actionQueue: options.actionQueue } : {}),
        queue: options.queue,
        artifacts: options.artifacts,
        providers,
        telemetry: options.telemetry,
      });
      await scheduler.start();
      coordinator.running = true;
    },
    async stop() {
      coordinator.running = false;
      await scheduler?.stop();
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
  createBoundedScheduler,
  DEFAULT_SCHEDULER_FAMILIES,
  type SchedulerFamily,
} from './scheduler/index.js';
export {
  mapRecoverability,
  RECOVERABILITY_CONTROLLER_VERSION,
  type RecoverabilityControllerAction,
  type SignalRecoverability,
} from './scheduler/recoverability.js';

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
