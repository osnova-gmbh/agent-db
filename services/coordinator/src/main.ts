import type {
  CoordinatorArtifactRetentionPort,
  CoordinatorCommandPort,
  CoordinatorQueuePort,
  TelemetryPort,
} from '@agentdb/application';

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
