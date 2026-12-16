import { Pool } from 'pg';
import type {
  ApiMessagingPort,
  ApiTransactionalQueuePort,
  MessageTracer,
} from '@agentdb/application';
import {
  createApiRequestUnitOfWork,
  createApiQueueDelivery,
  createApiActionReview,
  createApiMailboxQueue,
  createApiInvoiceReviewQueue,
  createPrincipalMembershipDirectory,
  createAttemptCredentialVerifier,
  createProviderDispatchCredentialVerifier,
} from '@agentdb/database';
import { createApi } from '@agentdb/api';
import { createPgBossAdapters } from '@agentdb/queue-pgboss';
import { createRuntimePools, createProbeServer } from '@agentdb/platform-runtime';
import type { AgentDbDeploymentConfig } from '@agentdb/deployment';
import {
  createProductionAuthAdapters,
  createTestRequestAuthenticator,
  type PlatformAdminBinding,
} from '@agentdb/deployment/auth';
import {
  artifactStoreReadinessCheck,
  buildArtifactStoreRuntime,
} from './artifact-store-runtime.js';
import { runtimeEnvFromConfig } from './env.js';
import { applyStartupRecoveryMode, readDispatchFrozenFromDb } from './recovery-startup.js';
import {
  buildServiceTelemetry,
  startServiceTelemetry,
  stopServiceTelemetry,
} from './telemetry-runtime.js';

