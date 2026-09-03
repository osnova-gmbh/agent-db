import type {
  ApiArtifactTransferPort,
  ApiQueuePort,
  ApiRequestUnitOfWorkPort,
  TelemetryPort,
} from '@agentdb/application';
import {
  API_CORE_ROLE,
  API_QUEUE_ROLE,
  createRuntimePools,
  createProbeServer,
  parseProbePort,
  runProcessShell,
  type RuntimeServiceKind,
} from '@agentdb/platform-runtime';
import { createAdminHttpServer, type CallerDirectory } from './http.js';

export const API_SERVICE_KIND: RuntimeServiceKind = 'api';
export const API_RUNTIME_ROLES = [API_CORE_ROLE, API_QUEUE_ROLE] as const;

export interface ApiFactoryOptions {
  unitOfWork: ApiRequestUnitOfWorkPort;
  queue: ApiQueuePort;
  artifacts: ApiArtifactTransferPort;
  telemetry: TelemetryPort;
  directory?: CallerDirectory;
  adminPort?: number;
}
export interface ApiServer {
  readonly kind: 'agentdb-api';
  readonly serving: false;
  listen(): Promise<void>;
  close(): Promise<void>;
  address(): string | undefined;
}
export function createApi(options: ApiFactoryOptions): ApiServer {
  const admin =
    options.directory !== undefined && options.adminPort !== undefined
      ? createAdminHttpServer({
          unitOfWork: options.unitOfWork,
          directory: options.directory,
          port: options.adminPort,
          artifacts: options.artifacts,
        })
      : undefined;
  return Object.freeze({
    kind: 'agentdb-api',
    serving: false,
    listen: () => admin?.listen() ?? Promise.resolve(),
    close: () => admin?.close() ?? Promise.resolve(),
    address: () => admin?.address(),
  });
}
export type { AgentDbError } from '@agentdb/contracts';
export {
  createAdminHttpServer,
  HttpCommandError,
  type CallerDirectory,
  type CallerIdentity,
} from './http.js';

export async function bootApiShell(options: { hold?: boolean } = {}): Promise<() => void> {
  const probePort = parseProbePort(process.env['AGENTDB_API_PROBE_PORT'], 'AGENTDB_API_PROBE_PORT');
  const pools = createRuntimePools({
    service: API_SERVICE_KIND,
    onError: () => {
      process.stderr.write('api database connection unavailable\n');
    },
  });
  const probes = createProbeServer({ service: API_SERVICE_KIND, pools, port: probePort });
  return runProcessShell({
    service: API_SERVICE_KIND,
    hold: options.hold ?? false,
    onStart: async () => {
      await pools.connect();
      await probes.listen();
    },
    onStop: async () => {
      const results = await Promise.allSettled([probes.close(), pools.close()]);
      if (results.some((result) => result.status === 'rejected')) {
        throw new Error('api shutdown failed');
      }
    },
  });
}
