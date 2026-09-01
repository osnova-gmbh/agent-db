import type {
  CoordinatorArtifactRetentionPort,
  CoordinatorCommandPort,
  CoordinatorQueuePort,
  TelemetryPort,
} from '@agentdb/application';
import {
  COORDINATOR_CORE_ROLE,
  COORDINATOR_QUEUE_ROLE,
  bootRuntimeServiceShell,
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
  return bootRuntimeServiceShell(COORDINATOR_SERVICE_KIND, options);
}
