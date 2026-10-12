import { describe, expect, it } from 'vitest';
import {
  assertValidDeploymentConfig,
  composeApi,
  composeCoordinator,
  composeMigrator,
  composeVerifier,
  loadDeploymentConfig,
  redactDeploymentConfig,
} from '@agentdb/deployment';

function validEnv(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return {
    AGENTDB_DEPLOYMENT_MODE: 'test',
    AGENTDB_PG_HOST: '127.0.0.1',
    POSTGRES_HOST_PORT: '55432',
    POSTGRES_DB: 'agentdb',
    AGENTDB_API_PRODUCT_PORT: '18080',
    AGENTDB_API_PROBE_PORT: '18081',
    AGENTDB_COORDINATOR_PRODUCT_PORT: '18082',
    AGENTDB_COORDINATOR_PROBE_PORT: '18083',
    AGENTDB_OIDC_ISSUER: 'https://idp.example',
    AGENTDB_OIDC_AUDIENCE: 'agentdb-api',
    AGENTDB_OIDC_ALGORITHMS: 'RS256',
    AGENTDB_OIDC_JWKS_URI: 'https://idp.example/.well-known/jwks.json',
    AGENTDB_OIDC_CLOCK_SKEW_SECONDS: '30',
    AGENTDB_WORKER_CREDENTIAL: 'worker-secret',
    AGENTDB_PROVIDER_CALLBACK_SECRET: 'callback-secret',
    AGENTDB_PROVIDER_CALLBACK_REPLAY_WINDOW_SECONDS: '300',
    AGENTDB_OBJECT_STORE_ENDPOINT: 'http://127.0.0.1:9000',
    AGENTDB_OBJECT_STORE_BUCKET: 'agentdb-artifacts',
    AGENTDB_OBJECT_STORE_REGION: 'us-east-1',
    AGENTDB_OBJECT_STORE_ACCESS_KEY: 'access-key',
    AGENTDB_OBJECT_STORE_SECRET_KEY: 'secret-key',
    AGENTDB_PASSWORD_agentdb_api: 'api-core',
    AGENTDB_PASSWORD_agentdb_queue_api: 'api-queue',
    AGENTDB_PASSWORD_agentdb_coordinator: 'coord-core',
    AGENTDB_PASSWORD_agentdb_queue_coordinator: 'coord-queue',
    AGENTDB_PASSWORD_agentdb_migrator: 'migrator',
    AGENTDB_PASSWORD_agentdb_queue_migrator: 'queue-migrator',
    AGENTDB_TELEMETRY_EXPORTER: 'none',
    AGENTDB_RECOVERY_MODE: 'active',
    ...overrides,
  };
}

