import type {
  ApiArtifactTransferPort,
  CoordinatorArtifactRetentionPort,
} from '@agentdb/application';
import { createFilesystemArtifactStore } from './filesystem-store.js';
import type { ArtifactStoreBackend, FilesystemArtifactStore } from './types.js';

/**
 * Filesystem artifact store on an existing absolute root directory. Kept as the
 * synchronous constructor used by callers that create the root themselves.
 */
export function createLocalArtifactStore(
  root: string,
  maxArtifactBytes?: number,
): FilesystemArtifactStore {
  return createFilesystemArtifactStore(
    root,
    maxArtifactBytes === undefined ? {} : { maxArtifactBytes },
  );
}

export function createApiTransfer(store: ArtifactStoreBackend): ApiArtifactTransferPort {
  return {
    capability: 'api-artifact-transfer',
    put: (body, metadata) => store.put(body, metadata),
    get: (handle, expected) => store.get(handle, expected),
    writeHandle: (handle, body, expected) => store.writeStream(handle, body, expected),
    verifyHandle: (handle, expected) => store.verify(handle, expected),
  };
}

export function createCoordinatorRetention(
  store: ArtifactStoreBackend,
): CoordinatorArtifactRetentionPort {
  return {
    capability: 'coordinator-artifact-retention',
    deleteClaimed: (input) => store.deleteClaimed(input),
    reconcile: () => store.reconcile(),
    ...(store.countTenantPrefix ? { countTenantPrefix: store.countTenantPrefix.bind(store) } : {}),
    deleteTenantPrefix: (tenantId) => store.deleteTenantPrefix(tenantId),
  };
}
