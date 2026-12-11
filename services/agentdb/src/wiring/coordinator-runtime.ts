import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { configureActionProviders } from './action-providers.js';
import {
  createProductionArtifactStoreAdapters,
  createObjectStoreReadinessProbe,
} from '@agentdb/artifact-store';
import {
  createCoordinatorActionQueue,
  createCoordinatorCommandPort,
  createCoordinatorTimerQueue,
  createReceiptSigner,
  type ReceiptSigner,
} from '@agentdb/database';
import {
  createCoordinator,
  createFakeProviderAdapter,
  createProviderRegistry,
} from '@agentdb/coordinator';
import { createPgBossAdapters } from '@agentdb/queue-pgboss';
import { createRuntimePools, createProbeServer } from '@agentdb/platform-runtime';
import type { AgentDbDeploymentConfig } from '@agentdb/deployment';
import { runtimeEnvFromConfig } from './env.js';
import { applyStartupRecoveryMode } from './recovery-startup.js';
import { requireQueueCutoverReadiness } from './queue-cutover-readiness.js';
import {
  buildServiceTelemetry,
  startServiceTelemetry,
  stopServiceTelemetry,
} from './telemetry-runtime.js';

/**
 * Optional ML-DSA-65 signer for tenant deletion receipts, from
 * AGENTDB_TENANT_PURGE_RECEIPT_KID and AGENTDB_TENANT_PURGE_RECEIPT_KEY_FILE (PKCS#8 PEM).
 * Both or neither: without them the purge runner stops before `finishing` (fail closed).
 */
export async function loadTenantPurgeSigner(
  env: NodeJS.ProcessEnv,
): Promise<ReceiptSigner | undefined> {
  const kid = env['AGENTDB_TENANT_PURGE_RECEIPT_KID'] || undefined;
  const keyFile = env['AGENTDB_TENANT_PURGE_RECEIPT_KEY_FILE'] || undefined;
  if (!kid && !keyFile) return undefined;
  if (!kid || !keyFile) {
    throw new Error(
      'AGENTDB_TENANT_PURGE_RECEIPT_KID and AGENTDB_TENANT_PURGE_RECEIPT_KEY_FILE must be set together',
    );
  }
  return createReceiptSigner({ kid, privateKey: await readFile(resolve(keyFile), 'utf8') });
}

export interface CoordinatorRuntimeHandle {
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function buildCoordinatorRuntime(config: AgentDbDeploymentConfig): CoordinatorRuntimeHandle {
  const env = runtimeEnvFromConfig(config, process.env, 'coordinator');
  const telemetryRuntime = buildServiceTelemetry(config, 'agentdb-coordinator');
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
      const storeReady = await objectStoreProbe.check();
      if (!storeReady.ready) throw new Error(storeReady.detail ?? 'object store unavailable');
      probes = createProbeServer({
        service: 'coordinator',
        pools,
        port: config.coordinator.probePort,
      });
      await probes.listen();
      const tenantPurgeSigner = await loadTenantPurgeSigner(env);
      if (!tenantPurgeSigner) {
        telemetryRuntime.telemetry.record('tenant_purge.receipt_signer_missing', {
          phase: 'startup',
        });
        telemetryRuntime.logging.log({
          level: 'warn',
          message: 'tenant purge receipt signer not configured; purges stop before finishing',
          service: 'agentdb-coordinator',
          operation: 'tenant_purge.receipt_signer_missing',
          outcome: 'failure',
        });
      }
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
        artifacts: artifacts.createCoordinatorRetention(),
        telemetry: telemetryRuntime.telemetry,
        providers,
        ...(tenantPurgeSigner ? { tenantPurgeSigner } : {}),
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
