import { Pool } from 'pg';
import { configureActionProviders } from './action-providers.js';
import {
  createCoordinatorActionQueue,
  createCoordinatorCommandPort,
  createCoordinatorTimerQueue,
} from '@agentdb/database';
import {
  createCoordinator,
  createFakeProviderAdapter,
  createProviderRegistry,
} from '@agentdb/coordinator';
import { createPgBossAdapters } from '@agentdb/queue-pgboss';
import { createRuntimePools, createProbeServer } from '@agentdb/platform-runtime';
import type { AgentDbDeploymentConfig } from '@agentdb/deployment';
import {
  artifactStoreReadinessCheck,
  buildArtifactStoreRuntime,
} from './artifact-store-runtime.js';
import { runtimeEnvFromConfig } from './env.js';
import { applyStartupRecoveryMode } from './recovery-startup.js';
import { requireQueueCutoverReadiness } from './queue-cutover-readiness.js';
import {
  buildServiceTelemetry,
  startServiceTelemetry,
  stopServiceTelemetry,
} from './telemetry-runtime.js';

export interface CoordinatorRuntimeHandle {
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function buildCoordinatorRuntime(config: AgentDbDeploymentConfig): CoordinatorRuntimeHandle {
  const env = runtimeEnvFromConfig(config, process.env, 'coordinator');
  const telemetryRuntime = buildServiceTelemetry(config, 'agentdb-coordinator');
  const pools = createRuntimePools({ service: 'coordinator', env });
  const artifactStore = buildArtifactStoreRuntime(config, env);
  const artifacts = artifactStore.adapters;
  const retention = artifacts.createCoordinatorRetention();
  const queue = createPgBossAdapters({
    host: config.core.host,
    port: config.core.port,
    database: config.core.database,
    user: config.coordinator.queueRole,
    password: env[config.coordinator.queuePassword.envVar] ?? '',
  });
  const transactionalQueue = queue.createTransactionalApiQueue();
  const providers = createProviderRegistry();
  if (config.mode === 'test') {
    providers.register('test', createFakeProviderAdapter());
  }
  let coordinator: ReturnType<typeof createCoordinator> | undefined;
  let probes: ReturnType<typeof createProbeServer> | undefined;
  return {
    async start() {
      await startServiceTelemetry(telemetryRuntime);
      await pools.connect();
      await applyStartupRecoveryMode(pools.core as Pool, config.recoveryMode);
      await requireQueueCutoverReadiness(pools.core as Pool, config.mode);
      await artifactStore.assertReady();
      // Removes interrupted uploads and deletions left by a previous process.
      await retention.reconcile();
      probes = createProbeServer({
        service: 'coordinator',
        pools,
        readinessChecks: [artifactStoreReadinessCheck(artifactStore.probe)],
        port: config.coordinator.probePort,
      });
      await probes.listen();
      const commands = createCoordinatorCommandPort(pools.core as Pool, {
        instanceId: `coordinator-${process.pid}`,
        queue: transactionalQueue,
      });
      await configureActionProviders(
        commands,
        providers,
        env['AGENTDB_ACTION_PROVIDERS_JSON'],
        config.mode === 'test',
      );
      coordinator = createCoordinator({
        commands,
        actionQueue: createCoordinatorActionQueue(pools.core as Pool, transactionalQueue),
        timerQueue: createCoordinatorTimerQueue(pools.core as Pool, transactionalQueue),
        queue: queue.createCoordinatorQueue(),
        maintenance: queue.createCoordinatorMaintenanceQueue(),
        artifacts: retention,
        telemetry: telemetryRuntime.telemetry,
        providers,
      });
      await coordinator.start();
      telemetryRuntime.logging.log({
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
      await artifacts.close?.().catch(() => undefined);
      await pools.close().catch(() => undefined);
      await stopServiceTelemetry(telemetryRuntime).catch(() => undefined);
    },
  };
}
