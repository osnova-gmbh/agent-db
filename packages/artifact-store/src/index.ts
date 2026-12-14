import type {
  ApiArtifactTransferPort,
  CoordinatorArtifactRetentionPort,
} from '@agentdb/application';
import { ArtifactStoreError } from './errors.js';
import { assertObjectStoreConfig } from './config.js';
import {
  createApiTransfer,
  createCoordinatorRetention,
  createLocalArtifactStore,
} from './local-store.js';
import { createS3ArtifactStore } from './s3-store.js';
import {
  artifactStoreSettingsFromEnv,
  createArtifactStoreBackend,
  type ArtifactStoreSettings,
} from './settings.js';
import type { ArtifactStoreBackend, ObjectStoreConnectionConfig } from './types.js';

export interface ArtifactStoreAdapterFactories {
  createApiTransfer(): ApiArtifactTransferPort;
  createCoordinatorRetention(): CoordinatorArtifactRetentionPort;
  close?(): Promise<void>;
}

export function defineArtifactStoreAdapterFactories(
  factories: ArtifactStoreAdapterFactories,
): ArtifactStoreAdapterFactories {
  return factories;
}

function adaptersFromStore(store: ArtifactStoreBackend): ArtifactStoreAdapterFactories {
  return defineArtifactStoreAdapterFactories({
    createApiTransfer: () => createApiTransfer(store),
    createCoordinatorRetention: () => createCoordinatorRetention(store),
    ...(store.close ? { close: () => store.close!() } : {}),
  });
}

/** Adapters for the backend selected by explicit settings. */
export function createArtifactStoreAdaptersFromSettings(
  settings: ArtifactStoreSettings,
): ArtifactStoreAdapterFactories {
  return adaptersFromStore(createArtifactStoreBackend(settings));
}

/** S3-compatible adapters from explicit object-store settings. */
export function createProductionArtifactStoreAdapters(
  objectStore: ObjectStoreConnectionConfig,
): ArtifactStoreAdapterFactories {
  assertObjectStoreConfig(objectStore);
  return adaptersFromStore(createS3ArtifactStore(objectStore));
}

/** Filesystem adapters on an existing absolute root directory. */
export function createLocalArtifactStoreAdapters(root: string): ArtifactStoreAdapterFactories {
  return adaptersFromStore(createLocalArtifactStore(root));
}

/**
 * Selects the configured backend from the process environment
 * (AGENTDB_ARTIFACT_STORE, AGENTDB_ARTIFACT_ROOT, AGENTDB_OBJECT_STORE_*).
 */
export function createConfiguredArtifactStoreAdapters(
  env: NodeJS.ProcessEnv = process.env,
): ArtifactStoreAdapterFactories {
  return createArtifactStoreAdaptersFromSettings(artifactStoreSettingsFromEnv(env));
}

/**
 * S3-compatible factory alias. Never defaults to temporary directories; callers must
 * supply configured object-store settings.
 */
export function createArtifactStoreAdapters(
  objectStore: ObjectStoreConnectionConfig,
): ArtifactStoreAdapterFactories {
  if (!objectStore) {
    throw new ArtifactStoreError('invalid_config', 'configured object store is required');
  }
  return createProductionArtifactStoreAdapters(objectStore);
}

export {
  createApiTransfer,
  createCoordinatorRetention,
  createLocalArtifactStore,
} from './local-store.js';
export {
  DEFAULT_STALE_TEMP_AGE_MS,
  assertFilesystemArtifactRoot,
  createFilesystemArtifactStore,
} from './filesystem-store.js';
export { createS3ArtifactStore, ensureS3Bucket, type S3ArtifactStoreOptions } from './s3-store.js';
export { assertTenantId, deleteLocalTenantPrefix, tenantKeyPrefix } from './tenant-prefix.js';
export { assertObjectStoreConfig, configuredObjectStoreFromEnv } from './config.js';
export {
  artifactStoreSettingsFromEnv,
  createArtifactStoreBackend,
  createArtifactStoreReadinessProbe,
  selectArtifactStoreBackend,
  type ArtifactStoreBackendKind,
  type ArtifactStoreSelection,
  type ArtifactStoreSelectionIssue,
  type ArtifactStoreSettings,
} from './settings.js';
export { assertArtifactHandle, MAX_HANDLE_LENGTH } from './paths.js';
export { ArtifactStoreError, wrapObjectStoreError, type ArtifactStoreErrorCode } from './errors.js';
export {
  createFilesystemReadinessProbe,
  createObjectStoreReadinessProbe,
  type ObjectStoreReadinessProbe,
  type ObjectStoreReadinessResult,
} from './readiness.js';
export {
  DEFAULT_MAX_ARTIFACT_BYTES,
  type ArtifactDeleteClaim,
  type ArtifactDigest,
  type ArtifactExpectation,
  type ArtifactHead,
  type ArtifactListEntry,
  type ArtifactObjectMetadata,
  type ArtifactStoreBackend,
  type FilesystemArtifactStore,
  type FilesystemArtifactStoreOptions,
  type LocalArtifactStore,
  type ObjectStoreConnectionConfig,
} from './types.js';
