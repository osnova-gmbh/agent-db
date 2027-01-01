import { selectArtifactStoreBackend } from '@agentdb/artifact-store';
import { isAbsolute, join } from 'node:path';
import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';
import {
  cmkKeyRefProblem,
  parseCsv,
  parseDeploymentMode,
  parsePort,
  parsePositiveInt,
  parseStorageEncryptionMode,
  parseTelemetryExporter,
  readEnv,
  rejectTestIdentityInProduction,
  requireEnv,
  secretReference,
} from './parse.js';
import { formatConfigDiagnostics, redactDeploymentConfig } from './redact.js';
import type {
  AgentDbDeploymentConfig,
  ArtifactStoreConfig,
  ConfigValidationIssue,
  DeploymentConfigScope,
  LoadedDeploymentConfig,
  StorageEncryptionConfig,
} from './types.js';

export interface LoadDeploymentConfigOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly scope?: DeploymentConfigScope;
}

const COMMON_SCOPE_PATHS = [
  'mode',
  'core',
  'artifactStore',
  'objectStore',
  'extensionProfiles',
  'storageEncryption',
] as const;
const SCOPE_PATHS: Record<Exclude<DeploymentConfigScope, 'all'>, readonly string[]> = {
  api: [...COMMON_SCOPE_PATHS, 'api', 'oidc', 'workerAuth', 'providerCallback', 'telemetry'],
  coordinator: [...COMMON_SCOPE_PATHS, 'queue', 'coordinator', 'telemetry'],
  migrate: [...COMMON_SCOPE_PATHS, 'queue', 'migrator'],
  verify: [...COMMON_SCOPE_PATHS, 'queue', 'migrator', 'verifier'],
};

function appliesToScope(issue: ConfigValidationIssue, scope: DeploymentConfigScope): boolean {
  if (scope === 'all') return true;
  return SCOPE_PATHS[scope].some(
    (path) => issue.path === path || issue.path.startsWith(`${path}.`),
  );
}

/**
 * Backend selection comes from the artifact store's own parser, so the deployment
 * config and the running store cannot disagree about it; this only adds the s3
 * connection requirements and turns its issue into a config diagnostic.
 */
function parseArtifactStore(
  env: NodeJS.ProcessEnv,
  issues: ConfigValidationIssue[],
): ArtifactStoreConfig {
  const selection = selectArtifactStoreBackend(env);
  if (selection.issue) {
    issues.push({
      path: `artifactStore.${selection.issue.field}`,
      code: selection.issue.code,
      message: selection.issue.message,
    });
  }
  if (selection.backend === 'filesystem') return { backend: 'filesystem', root: selection.root };
  if (!selection.issue) {
    requireEnv(env, 'AGENTDB_OBJECT_STORE_ENDPOINT', 'objectStore.endpoint', issues);
    requireEnv(env, 'AGENTDB_OBJECT_STORE_BUCKET', 'objectStore.bucket', issues);
  }
  return { backend: 's3' };
}

export const DEFAULT_STORAGE_ENCRYPTION_MARKER_NAME = '.cogit-unlock-marker.json';

/**
 * Storage encryption applies to every command: api, coordinator, migrate and
 * verify all touch data at rest. Production defaults to dm-crypt and refuses
 * `disabled`; test mode defaults to `disabled`.
 */
