export { composeApi } from './api.js';
export { composeCoordinator } from './coordinator.js';
export { composeMigrator } from './migrate.js';
export {
  composeVerifier,
  verifyInstalledExtensions,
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
