import { resolve } from 'node:path';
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
import {
  ArtifactStoreError,
  artifactStoreSettingsFromEnv,
  selectArtifactStoreBackend,
} from '../../packages/artifact-store/src/index.ts';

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
    AGENTDB_OIDC_ALGORITHMS: 'ML-DSA-65',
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

  it('defaults storage encryption by mode and redacts the key reference', () => {
    expect(loadDeploymentConfig({ env: validEnv() }).config.storageEncryption.mode).toBe(
      'disabled',
    );
    const production = loadDeploymentConfig({
      env: validEnv({ AGENTDB_DEPLOYMENT_MODE: 'production' }),
      scope: 'migrate',
    });
    expect(production.config.storageEncryption.mode).toBe('dm-crypt');
    expect(production.diagnostics).toContainEqual(
      expect.objectContaining({ path: 'storageEncryption.markerPath', code: 'missing-required' }),
    );
    const cmk = loadDeploymentConfig({
      env: validEnv({
        AGENTDB_DEPLOYMENT_MODE: 'production',
        AGENTDB_STORAGE_ENCRYPTION_MODE: 'managed-cloud-cmk',
        AGENTDB_STORAGE_CMK_KEY_REF: 'kms://example.com/keys/agentdb-data',
      }),
    });
    expect(cmk.diagnostics.filter((issue) => issue.path.startsWith('storageEncryption'))).toEqual(
      [],
    );
    expect(cmk.config.storageEncryption.cmkKeyRef).toBe('kms://example.com/keys/agentdb-data');
    expect(redactDeploymentConfig(cmk.config).storageEncryption.cmkKeyRef).toBe('[configured]');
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

  it('parses manifest optional extension profiles and rejects unknown ones', () => {
    expect(loadDeploymentConfig({ env: validEnv() }).config.extensionProfiles).toEqual([]);
    for (const scope of ['all', 'migrate', 'verify'] as const) {
      const enabled = loadDeploymentConfig({
        env: validEnv({
          AGENTDB_EXTENSION_PROFILES: 'derived/context-search, derived/context-search',
        }),
        scope,
      });
      expect(enabled.diagnostics).toEqual([]);
      expect(enabled.config.extensionProfiles).toEqual(['derived/context-search']);

      const invalid = loadDeploymentConfig({
        env: validEnv({ AGENTDB_EXTENSION_PROFILES: 'derived/context-search,pg_cron' }),
        scope,
      });
      expect(invalid.diagnostics).toContainEqual(
        expect.objectContaining({
          path: 'extensionProfiles',
          code: 'invalid-extension-profile',
        }),
      );
      expect(invalid.config.extensionProfiles).toEqual(['derived/context-search']);
    }
  });
});