function readEnv(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export interface ApiRuntimeHandle {
  start(): Promise<void>;
  stop(): Promise<void>;
}

function parseTestIdentityMappings(raw: string | undefined) {
  const mappings = new Map<string, { issuer: string; subject: string }>();
  if (!raw) return mappings;
  for (const entry of raw.split(',')) {
    const firstSeparator = entry.indexOf(':');
    const lastSeparator = entry.lastIndexOf(':');
    if (firstSeparator <= 0 || lastSeparator <= firstSeparator) continue;
    const token = entry.slice(0, firstSeparator).trim();
    const issuer = entry.slice(firstSeparator + 1, lastSeparator).trim();
    const subject = entry.slice(lastSeparator + 1).trim();
    if (token && issuer && subject) mappings.set(token, { issuer, subject });
  }
  return mappings;
}

function localInvoiceReviewMapping(config: AgentDbDeploymentConfig, env: NodeJS.ProcessEnv) {
  const raw = readEnv(env, 'AGENTDB_LOCAL_INVOICE_REVIEW_IDENTITY_TOKEN');
  if (!raw) return undefined;
  const mappings = parseTestIdentityMappings(raw);
  const [entry] = mappings;
  if (
    config.mode !== 'test' ||
    !entry ||
    mappings.size !== 1 ||
    raw.includes(',') ||
    !/^[A-Za-z0-9_-]{64}$/.test(entry[0])
  ) {
    throw new Error('Invalid dedicated local invoice review credential configuration.');
  }
  return { token: entry[0], ...entry[1] };
}

function platformAdminBinding(env: NodeJS.ProcessEnv): PlatformAdminBinding | undefined {
  const issuer = readEnv(env, 'AGENTDB_PLATFORM_ADMIN_ISSUER');
  const subject = readEnv(env, 'AGENTDB_PLATFORM_ADMIN_SUBJECT');
  if (!issuer || !subject) return undefined;
  return { issuer, subject };
}

export function buildApiRuntime(
  config: AgentDbDeploymentConfig,
  options: {
    messagingFactory?: (pool: Pool, queue: ApiTransactionalQueuePort) => ApiMessagingPort;
    messageTracer?: MessageTracer;
  } = {},
): ApiRuntimeHandle {
  const env = runtimeEnvFromConfig(config, process.env, 'api');
  const telemetryRuntime = buildServiceTelemetry(config, 'agentdb-api');
  const pools = createRuntimePools({ service: 'api', env });
  const queueAdapters = createPgBossAdapters({
    host: config.core.host,
    port: config.core.port,
    database: config.core.database,
    user: config.api.queueRole,
    password: env[config.api.queuePassword.envVar] ?? '',
  });
  const queue = queueAdapters.createTransactionalApiQueue();
  const directory = createPrincipalMembershipDirectory(
    pools.core as Pool,
    telemetryRuntime.telemetry,
  );
  const workerPrincipalId =
    readEnv(env, 'AGENTDB_WORKER_PRINCIPAL_ID') ?? '44444444-4444-4444-4444-444444444444';
  const providerCallbackPrincipalId =
    readEnv(env, 'AGENTDB_PROVIDER_CALLBACK_PRINCIPAL_ID') ??
    '11111111-1111-1111-1111-111111111111';
  const testMappings = parseTestIdentityMappings(readEnv(env, 'AGENTDB_TEST_IDENTITY_TOKENS'));
  const localInvoiceReview = localInvoiceReviewMapping(config, env);
  if (localInvoiceReview && testMappings.size === 0) {
    throw new Error(
      'The local invoice review credential requires the configured test identity map.',
    );
  }
  const adminBinding = platformAdminBinding(env);
  const productionAuth = createProductionAuthAdapters({
    config,
    env,
    directory,
    workerPrincipalId,
    ...(adminBinding ? { platformAdminBinding: adminBinding } : {}),
  });
  const requestAuthentication =
    config.mode === 'test' && testMappings.size > 0
      ? createTestRequestAuthenticator({
          directory,
          mappings: testMappings,
          ...(localInvoiceReview ? { localInvoiceReview } : {}),
          ...(adminBinding ? { platformAdminBinding: adminBinding } : {}),
        })
      : productionAuth.requestAuthentication;
  const auth = {
    requestAuthentication,
    poolWorkerCredential: productionAuth.poolWorkerCredential,
    attemptCredential: createAttemptCredentialVerifier(pools.core as Pool),
    providerDispatchCredential: createProviderDispatchCredentialVerifier(pools.core as Pool),
    providerCallbackVerification: productionAuth.providerCallbackVerification,
    providerCallbackPrincipalId,
  };
  const artifactStore = buildArtifactStoreRuntime(config, env);
  const artifacts = artifactStore.adapters;
  let apiServer: ReturnType<typeof createApi> | undefined;
  let probes: ReturnType<typeof createProbeServer> | undefined;
  return {
    async start() {
      await startServiceTelemetry(telemetryRuntime);
      await pools.connect();
      await queue.start();
      await applyStartupRecoveryMode(pools.core as Pool, config.recoveryMode);
      await artifactStore.assertReady();
      probes = createProbeServer({
        service: 'api',
        pools,
        readinessChecks: [artifactStoreReadinessCheck(artifactStore.probe)],
        port: config.api.probePort,
      });
      await probes.listen();
      apiServer = createApi({
        ...(options.messagingFactory
          ? { messaging: options.messagingFactory(pools.queue as Pool, queue) }
          : {}),
        ...(options.messageTracer ? { messageTracer: options.messageTracer } : {}),
        unitOfWork: createApiRequestUnitOfWork(pools.core as Pool, {
          fenceQueueAttempts: true,
          queue,
          telemetry: telemetryRuntime.telemetry,
        }),
        queueDelivery: createApiQueueDelivery(
          pools.queue as Pool,
          queue,
          () => config.workerAuth.legacyDefaultPoolId,
        ),
        actionReview: createApiActionReview(pools.queue as Pool, queue),
        mailboxQueue: createApiMailboxQueue(pools.queue as Pool, queue),
        invoiceReviewQueue: createApiInvoiceReviewQueue(pools.queue as Pool, queue),
        artifacts: artifacts.createApiTransfer(),
        telemetry: telemetryRuntime.telemetry,
        auth,
        adminPort: config.api.productPort,
        host: readEnv(env, 'AGENTDB_API_HOST') ?? '0.0.0.0',
        logging: telemetryRuntime.logging,
        readiness: async () => {
          const ready = productionAuth.readiness();
          if (!ready.worker.configured || !ready.providerCallback.configured) {
            throw new Error('auth readiness failed');
          }
          const probe = await artifactStore.probe.check();
          if (!probe.ready) throw new Error(probe.detail ?? 'artifact store unavailable');
          return { dispatchFrozen: await readDispatchFrozenFromDb(pools.core as Pool) };
        },
      });
      await apiServer.listen();
      telemetryRuntime.logging.log({
        level: 'info',
        message: 'api started',
        service: 'agentdb-api',
        operation: 'api.start',
        outcome: 'success',
      });
    },
    async stop() {
      await apiServer?.close().catch(() => undefined);
      await probes?.close().catch(() => undefined);
      await artifacts.close?.().catch(() => undefined);
      await pools.close().catch(() => undefined);
      await queueAdapters.stop().catch(() => undefined);
      await stopServiceTelemetry(telemetryRuntime).catch(() => undefined);
    },
  };
}
