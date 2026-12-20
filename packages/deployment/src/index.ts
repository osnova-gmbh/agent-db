export {
  composeApi,
  type ApiComposition,
  type ComposeApiInput,
  type ConfiguredApiComposition,
} from './api.js';
export { initializeApplication, type ApplicationBinding } from './modules/initialize.js';
export {
  planModule,
  applyModule,
  inspectModules,
  type ApprovedModuleArtifact,
  type ModulePlan,
  type ModuleInstallResult,
} from './modules/install.js';
export {
  composeCoordinator,
  type ComposeCoordinatorInput,
  type ConfiguredCoordinatorComposition,
  type CoordinatorComposition,
} from './coordinator.js';
export {
  composeMigrator,
  type ComposeMigratorInput,
  type ConfiguredMigratorComposition,
  type MigratorComposition,
} from './migrate.js';
export {
  composeVerifier,
  verifyInstalledExtensions,
  type ComposeVerifierInput,
  type ConfiguredVerifierComposition,
  type ExtensionManifestEntry,
  type ExtensionManifestPolicy,
  type ExtensionVerificationCode,
  type ExtensionVerificationDiagnostic,
  type ExtensionVerificationInput,
  type ExtensionVerificationResult,
  type InstalledExtensionCatalogRow,
  type OptionalExtensionManifestEntry,
  type VerifierComposition,
} from './verify.js';
export {
  assertValidDeploymentConfig,
  formatConfigDiagnostics,
  loadDeploymentConfig,
  redactDeploymentConfig,
  type AgentDbDeploymentConfig,
  type ArtifactStoreBackendKind,
  type ArtifactStoreConfig,
  type ConfigValidationIssue,
  type DeploymentConfigScope,
  type DeploymentMode,
  type LoadedDeploymentConfig,
  type RecoveryMode,
} from './config/load.js';
export {
  artifactStoreSettingsFromConfig,
  assertArtifactStoreReady,
} from './wiring/artifact-store.js';
export {
  DOCKER_CLIENTGEN_PYTHON_CONTAINER,
  DOCKER_CLIENTGEN_TS_CONTAINER,
  DOCKER_DISPOSABLE_PROJECT_PREFIX,
  DOCKER_LABEL_KEYS,
  DOCKER_NAMING_FIXTURE,
  DOCKER_POSTGRES_DATABASE,
  DOCKER_STABLE_COMPOSE_PROJECT,
  DOCKER_STABLE_DATABASE_CONTAINER,
  createDockerResourceLabels,
  disposableComposeProjectName,
  type DockerLabelKey,
  type DockerResourceLabels,
} from './docker/naming.js';
export {
  type CompositionDiagnostic,
  type CompositionResult,
  type UnconfiguredComposition,
  unconfiguredComposition,
} from './composition.js';
export {
  AuthError,
  assertProductionRequestAuthentication,
  authenticationRequired,
  buildAuthReadinessSnapshot,
  createOidcRequestAuthenticator,
  createPoolWorkerCredentialVerifier,
  createProductionAuthAdapters,
  createProviderCallbackVerifier,
  createTestRequestAuthenticator,
  isTestOnlyRequestAuthenticator,
  permissionDenied,
  redactAuthMessage,
  type AuthReadinessSnapshot,
  type CreateProductionAuthAdaptersInput,
  type PlatformAdminBinding,
  type PrincipalMembershipDirectory,
  type ProductionAuthAdapters,
  type TestOnlyRequestAuthenticationPort,
} from './auth/index.js';

export { withMigratorClient } from '@agentdb/db-core';