describe('deployment configuration loader', () => {
  it('loads a valid test-mode configuration', () => {
    const loaded = loadDeploymentConfig({ env: validEnv() });
    expect(loaded.diagnostics).toEqual([]);
    const config = assertValidDeploymentConfig(loaded);
    expect(config.mode).toBe('test');
    expect(config.api.productPort).toBe(18080);
    expect(config.objectStore.bucket).toBe('agentdb-artifacts');
    expect(config.recoveryMode).toBe('active');
  });

  it('accepts only a valid explicit legacy worker pool UUID', () => {
    const poolId = '9468024c-9f4b-4844-9ad1-e32dffba9fef';
    const configured = loadDeploymentConfig({
      env: validEnv({ AGENTDB_LEGACY_WORKER_POOL_ID: poolId }),
      scope: 'api',
    });
    expect(configured.diagnostics).toEqual([]);
    expect(configured.config.workerAuth.legacyDefaultPoolId).toBe(poolId);
    const invalid = loadDeploymentConfig({
      env: validEnv({ AGENTDB_LEGACY_WORKER_POOL_ID: 'not-a-pool' }),
      scope: 'api',
    });
    expect(invalid.diagnostics).toContainEqual(
      expect.objectContaining({ path: 'workerAuth.legacyDefaultPoolId', code: 'invalid-uuid' }),
    );
    expect(invalid.config.workerAuth.legacyDefaultPoolId).toBeUndefined();
  });

  it('validates only the credentials required by the selected command', () => {
    const migratorEnv = validEnv({
      AGENTDB_PASSWORD_agentdb_api: undefined,
      AGENTDB_PASSWORD_agentdb_queue_api: undefined,
      AGENTDB_PASSWORD_agentdb_coordinator: undefined,
      AGENTDB_PASSWORD_agentdb_queue_coordinator: undefined,
      AGENTDB_WORKER_CREDENTIAL: undefined,
      AGENTDB_PROVIDER_CALLBACK_SECRET: undefined,
    });
    expect(loadDeploymentConfig({ env: migratorEnv, scope: 'migrate' }).diagnostics).toEqual([]);
    expect(loadDeploymentConfig({ env: migratorEnv }).diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'api.corePassword' }),
        expect.objectContaining({ path: 'coordinator.corePassword' }),
        expect.objectContaining({ path: 'workerAuth.credential' }),
        expect.objectContaining({ path: 'providerCallback.signingSecret' }),
      ]),
    );

    const apiEnv = validEnv({
      AGENTDB_PASSWORD_agentdb_coordinator: undefined,
      AGENTDB_PASSWORD_agentdb_queue_coordinator: undefined,
      AGENTDB_PASSWORD_agentdb_migrator: undefined,
      AGENTDB_PASSWORD_agentdb_queue_migrator: undefined,
    });
    expect(loadDeploymentConfig({ env: apiEnv, scope: 'api' }).diagnostics).toEqual([]);

    const coordinatorEnv = validEnv({
      AGENTDB_PASSWORD_agentdb_api: undefined,
      AGENTDB_PASSWORD_agentdb_queue_api: undefined,
      AGENTDB_PASSWORD_agentdb_migrator: undefined,
      AGENTDB_PASSWORD_agentdb_queue_migrator: undefined,
      AGENTDB_WORKER_CREDENTIAL: undefined,
      AGENTDB_PROVIDER_CALLBACK_SECRET: undefined,
    });
    expect(loadDeploymentConfig({ env: coordinatorEnv, scope: 'coordinator' }).diagnostics).toEqual(
      [],
    );
  });

  it('reports missing required values with redacted secret references only', () => {
    const loaded = loadDeploymentConfig({ env: { AGENTDB_DEPLOYMENT_MODE: 'production' } });
    expect(loaded.diagnostics.length).toBeGreaterThan(0);
    expect(loaded.diagnostics.some((issue) => issue.code === 'missing-required')).toBe(true);
    const redacted = redactDeploymentConfig(loaded.config);
    expect(JSON.stringify(redacted)).not.toMatch(/api-core|secret-key|worker-secret/);
    expect(redacted.api.corePassword.configured).toBe(false);
  });

  it('rejects test-only OIDC issuer configuration in production mode', () => {
    const loaded = loadDeploymentConfig({
      env: validEnv({
        AGENTDB_DEPLOYMENT_MODE: 'production',
        AGENTDB_OIDC_ISSUER: 'agentdb.local',
      }),
    });
    expect(loaded.diagnostics).toContainEqual(
      expect.objectContaining({
        path: 'oidc.issuer',
        code: 'test-identity-in-production',
      }),
    );
  });

  it('requires telemetry endpoint when exporter is enabled', () => {
    const loaded = loadDeploymentConfig({
      env: validEnv({
        AGENTDB_TELEMETRY_EXPORTER: 'otlp',
        AGENTDB_TELEMETRY_ENDPOINT: undefined,
      }),
    });
    expect(loaded.diagnostics).toContainEqual(
      expect.objectContaining({
        path: 'telemetry.endpoint',
        code: 'missing-required',
      }),
    );
  });
});

describe('deployment composition roots', () => {
  it('remain unconfigured without valid deployment config', () => {
    for (const composition of [
      composeApi(),
      composeCoordinator(),
      composeMigrator(),
      composeVerifier(),
    ]) {
      expect(composition.state).toBe('unconfigured');
      expect(composition.diagnostics.length).toBeGreaterThan(0);
    }
  });

  it('compose with valid config when wiring is available', () => {
    const config = assertValidDeploymentConfig(loadDeploymentConfig({ env: validEnv() }));
    expect(composeApi({ config }).state).toBe('configured');
    expect(composeCoordinator({ config }).state).toBe('configured');
    expect(composeMigrator({ config }).state).toBe('configured');
    expect(composeVerifier({ config }).state).toBe('configured');
  });
});
