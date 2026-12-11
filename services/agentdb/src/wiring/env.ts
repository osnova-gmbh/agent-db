import type { AgentDbDeploymentConfig } from '@agentdb/deployment';

export type RuntimeServiceEnv = 'api' | 'coordinator';

function readEnv(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function secretValue(env: NodeJS.ProcessEnv, envVar: string): string {
  const value = readEnv(env, envVar);
  if (!value) {
    throw new Error(`missing required secret environment variable ${envVar}`);
  }
  return value;
}

function applyCommonRuntimeEnv(merged: NodeJS.ProcessEnv, config: AgentDbDeploymentConfig): void {
  merged['AGENTDB_DEPLOYMENT_MODE'] = config.mode;
  merged['AGENTDB_PG_HOST'] = config.core.host;
  merged['POSTGRES_HOST_PORT'] = String(config.core.port);
  merged['POSTGRES_DB'] = config.core.database;
  merged['AGENTDB_API_PRODUCT_PORT'] = String(config.api.productPort);
  merged['AGENTDB_API_PROBE_PORT'] = String(config.api.probePort);
  merged['AGENTDB_COORDINATOR_PRODUCT_PORT'] = String(config.coordinator.productPort);
  merged['AGENTDB_COORDINATOR_PROBE_PORT'] = String(config.coordinator.probePort);
  merged['AGENTDB_RECOVERY_MODE'] = config.recoveryMode;
  merged['AGENTDB_OIDC_ISSUER'] = config.oidc.issuer;
  merged['AGENTDB_OIDC_AUDIENCE'] = config.oidc.audiences.join(',');
  merged['AGENTDB_OIDC_ALGORITHMS'] = config.oidc.algorithms.join(',');
  merged['AGENTDB_OIDC_JWKS_URI'] = config.oidc.jwksUri;
  merged['AGENTDB_OIDC_CLOCK_SKEW_SECONDS'] = String(config.oidc.clockSkewSeconds);
  merged['AGENTDB_ARTIFACT_STORE'] = config.artifactStore.backend;
  if (config.artifactStore.backend === 'filesystem') {
    merged['AGENTDB_ARTIFACT_ROOT'] = config.artifactStore.root;
  } else {
    merged['AGENTDB_OBJECT_STORE_ENDPOINT'] = config.objectStore.endpoint;
    merged['AGENTDB_OBJECT_STORE_BUCKET'] = config.objectStore.bucket;
    merged['AGENTDB_OBJECT_STORE_REGION'] = config.objectStore.region;
  }
  merged['AGENTDB_TELEMETRY_EXPORTER'] = config.telemetry.exporter;
  if (config.telemetry.endpoint) {
    merged['AGENTDB_TELEMETRY_ENDPOINT'] = config.telemetry.endpoint;
  }
}

function applySecrets(
  merged: NodeJS.ProcessEnv,
  env: NodeJS.ProcessEnv,
  secrets: Array<[string, { envVar: string; configured: boolean }]>,
): void {
  for (const [key, reference] of secrets) {
    if (reference.configured) {
      merged[key] = secretValue(env, reference.envVar);
    }
  }
}

export function runtimeEnvFromConfig(
  config: AgentDbDeploymentConfig,
  env: NodeJS.ProcessEnv = process.env,
  service: RuntimeServiceEnv = 'api',
): NodeJS.ProcessEnv {
  const merged: NodeJS.ProcessEnv = { ...env };
  for (const key of [
    'POSTGRES_PASSWORD',
    'POSTGRES_USER',
    'AGENTDB_PASSWORD_agentdb_migrator',
    'AGENTDB_PASSWORD_agentdb_queue_migrator',
    'AGENTDB_PASSWORD_agentdb_api',
    'AGENTDB_PASSWORD_agentdb_queue_api',
    'AGENTDB_PASSWORD_agentdb_coordinator',
    'AGENTDB_PASSWORD_agentdb_queue_coordinator',
    'AGENTDB_WORKER_CREDENTIAL',
    'AGENTDB_PROVIDER_CALLBACK_SECRET',
    'AGENTDB_OBJECT_STORE_ACCESS_KEY',
    'AGENTDB_OBJECT_STORE_SECRET_KEY',
    'AGENTDB_ARTIFACT_STORE',
    'AGENTDB_ARTIFACT_ROOT',
    'AGENTDB_OBJECT_STORE_ENDPOINT',
    'AGENTDB_OBJECT_STORE_BUCKET',
    'AGENTDB_OBJECT_STORE_REGION',
  ]) {
    delete merged[key];
  }
  applyCommonRuntimeEnv(merged, config);
  // Object-store credentials reach the runtime only when the s3 backend is selected.
  const objectStoreSecrets: Array<[string, { envVar: string; configured: boolean }]> =
    config.artifactStore.backend === 's3'
      ? [
          ['AGENTDB_OBJECT_STORE_ACCESS_KEY', config.objectStore.accessKey],
          ['AGENTDB_OBJECT_STORE_SECRET_KEY', config.objectStore.secretKey],
        ]
      : [];
  if (service === 'api') {
    applySecrets(merged, env, [
      ['AGENTDB_PASSWORD_agentdb_api', config.api.corePassword],
      ['AGENTDB_PASSWORD_agentdb_queue_api', config.api.queuePassword],
      ['AGENTDB_WORKER_CREDENTIAL', config.workerAuth.credential],
      ['AGENTDB_PROVIDER_CALLBACK_SECRET', config.providerCallback.signingSecret],
      ...objectStoreSecrets,
    ]);
    return merged;
  }
  applySecrets(merged, env, [
    ['AGENTDB_PASSWORD_agentdb_coordinator', config.coordinator.corePassword],
    ['AGENTDB_PASSWORD_agentdb_queue_coordinator', config.coordinator.queuePassword],
    ...objectStoreSecrets,
  ]);
  return merged;
}