describe('artifact store configuration', () => {
  const root = resolve('agentdb-artifact-root');
  const withoutObjectStore = {
    AGENTDB_OBJECT_STORE_ENDPOINT: undefined,
    AGENTDB_OBJECT_STORE_BUCKET: undefined,
    AGENTDB_OBJECT_STORE_REGION: undefined,
    AGENTDB_OBJECT_STORE_ACCESS_KEY: undefined,
    AGENTDB_OBJECT_STORE_SECRET_KEY: undefined,
  };

  it('keeps s3 for existing installs that configure only the object-store endpoint', () => {
    const loaded = loadDeploymentConfig({ env: validEnv() });
    expect(loaded.diagnostics).toEqual([]);
    expect(loaded.config.artifactStore).toEqual({ backend: 's3' });
  });

  it('accepts the filesystem backend without any object-store settings', () => {
    for (const scope of ['all', 'api', 'coordinator', 'migrate', 'verify'] as const) {
      const loaded = loadDeploymentConfig({
        env: validEnv({
          ...withoutObjectStore,
          AGENTDB_ARTIFACT_STORE: 'filesystem',
          AGENTDB_ARTIFACT_ROOT: root,
        }),
        scope,
      });
      expect(loaded.diagnostics).toEqual([]);
      expect(loaded.config.artifactStore).toEqual({ backend: 'filesystem', root });
    }
  });

  it('requires an absolute root for the filesystem backend and never defaults one', () => {
    for (const scope of ['api', 'coordinator', 'migrate', 'verify'] as const) {
      const missing = loadDeploymentConfig({
        env: validEnv({ ...withoutObjectStore, AGENTDB_ARTIFACT_STORE: 'filesystem' }),
        scope,
      });
      expect(missing.diagnostics).toEqual([
        expect.objectContaining({ path: 'artifactStore.root', code: 'missing-required' }),
      ]);
      expect(missing.config.artifactStore).toEqual({ backend: 'filesystem', root: '' });
    }
    const relative = loadDeploymentConfig({
      env: validEnv({
        ...withoutObjectStore,
        AGENTDB_ARTIFACT_STORE: 'filesystem',
        AGENTDB_ARTIFACT_ROOT: 'var/lib/agentdb/artifacts',
      }),
    });
    expect(relative.diagnostics).toEqual([
      expect.objectContaining({ path: 'artifactStore.root', code: 'invalid-artifact-root' }),
    ]);
  });

  it('rejects an unknown backend and a missing backend without an object-store endpoint', () => {
    const invalid = loadDeploymentConfig({ env: validEnv({ AGENTDB_ARTIFACT_STORE: 'minio' }) });
    expect(invalid.diagnostics).toEqual([
      expect.objectContaining({ path: 'artifactStore.backend', code: 'invalid-artifact-store' }),
    ]);
    const unset = loadDeploymentConfig({ env: validEnv(withoutObjectStore), scope: 'api' });
    expect(unset.diagnostics).toEqual([
      expect.objectContaining({ path: 'artifactStore.backend', code: 'missing-required' }),
    ]);
  });

  it('selects the backend exactly as the artifact store does', () => {
    const cases: Array<Record<string, string | undefined>> = [
      {},
      withoutObjectStore,
      { ...withoutObjectStore, AGENTDB_OBJECT_STORE_ENDPOINT: '   ' },
      { AGENTDB_ARTIFACT_STORE: ' S3 ' },
      { AGENTDB_ARTIFACT_STORE: 'minio' },
      { ...withoutObjectStore, AGENTDB_ARTIFACT_STORE: 'filesystem' },
      {
        ...withoutObjectStore,
        AGENTDB_ARTIFACT_STORE: ' Filesystem ',
        AGENTDB_ARTIFACT_ROOT: root,
      },
      { ...withoutObjectStore, AGENTDB_ARTIFACT_STORE: 'filesystem', AGENTDB_ARTIFACT_ROOT: '  ' },
      { ...withoutObjectStore, AGENTDB_ARTIFACT_STORE: 'filesystem', AGENTDB_ARTIFACT_ROOT: 'rel' },
    ];
    for (const overrides of cases) {
      const env = validEnv(overrides);
      const label = JSON.stringify(overrides);
      const selection = selectArtifactStoreBackend(env);
      const loaded = loadDeploymentConfig({ env });
      const artifactIssues = loaded.diagnostics.filter((issue) =>
        issue.path.startsWith('artifactStore.'),
      );
      expect(loaded.config.artifactStore.backend, label).toBe(selection.backend);
      expect(artifactIssues, label).toEqual(
        selection.issue
          ? [
              expect.objectContaining({
                path: `artifactStore.${selection.issue.field}`,
                code: selection.issue.code,
              }),
            ]
          : [],
      );
      let settingsBackend: string | undefined;
      try {
        settingsBackend = artifactStoreSettingsFromEnv(env).backend;
      } catch (error) {
        expect(error, label).toBeInstanceOf(ArtifactStoreError);
      }
      expect(settingsBackend, label).toBe(selection.issue ? undefined : selection.backend);
    }
  });

  it('keeps every object-store setting required for the s3 backend', () => {
    const loaded = loadDeploymentConfig({
      env: validEnv({ ...withoutObjectStore, AGENTDB_ARTIFACT_STORE: 's3' }),
      scope: 'coordinator',
    });
    expect(loaded.diagnostics.map((issue) => issue.path).sort()).toEqual([
      'objectStore.accessKey',
      'objectStore.bucket',
      'objectStore.endpoint',
      'objectStore.secretKey',
    ]);
  });

  it('redacts object-store secrets whichever backend is selected', () => {
    const loaded = loadDeploymentConfig({
      env: validEnv({ AGENTDB_ARTIFACT_STORE: 'filesystem', AGENTDB_ARTIFACT_ROOT: root }),
    });
    const redacted = JSON.stringify(redactDeploymentConfig(loaded.config));
    expect(redacted).not.toMatch(/access-key|secret-key/);
    expect(redacted).toContain('"backend":"filesystem"');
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
