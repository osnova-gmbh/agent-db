import type {
  ApiArtifactTransferPort,
  ApiQueuePort,
  ApiRequestUnitOfWorkPort,
  TelemetryPort,
} from '@agentdb/application';
export interface ApiFactoryOptions {
  unitOfWork: ApiRequestUnitOfWorkPort;
  queue: ApiQueuePort;
  artifacts: ApiArtifactTransferPort;
  telemetry: TelemetryPort;
}
export interface ApiServer {
  readonly kind: 'agentdb-api';
  readonly serving: false;
}
/** Reusable server factory placeholder; HTTP routing arrives in a later ticket. */
export function createApi(_options: ApiFactoryOptions): ApiServer {
  void _options;
  return Object.freeze({ kind: 'agentdb-api', serving: false });
}
export type { AgentDbError } from '@agentdb/contracts';
