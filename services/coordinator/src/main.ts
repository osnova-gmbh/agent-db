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

export const COORDINATOR_SERVICE_KIND: RuntimeServiceKind = 'coordinator';
export const COORDINATOR_RUNTIME_ROLES = [COORDINATOR_CORE_ROLE, COORDINATOR_QUEUE_ROLE] as const;

export interface CoordinatorFactoryOptions {
  commands: CoordinatorCommandPort;
  queue: CoordinatorQueuePort;
  artifacts: CoordinatorArtifactRetentionPort;
  telemetry: TelemetryPort;
}
export interface Coordinator {
  readonly kind: 'agentdb-coordinator';
  readonly running: false;
}
/** Reusable coordinator factory placeholder; scheduling arrives in later tickets. */
export function createCoordinator(_options: CoordinatorFactoryOptions): Coordinator {
  void _options;
  return Object.freeze({ kind: 'agentdb-coordinator', running: false });
}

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
