import type {
  CoordinatorArtifactRetentionPort,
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
import type { ActionProviderAdapter } from './provider.js';
import { dispatchPendingActions, reconcilePendingActions } from './actions.js';
import { reconcileQueueDispatches } from './reconcile.js';

export const COORDINATOR_SERVICE_KIND: RuntimeServiceKind = 'coordinator';
export const COORDINATOR_RUNTIME_ROLES = [COORDINATOR_CORE_ROLE, COORDINATOR_QUEUE_ROLE] as const;

export interface CoordinatorFactoryOptions {
  commands: CoordinatorCommandPort;
  queue: CoordinatorQueuePort;
  artifacts: CoordinatorArtifactRetentionPort;
  telemetry: TelemetryPort;
  provider?: ActionProviderAdapter;
}
export interface Coordinator {
  readonly kind: 'agentdb-coordinator';
  running: boolean;
  publishPending(): Promise<number>;
  dispatchPending(): Promise<number>;
  reconcilePending(): Promise<number>;
  reconcileQueue(): Promise<number>;
  cleanupOrphans(): Promise<number>;
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function createCoordinator(options: CoordinatorFactoryOptions): Coordinator {
  let timer: ReturnType<typeof setInterval> | undefined;
  const coordinator: Coordinator = {
    kind: 'agentdb-coordinator',
    running: false,
    publishPending: () => publishPendingOutbox(options.commands, options.queue),
    dispatchPending: () => dispatchPendingActions(options.commands, options.provider),
    reconcilePending: () => reconcilePendingActions(options.commands, options.provider),
    reconcileQueue: () => reconcileQueueDispatches(options.commands, options.queue),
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
      try {
        await options.queue.start();
        coordinator.running = true;
        timer = setInterval(() => {
          void publishPendingOutbox(options.commands, options.queue).catch(() => undefined);
        }, 1000);
      } catch (error) {
        throw new Error(error instanceof Error ? error.message : 'coordinator start failed');
      }
    },
    async stop() {
      if (timer) clearInterval(timer);
      coordinator.running = false;
    },
  };
  return coordinator;
}

export { publishPendingOutbox } from './publish.js';
export { createFakeProviderAdapter, type ActionProviderAdapter } from './provider.js';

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
