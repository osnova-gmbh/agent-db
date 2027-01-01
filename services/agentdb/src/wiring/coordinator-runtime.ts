import { Pool } from 'pg';
import { configureActionProviders } from './action-providers.js';
import { createCoordinatorCommandPort } from '@agentdb/database';
import {
  createCoordinator,
  createFakeProviderAdapter,
  createProviderRegistry,
  DEFAULT_MAINTENANCE_SWEEP_BATCH_SIZE,
  DEFAULT_MAINTENANCE_SWEEP_INTERVAL_MS,
} from '@agentdb/coordinator';
import { createRuntimePools, createProbeServer } from '@agentdb/platform-runtime';
import { assertStorageEncryptionReady, type AgentDbDeploymentConfig } from '@agentdb/deployment';
import {
  artifactStoreReadinessCheck,
  buildArtifactStoreRuntime,
} from './artifact-store-runtime.js';
import { runtimeEnvFromConfig } from './env.js';
import { createPgMaintenanceSweepBackend } from './maintenance-sweep-backend.js';
import {
  buildServiceTelemetry,
  startServiceTelemetry,
  stopServiceTelemetry,
} from './telemetry-runtime.js';

export interface CoordinatorRuntimeHandle {
  start(): Promise<void>;
  stop(): Promise<void>;
}

function positiveInteger(raw: string | undefined, name: string, fallback: number): number {
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

/** Sweep cadence and batch size: AGENTDB_MAINTENANCE_SWEEP_{INTERVAL_MS,BATCH_SIZE}. */
export function maintenanceSweepSettings(env: NodeJS.ProcessEnv): {
  intervalMs: number;
  batchSize: number;
} {
  return {
    intervalMs: positiveInteger(
      env['AGENTDB_MAINTENANCE_SWEEP_INTERVAL_MS'],
      'AGENTDB_MAINTENANCE_SWEEP_INTERVAL_MS',
      DEFAULT_MAINTENANCE_SWEEP_INTERVAL_MS,
    ),
    batchSize: positiveInteger(
      env['AGENTDB_MAINTENANCE_SWEEP_BATCH_SIZE'],
      'AGENTDB_MAINTENANCE_SWEEP_BATCH_SIZE',
      DEFAULT_MAINTENANCE_SWEEP_BATCH_SIZE,
    ),
  };
}

export function buildCoordinatorRuntime(config: AgentDbDeploymentConfig): CoordinatorRuntimeHandle {
  const env = runtimeEnvFromConfig(config, process.env, 'coordinator');
  const sweepSettings = maintenanceSweepSettings(env);
  const telemetryRuntime = buildServiceTelemetry(config, 'agentdb-coordinator');
  const pools = createRuntimePools({ service: 'coordinator', env });
  const artifactStore = buildArtifactStoreRuntime(config, env);
  const artifacts = artifactStore.adapters;
  const retention = artifacts.createCoordinatorRetention();
  const providers = createProviderRegistry();
  if (config.mode === 'test') {
    providers.register('test', createFakeProviderAdapter());
  }
  let coordinator: ReturnType<typeof createCoordinator> | undefined;
  let probes: ReturnType<typeof createProbeServer> | undefined;
  return {
    async start() {
      // Refuse to schedule before anything connects unless storage is proven encrypted.
      assertStorageEncryptionReady(config);
      await startServiceTelemetry(telemetryRuntime);
      await pools.connect();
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
      const commands = createCoordinatorCommandPort(pools.core as Pool);
      await configureActionProviders(
        commands,
        providers,
        env['AGENTDB_ACTION_PROVIDERS_JSON'],
        config.mode === 'test',
      );
      coordinator = createCoordinator({
        commands,
        sweep: createPgMaintenanceSweepBackend(pools.core as Pool),
        sweepIntervalMs: sweepSettings.intervalMs,
        sweepBatchSize: sweepSettings.batchSize,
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
      await probes?.close().catch(() => undefined);
      await artifacts.close?.().catch(() => undefined);
      await pools.close().catch(() => undefined);
      await stopServiceTelemetry(telemetryRuntime).catch(() => undefined);
    },
  };
}
