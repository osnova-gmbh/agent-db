export type DeploymentMode = 'production' | 'test';

export type RecoveryMode = 'active' | 'freeze';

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
  readonly objectStore: ObjectStoreConfig;
  readonly telemetry: TelemetryConfig;
  readonly recoveryMode: RecoveryMode;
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
