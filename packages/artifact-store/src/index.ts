import type {
  ApiArtifactTransferPort,
  CoordinatorArtifactRetentionPort,
} from '@agentdb/application';
export interface ArtifactStoreAdapterFactories {
  createApiTransfer(): ApiArtifactTransferPort;
  createCoordinatorRetention(): CoordinatorArtifactRetentionPort;
}
export function defineArtifactStoreAdapterFactories(
  factories: ArtifactStoreAdapterFactories,
): ArtifactStoreAdapterFactories {
  return factories;
}