function parseStorageEncryption(
  env: NodeJS.ProcessEnv,
  deploymentMode: 'production' | 'test' | undefined,
  artifactStore: ArtifactStoreConfig,
  issues: ConfigValidationIssue[],
): StorageEncryptionConfig {
  const mode = parseStorageEncryptionMode(
    readEnv(env, 'AGENTDB_STORAGE_ENCRYPTION_MODE'),
    deploymentMode,
    'storageEncryption.mode',
    issues,
  );
  const checkPaths = parseCsv(readEnv(env, 'AGENTDB_STORAGE_ENCRYPTION_CHECK_PATHS'));
  for (const entry of checkPaths) {
    if (!isAbsolute(entry)) {
      issues.push({
        path: 'storageEncryption.checkPaths',
        code: 'invalid-path',
        message: `AGENTDB_STORAGE_ENCRYPTION_CHECK_PATHS entries must be absolute paths: ${entry}`,
      });
    }
  }
  const config: { -readonly [K in keyof StorageEncryptionConfig]: StorageEncryptionConfig[K] } = {
    mode,
    checkPaths,
  };
  if (mode === 'dm-crypt') {
    const rawMarker = readEnv(env, 'AGENTDB_STORAGE_ENCRYPTION_MARKER_PATH')?.trim();
    if (rawMarker) {
      if (!isAbsolute(rawMarker)) {
        issues.push({
          path: 'storageEncryption.markerPath',
          code: 'invalid-path',
          message: 'AGENTDB_STORAGE_ENCRYPTION_MARKER_PATH must be an absolute path',
        });
      }
      config.markerPath = rawMarker;
    } else if (artifactStore.backend === 'filesystem' && isAbsolute(artifactStore.root)) {
      config.markerPath = join(artifactStore.root, DEFAULT_STORAGE_ENCRYPTION_MARKER_NAME);
    } else if (artifactStore.backend === 's3') {
      issues.push({
        path: 'storageEncryption.markerPath',
        code: 'missing-required',
        message:
          'AGENTDB_STORAGE_ENCRYPTION_MARKER_PATH is required in dm-crypt mode with the s3 artifact store',
      });
    }
  }
  if (mode === 'managed-cloud-cmk') {
    const keyRef = readEnv(env, 'AGENTDB_STORAGE_CMK_KEY_REF');
    const problem = cmkKeyRefProblem(keyRef);
    if (problem) {
      issues.push({
        path: 'storageEncryption.cmkKeyRef',
        code: keyRef?.trim() ? 'invalid-value' : 'missing-required',
        message: `AGENTDB_STORAGE_CMK_KEY_REF ${problem} when AGENTDB_STORAGE_ENCRYPTION_MODE=managed-cloud-cmk`,
      });
    }
    if (keyRef?.trim()) config.cmkKeyRef = keyRef.trim();
  }
  return config;
}

