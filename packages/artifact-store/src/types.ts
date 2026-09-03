import type { ArtifactDescriptor } from '@agentdb/contracts';

export const DEFAULT_MAX_ARTIFACT_BYTES = 100 * 1024 * 1024;

export interface ObjectStoreConnectionConfig {
  readonly endpoint: string;
  readonly bucket: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly forcePathStyle: boolean;
  readonly maxArtifactBytes?: number;
}

export interface ArtifactStoreBackend {
  readonly root?: string;
  write(handle: string, bytes: Uint8Array): Promise<void>;
  read(handle: string): Promise<Uint8Array>;
  put(
    body: AsyncIterable<Uint8Array>,
    metadata: Omit<ArtifactDescriptor, 'handle'>,
  ): Promise<ArtifactDescriptor>;
  get(handle: string): Promise<AsyncIterable<Uint8Array>>;
  verify(handle: string, expected: { sha256: string; size: number }): Promise<void>;
  deleteClaimed(input: {
    handle: string;
    retentionClaimId: string;
    auditId: string;
  }): Promise<void>;
  reconcile(): Promise<void>;
}

export type LocalArtifactStore = ArtifactStoreBackend & { readonly root: string };
