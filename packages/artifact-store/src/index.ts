import type {
  ApiArtifactTransferPort,
  CoordinatorArtifactRetentionPort,
} from '@agentdb/application';
import { ArtifactStoreError } from './errors.js';
import { assertObjectStoreConfig, configuredObjectStoreFromEnv } from './config.js';
import {
  createApiTransfer,
  createCoordinatorRetention,
  createLocalArtifactStore,
} from './local-store.js';
import { createS3ArtifactStore } from './s3-store.js';
import type { ObjectStoreConnectionConfig } from './types.js';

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

function adaptersFromStore(
  store: ReturnType<typeof createS3ArtifactStore>,
): ArtifactStoreAdapterFactories {
  return defineArtifactStoreAdapterFactories({
    createApiTransfer: () => createApiTransfer(store),
    createCoordinatorRetention: () => createCoordinatorRetention(store),
    ...(store.close ? { close: () => store.close!() } : {}),
  });
}

/** Production object-store adapters require explicit configured S3-compatible settings. */
export function createProductionArtifactStoreAdapters(
  objectStore: ObjectStoreConnectionConfig,
): ArtifactStoreAdapterFactories {
  assertObjectStoreConfig(objectStore);
  return adaptersFromStore(createS3ArtifactStore(objectStore));
}

/** Test/dev-only local filesystem adapters require an explicit root directory. */
export function createLocalArtifactStoreAdapters(root: string): ArtifactStoreAdapterFactories {
  const store = createLocalArtifactStore(root);
  return defineArtifactStoreAdapterFactories({
    createApiTransfer: () => createApiTransfer(store),
    createCoordinatorRetention: () => createCoordinatorRetention(store),
    ...(store.close ? { close: () => store.close!() } : {}),
  });
}

/** Loads configured object-store settings from process environment. */
export function createConfiguredArtifactStoreAdapters(
  env: NodeJS.ProcessEnv = process.env,
): ArtifactStoreAdapterFactories {
  return createProductionArtifactStoreAdapters(configuredObjectStoreFromEnv(env));
}

/**
 * Production factory alias. Never defaults to temporary directories; callers must
 * supply configured object-store settings or use createLocalArtifactStoreAdapters.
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
export { createS3ArtifactStore, ensureS3Bucket, type S3ArtifactStoreOptions } from './s3-store.js';
export { assertTenantId, deleteLocalTenantPrefix, tenantKeyPrefix } from './tenant-prefix.js';
export { assertObjectStoreConfig, configuredObjectStoreFromEnv } from './config.js';
export { ArtifactStoreError, wrapObjectStoreError } from './errors.js';
export {
  createObjectStoreReadinessProbe,
  type ObjectStoreReadinessProbe,
  type ObjectStoreReadinessResult,
} from './readiness.js';
export {
  DEFAULT_MAX_ARTIFACT_BYTES,
  type ArtifactStoreBackend,
  type LocalArtifactStore,
  type ObjectStoreConnectionConfig,
} from './types.js';