function buildConfig(
  env: NodeJS.ProcessEnv,
  issues: ConfigValidationIssue[],
): AgentDbDeploymentConfig {
  const mode = parseDeploymentMode(readEnv(env, 'AGENTDB_DEPLOYMENT_MODE'), 'mode', issues);
  const host = readEnv(env, 'AGENTDB_PG_HOST') ?? '127.0.0.1';
  const port =
    parsePort(readEnv(env, 'POSTGRES_HOST_PORT') ?? '55432', 'core.port', issues) ?? 55432;
  const database = readEnv(env, 'POSTGRES_DB') ?? 'agentdb';

  const oidcIssuer = requireEnv(env, 'AGENTDB_OIDC_ISSUER', 'oidc.issuer', issues);
  rejectTestIdentityInProduction(mode, oidcIssuer, issues);
  const audiences = parseCsv(requireEnv(env, 'AGENTDB_OIDC_AUDIENCE', 'oidc.audiences', issues));
  if (audiences.length === 0) {
    issues.push({
      path: 'oidc.audiences',
      code: 'missing-required',
      message: 'AGENTDB_OIDC_AUDIENCE must contain at least one audience',
    });
  }
  const algorithms = parseCsv(
    requireEnv(env, 'AGENTDB_OIDC_ALGORITHMS', 'oidc.algorithms', issues),
  );
  if (algorithms.length === 0) {
    issues.push({
      path: 'oidc.algorithms',
      code: 'missing-required',
      message: 'AGENTDB_OIDC_ALGORITHMS must contain at least one algorithm',
    });
  }

  if (algorithms.some((algorithm) => algorithm !== 'ML-DSA-65' && algorithm !== 'ML-DSA-87')) {
    issues.push({
      path: 'oidc.algorithms',
      code: 'invalid-value',
      message: 'unsupported_algorithm: only ML-DSA-65 and ML-DSA-87 are accepted',
    });
  }

  const telemetryExporter = parseTelemetryExporter(
    readEnv(env, 'AGENTDB_TELEMETRY_EXPORTER'),
    'telemetry.exporter',
    issues,
  );
  const telemetryEndpoint = readEnv(env, 'AGENTDB_TELEMETRY_ENDPOINT');
  if (telemetryExporter && telemetryExporter !== 'none' && !telemetryEndpoint) {
    issues.push({
      path: 'telemetry.endpoint',
      code: 'missing-required',
      message: 'AGENTDB_TELEMETRY_ENDPOINT is required when telemetry exporter is enabled',
    });
  }

  const artifactStore = parseArtifactStore(env, issues);
  const storageEncryption = parseStorageEncryption(env, mode, artifactStore, issues);
  const allowedExtensionProfiles = new Set<string>(
    RELEASE_MANIFEST.postgres.extensions.optional.map((entry) => entry.profile),
  );
  const extensionProfiles: string[] = [];
  const seenExtensionProfiles = new Set<string>();
  for (const profile of parseCsv(readEnv(env, 'AGENTDB_EXTENSION_PROFILES'))) {
    if (!allowedExtensionProfiles.has(profile)) {
      issues.push({
        path: 'extensionProfiles',
        code: 'invalid-extension-profile',
        message: `unsupported extension profile ${profile}; allowed optional profiles: ${[...allowedExtensionProfiles].join(', ')}`,
      });
      continue;
    }
    if (!seenExtensionProfiles.has(profile)) {
      seenExtensionProfiles.add(profile);
      extensionProfiles.push(profile);
    }
  }
  const legacyDefaultPoolId = readEnv(env, 'AGENTDB_LEGACY_WORKER_POOL_ID');
  const validLegacyDefaultPoolId =
    legacyDefaultPoolId &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(legacyDefaultPoolId);
  if (legacyDefaultPoolId && !validLegacyDefaultPoolId) {
    issues.push({
      path: 'workerAuth.legacyDefaultPoolId',
      code: 'invalid-uuid',
      message: 'AGENTDB_LEGACY_WORKER_POOL_ID must be a UUID',
    });
  }

  return {
    mode: mode ?? 'production',
    core: {
      host,
      port,
      database,
      password: secretReference(env, 'AGENTDB_PASSWORD_agentdb_migrator'),
    },
    queue: {
      host,
      port,
      database,
      password: secretReference(env, 'AGENTDB_PASSWORD_agentdb_queue_migrator'),
    },
    api: {
      coreRole: 'agentdb_api',
      queueRole: 'agentdb_queue_api',
      productPort:
        parsePort(readEnv(env, 'AGENTDB_API_PRODUCT_PORT'), 'api.productPort', issues) ?? 0,
      probePort: parsePort(readEnv(env, 'AGENTDB_API_PROBE_PORT'), 'api.probePort', issues) ?? 0,
      corePassword: secretReference(env, 'AGENTDB_PASSWORD_agentdb_api'),
      queuePassword: secretReference(env, 'AGENTDB_PASSWORD_agentdb_queue_api'),
    },
    coordinator: {
      coreRole: 'agentdb_coordinator',
      queueRole: 'agentdb_queue_coordinator',
      productPort:
        parsePort(
          readEnv(env, 'AGENTDB_COORDINATOR_PRODUCT_PORT'),
          'coordinator.productPort',
          issues,
        ) ?? 0,
      probePort:
        parsePort(
          readEnv(env, 'AGENTDB_COORDINATOR_PROBE_PORT'),
          'coordinator.probePort',
          issues,
        ) ?? 0,
      corePassword: secretReference(env, 'AGENTDB_PASSWORD_agentdb_coordinator'),
      queuePassword: secretReference(env, 'AGENTDB_PASSWORD_agentdb_queue_coordinator'),
    },
    migrator: {
      role: 'agentdb_migrator',
      password: secretReference(env, 'AGENTDB_PASSWORD_agentdb_migrator'),
    },
    verifier: {
      role: 'agentdb_migrator',
      password: secretReference(env, 'AGENTDB_PASSWORD_agentdb_migrator'),
    },
    oidc: {
      issuer: oidcIssuer ?? '',
      audiences,
      algorithms,
      jwksUri: requireEnv(env, 'AGENTDB_OIDC_JWKS_URI', 'oidc.jwksUri', issues) ?? '',
      clockSkewSeconds:
        parsePositiveInt(
          readEnv(env, 'AGENTDB_OIDC_CLOCK_SKEW_SECONDS'),
          'oidc.clockSkewSeconds',
          issues,
        ) ?? 30,
    },
    workerAuth: {
      credential: secretReference(env, 'AGENTDB_WORKER_CREDENTIAL'),
      ...(validLegacyDefaultPoolId
        ? { legacyDefaultPoolId: legacyDefaultPoolId.toLowerCase() }
        : {}),
    },
    providerCallback: {
      signingSecret: secretReference(env, 'AGENTDB_PROVIDER_CALLBACK_SECRET'),
      replayWindowSeconds:
        parsePositiveInt(
          readEnv(env, 'AGENTDB_PROVIDER_CALLBACK_REPLAY_WINDOW_SECONDS'),
          'providerCallback.replayWindowSeconds',
          issues,
        ) ?? 300,
    },
    artifactStore,
    objectStore: {
      endpoint: readEnv(env, 'AGENTDB_OBJECT_STORE_ENDPOINT') ?? '',
      bucket: readEnv(env, 'AGENTDB_OBJECT_STORE_BUCKET') ?? '',
      region: readEnv(env, 'AGENTDB_OBJECT_STORE_REGION') ?? 'us-east-1',
      accessKey: secretReference(env, 'AGENTDB_OBJECT_STORE_ACCESS_KEY'),
      secretKey: secretReference(env, 'AGENTDB_OBJECT_STORE_SECRET_KEY'),
    },
    telemetry: {
      exporter: telemetryExporter ?? 'none',
      ...(telemetryEndpoint ? { endpoint: telemetryEndpoint } : {}),
    },
    storageEncryption,
    extensionProfiles,
  };
}

