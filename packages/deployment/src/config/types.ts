export type DeploymentMode = 'production' | 'test';

export type TelemetryExporterKind = 'none' | 'otlp' | 'prometheus';

export type DeploymentConfigScope = 'all' | 'api' | 'coordinator' | 'migrate' | 'verify';

/** Secret values remain in environment variables; config stores references only. */
export interface SecretReference {
  readonly envVar: string;
  readonly configured: boolean;
}

export interface DatabaseConnectionConfig {
  readonly host: string;
  readonly port: number;
  readonly database: string;
  readonly password: SecretReference;
}

export interface ApiServiceConfig {
  readonly coreRole: 'agentdb_api';
  readonly queueRole: 'agentdb_queue_api';
  readonly productPort: number;
  readonly probePort: number;
  readonly corePassword: SecretReference;
  readonly queuePassword: SecretReference;
}

export interface CoordinatorServiceConfig {
  readonly coreRole: 'agentdb_coordinator';
  readonly queueRole: 'agentdb_queue_coordinator';
  readonly productPort: number;
  readonly probePort: number;
  readonly corePassword: SecretReference;
  readonly queuePassword: SecretReference;
}

export interface MigratorServiceConfig {
  readonly role: 'agentdb_migrator';
  readonly password: SecretReference;
}

export interface VerifierServiceConfig {
  readonly role: 'agentdb_migrator';
  readonly password: SecretReference;
}

export interface OidcPolicyConfig {
  readonly issuer: string;
  readonly audiences: readonly string[];
  readonly algorithms: readonly string[];
  readonly jwksUri: string;
  readonly clockSkewSeconds: number;
}

export interface WorkerAuthConfig {
  readonly credential: SecretReference;
  readonly legacyDefaultPoolId?: string;
}

export interface ProviderCallbackAuthConfig {
  readonly signingSecret: SecretReference;
  readonly replayWindowSeconds: number;
}

export interface ObjectStoreConfig {
  readonly endpoint: string;
  readonly bucket: string;
  readonly region: string;
  readonly accessKey: SecretReference;
  readonly secretKey: SecretReference;
}

export type ArtifactStoreBackendKind = 'filesystem' | 's3';

/**
 * Where artifact bodies live. The filesystem backend keeps them below an absolute
 * root directory; the s3 backend uses the S3-compatible settings in `objectStore`.
 */
export type ArtifactStoreConfig =
  | { readonly backend: 'filesystem'; readonly root: string }
  | { readonly backend: 's3' };

/**
 * How data at rest is proven encrypted before a production process starts.
 *
 * - `dm-crypt`: every checked data directory lives on a `/dev/mapper/*` mount and
 *   the unlock marker written by `cogit-unlock.service` proves this boot unlocked it.
 * - `managed-cloud-cmk`: the provider encrypts the volume with a customer-managed key
 *   named by `cmkKeyRef`.
 * - `disabled`: no proof; accepted only in test mode.
 */
export type StorageEncryptionMode = 'disabled' | 'dm-crypt' | 'managed-cloud-cmk';

export interface StorageEncryptionConfig {
  readonly mode: StorageEncryptionMode;
  /** Absolute path of the unlock marker; set in dm-crypt mode. */
  readonly markerPath?: string;
  /** Extra absolute data directories that must be on an encrypted mount. */
  readonly checkPaths: readonly string[];
  /** Customer-managed key reference; set in managed-cloud-cmk mode. */
  readonly cmkKeyRef?: string;
}

export interface TelemetryConfig {
  readonly exporter: TelemetryExporterKind;
  readonly endpoint?: string;
}

export interface AgentDbDeploymentConfig {
  readonly mode: DeploymentMode;
  readonly core: DatabaseConnectionConfig;
  readonly queue: DatabaseConnectionConfig;
  readonly api: ApiServiceConfig;
  readonly coordinator: CoordinatorServiceConfig;
  readonly migrator: MigratorServiceConfig;
  readonly verifier: VerifierServiceConfig;
  readonly oidc: OidcPolicyConfig;
  readonly workerAuth: WorkerAuthConfig;
  readonly providerCallback: ProviderCallbackAuthConfig;
  readonly artifactStore: ArtifactStoreConfig;
  /** S3-compatible settings; required and used only when `artifactStore.backend` is s3. */
  readonly objectStore: ObjectStoreConfig;
  readonly telemetry: TelemetryConfig;
  readonly storageEncryption: StorageEncryptionConfig;
  /** Optional PostgreSQL extension profiles explicitly enabled by deployment configuration. */
  readonly extensionProfiles: readonly string[];
}

export interface ConfigValidationIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export interface LoadedDeploymentConfig {
  readonly config: AgentDbDeploymentConfig;
  readonly diagnostics: readonly ConfigValidationIssue[];
}
