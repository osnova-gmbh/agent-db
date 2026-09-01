import type {
  ApiArtifactTransferPort,
  ApiQueuePort,
  ApiRequestUnitOfWorkPort,
  TelemetryPort,
} from '@agentdb/application';
import {
  API_CORE_ROLE,
  API_QUEUE_ROLE,
  bootRuntimeServiceShell,
  type RuntimeServiceKind,
} from '@agentdb/platform-runtime';

export const API_SERVICE_KIND: RuntimeServiceKind = 'api';
export const API_RUNTIME_ROLES = [API_CORE_ROLE, API_QUEUE_ROLE] as const;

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

export async function bootApiShell(options: { hold?: boolean } = {}): Promise<() => void> {
  return bootRuntimeServiceShell(API_SERVICE_KIND, options);
}
