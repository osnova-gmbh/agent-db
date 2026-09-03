import { Pool } from 'pg';
import type { StructuredLoggingPort } from '@agentdb/application';
import {
  createProductionArtifactStoreAdapters,
  createObjectStoreReadinessProbe,
} from '@agentdb/artifact-store';
import { createCoordinatorCommandPort } from '@agentdb/database';
import {
  createCoordinator,
  createFakeProviderAdapter,
  createProviderRegistry,
} from '@agentdb/coordinator';
import { createMemoryTelemetry, createStructuredLogger } from '@agentdb/observability';
import { createPgBossAdapters } from '@agentdb/queue-pgboss';
import { createRuntimePools, createProbeServer } from '@agentdb/platform-runtime';
import type { AgentDbDeploymentConfig } from '@agentdb/deployment';
import { runtimeEnvFromConfig } from './env.js';

export interface CoordinatorRuntimeHandle {
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function buildCoordinatorRuntime(
  config: AgentDbDeploymentConfig,
  logging?: StructuredLoggingPort,
): CoordinatorRuntimeHandle {
  const env = runtimeEnvFromConfig(config);
  const pools = createRuntimePools({ service: 'coordinator', env });
  const storeConfig = {
    endpoint: config.objectStore.endpoint,
    bucket: config.objectStore.bucket,
    region: config.objectStore.region,
    accessKeyId: env[config.objectStore.accessKey.envVar] ?? '',
    secretAccessKey: env[config.objectStore.secretKey.envVar] ?? '',
    forcePathStyle: true,
  };
  const artifacts = createProductionArtifactStoreAdapters(storeConfig);
  const objectStoreProbe = createObjectStoreReadinessProbe(storeConfig);
  const queue = createPgBossAdapters({
    host: config.core.host,
    port: config.core.port,
    database: config.core.database,
    user: config.coordinator.queueRole,
    password: env[config.coordinator.queuePassword.envVar] ?? '',
  });
  const structuredLog =
    logging ?? createStructuredLogger({ service: 'agentdb-coordinator', version: '0.1.0' });
  const telemetry = createMemoryTelemetry();
  const providers = createProviderRegistry();
  if (config.mode === 'test') {
    providers.register('test', createFakeProviderAdapter());
  }
  let coordinator: ReturnType<typeof createCoordinator> | undefined;
  let probes: ReturnType<typeof createProbeServer> | undefined;
  return {
    async start() {
      await pools.connect();
      const storeReady = await objectStoreProbe.check();
      if (!storeReady.ready) throw new Error(storeReady.detail ?? 'object store unavailable');
      probes = createProbeServer({
        service: 'coordinator',
        pools,
        port: config.coordinator.probePort,
      });
      await probes.listen();
      coordinator = createCoordinator({
        commands: createCoordinatorCommandPort(pools.core as Pool),
        queue: queue.createCoordinatorQueue(),
        artifacts: artifacts.createCoordinatorRetention(),
        telemetry: telemetry.port,
        providers,
      });
      await coordinator.start();
      void structuredLog.log({
        level: 'info',
        message: 'coordinator started',
        service: 'agentdb-coordinator',
        operation: 'coordinator.start',
        outcome: 'success',
      });
    },
    async stop() {
      await coordinator?.stop().catch(() => undefined);
      await queue.stop().catch(() => undefined);
      await probes?.close().catch(() => undefined);
      await pools.close().catch(() => undefined);
    },
  };
}
