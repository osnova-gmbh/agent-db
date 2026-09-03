import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  ApiArtifactTransferPort,
  CoordinatorArtifactRetentionPort,
} from '@agentdb/application';
import {
  createApiTransfer,
  createCoordinatorRetention,
  createLocalArtifactStore,
} from './local-store.js';

export interface ArtifactStoreAdapterFactories {
  createApiTransfer(): ApiArtifactTransferPort;
  createCoordinatorRetention(): CoordinatorArtifactRetentionPort;
}

export function defineArtifactStoreAdapterFactories(
  factories: ArtifactStoreAdapterFactories,
): ArtifactStoreAdapterFactories {
  return factories;
}

export function createArtifactStoreAdapters(
  root = join(tmpdir(), 'agentdb-artifacts'),
): ArtifactStoreAdapterFactories {
  const store = createLocalArtifactStore(root);
  return defineArtifactStoreAdapterFactories({
    createApiTransfer: () => createApiTransfer(store),
    createCoordinatorRetention: () => createCoordinatorRetention(store),
  });
}

export {
  createApiTransfer,
  createCoordinatorRetention,
  createLocalArtifactStore,
  type LocalArtifactStore,
} from './local-store.js';
