export const DEFAULT_MAX_ARTIFACT_BYTES = 100 * 1024 * 1024;

export interface ArtifactObjectMetadata {
  readonly sha256: string;
  readonly size: number;
  readonly mediaType: string;
  readonly classification: string;
}

export interface ObjectStoreConnectionConfig {
  readonly endpoint: string;
  readonly bucket: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly forcePathStyle: boolean;
  readonly maxArtifactBytes?: number;
}

/** Exact content an artifact is expected to have. */
export interface ArtifactDigest {
  readonly sha256: string;
  readonly size: number;
}

/** Optional commitment checked while an artifact body is written. */
export interface ArtifactExpectation {
  readonly sha256?: string;
  readonly size?: number;
}

export interface ArtifactHead {
  readonly size: number;
  /** Recorded digest when the backend stores one alongside the body. */
  readonly sha256?: string;
}

export interface ArtifactListEntry {
  readonly handle: string;
  readonly size: number;
}

export interface ArtifactDeleteClaim {
  readonly handle: string;
  readonly retentionClaimId: string;
  readonly auditId: string;
  /** When given, the delete is refused with `fenced_delete` unless the content matches. */
  readonly expected?: ArtifactExpectation;
}

export interface ArtifactStoreBackend {
  readonly root?: string;
  write(handle: string, bytes: Uint8Array): Promise<void>;
  /** Streams a body to a handle, enforcing the configured maximum and the expectation. */
  writeStream(
    handle: string,
    body: AsyncIterable<Uint8Array>,
    expected?: ArtifactExpectation,
  ): Promise<ArtifactDigest>;
  read(handle: string): Promise<Uint8Array>;
  put(
    body: AsyncIterable<Uint8Array>,
    metadata: ArtifactObjectMetadata,
  ): Promise<ArtifactObjectMetadata & { readonly handle: string }>;
  /**
   * Opens a handle for streaming. `not_found` is raised by this call. With `expected`,
   * the stream fails with `size_mismatch` or `hash_mismatch` instead of yielding its
   * final chunk when the content differs.
   */
  get(handle: string, expected?: ArtifactDigest): Promise<AsyncIterable<Uint8Array>>;
  verify(handle: string, expected: ArtifactDigest): Promise<void>;
  head(handle: string): Promise<ArtifactHead>;
  /** Lists stored artifacts whose handle starts with prefix. */
  list(prefix?: string): AsyncIterable<ArtifactListEntry>;
  deleteClaimed(input: ArtifactDeleteClaim): Promise<void>;
  reconcile(): Promise<void>;
  /** Count the same objects as deleteTenantPrefix without modifying the store. */
  countTenantPrefix?(tenantId: string): Promise<number>;
  /**
   * Deletes every object under `t/<tenantId>/` (tenantId: lowercase canonical UUID,
   * otherwise ArtifactStoreError 'invalid_config' before storage is touched).
   * Idempotent: returns the number of objects removed by this call (0 when none are
   * left), so it is safe to rerun after a crash or partial failure.
   */
  deleteTenantPrefix(tenantId: string): Promise<{ deleted: number }>;
  close?(): Promise<void>;
}

export type LocalArtifactStore = ArtifactStoreBackend & { readonly root: string };

export interface FilesystemArtifactStoreOptions {
  readonly maxArtifactBytes?: number;
  /** Age after which reconcile removes leftover temporary and tombstone files. */
  readonly staleTempAgeMs?: number;
}

export interface FilesystemArtifactStore extends LocalArtifactStore {
  /**
   * Removes leftover temporary and tombstone files older than the threshold and
   * returns how many were removed.
   */
  sweepStaleFiles(options?: { readonly olderThanMs?: number }): Promise<number>;
}
