import { createPrivateKey, createPublicKey } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { configureActionProviders } from './action-providers.js';
import {
  createCoordinatorActionQueue,
  createCoordinatorCommandPort,
  createCoordinatorTimerQueue,
  createReceiptSigner,
  type ReceiptSigner,
  verifyReceipt,
} from '@agentdb/database';
import {
  createCoordinator,
  createFakeProviderAdapter,
  createProviderRegistry,
} from '@agentdb/coordinator';
import { createPgBossAdapters } from '@agentdb/queue-pgboss';
import { createRuntimePools, createProbeServer, pqPostgresTls } from '@agentdb/platform-runtime';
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
  const path = resolve(keyFile);
  // The private key must not be readable by group or others (POSIX modes only;
  // Windows has no such mode bits and relies on the file's ACL).
  if (process.platform !== 'win32' && ((await stat(path)).mode & 0o077) !== 0) {
    throw new Error(
      'AGENTDB_TENANT_PURGE_RECEIPT_KEY_FILE must not be readable by group or others (chmod 600)',
    );
  }
  const privateKey = createPrivateKey(await readFile(path, 'utf8'));
  const signer = createReceiptSigner({ kid, privateKey });
  // Every receipt is verified against the key's own public half before it is
  // stored, so the database only ever receives a receipt that verifies.
  const keys = new Map([[kid, createPublicKey(privateKey)]]);
  return {
    ...signer,
    sign: (fields) => verifyReceipt(signer.sign(fields), keys),
  };
}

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
  const pgTls = pqPostgresTls(env);
  const queue = createPgBossAdapters({
    ...(pgTls ? { ssl: pgTls } : {}),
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
        artifacts: retention,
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