function validateRequiredSecrets(
  config: AgentDbDeploymentConfig,
  issues: ConfigValidationIssue[],
): void {
  const checks: Array<{ path: string; reference: { configured: boolean; envVar: string } }> = [
    { path: 'api.corePassword', reference: config.api.corePassword },
    { path: 'api.queuePassword', reference: config.api.queuePassword },
    { path: 'coordinator.corePassword', reference: config.coordinator.corePassword },
    { path: 'coordinator.queuePassword', reference: config.coordinator.queuePassword },
    { path: 'migrator.password', reference: config.migrator.password },
    { path: 'workerAuth.credential', reference: config.workerAuth.credential },
    { path: 'providerCallback.signingSecret', reference: config.providerCallback.signingSecret },
  ];
  const backendUnresolved = issues.some((issue) => issue.path === 'artifactStore.backend');
  if (config.artifactStore.backend === 's3' && !backendUnresolved) {
    checks.push(
      { path: 'objectStore.accessKey', reference: config.objectStore.accessKey },
      { path: 'objectStore.secretKey', reference: config.objectStore.secretKey },
    );
  }
  for (const check of checks) {
    if (!check.reference.configured) {
      issues.push({
        path: check.path,
        code: 'missing-required',
        message: `missing required secret environment variable ${check.reference.envVar}`,
      });
    }
  }
}

/** Loads and validates deployment configuration with redacted diagnostics on failure. */
export function loadDeploymentConfig(
  options: LoadDeploymentConfigOptions = {},
): LoadedDeploymentConfig {
  const env = options.env ?? process.env;
  const scope = options.scope ?? 'all';
  const issues: ConfigValidationIssue[] = [];
  const config = buildConfig(env, issues);
  validateRequiredSecrets(config, issues);
  if (config.api.productPort === 0) {
    issues.push({
      path: 'api.productPort',
      code: 'missing-required',
      message: 'AGENTDB_API_PRODUCT_PORT is required',
    });
  }
  if (config.api.probePort === 0) {
    issues.push({
      path: 'api.probePort',
      code: 'missing-required',
      message: 'AGENTDB_API_PROBE_PORT is required',
    });
  }
  if (config.coordinator.productPort === 0) {
    issues.push({
      path: 'coordinator.productPort',
      code: 'missing-required',
      message: 'AGENTDB_COORDINATOR_PRODUCT_PORT is required',
    });
  }
  if (config.coordinator.probePort === 0) {
    issues.push({
      path: 'coordinator.probePort',
      code: 'missing-required',
      message: 'AGENTDB_COORDINATOR_PROBE_PORT is required',
    });
  }
  const diagnostics = formatConfigDiagnostics(
    issues.filter((issue) => appliesToScope(issue, scope)),
  );
  if (diagnostics.length > 0) {
    void redactDeploymentConfig(config);
  }
  return { config, diagnostics };
}

export function assertValidDeploymentConfig(
  loaded: LoadedDeploymentConfig,
): AgentDbDeploymentConfig {
  if (loaded.diagnostics.length > 0) {
    const summary = loaded.diagnostics.map((issue) => `${issue.path}: ${issue.message}`).join('; ');
    throw new Error(`invalid deployment configuration: ${summary}`);
  }
  return loaded.config;
}

export { redactDeploymentConfig, formatConfigDiagnostics } from './redact.js';
export type {
  AgentDbDeploymentConfig,
  ArtifactStoreBackendKind,
  ArtifactStoreConfig,
  ConfigValidationIssue,
  DeploymentConfigScope,
  DeploymentMode,
  LoadedDeploymentConfig,
  StorageEncryptionConfig,
  StorageEncryptionMode,
} from './types.js';
