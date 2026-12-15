import {
  CreateBucketCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { ArtifactStoreError, wrapObjectStoreError } from './errors.js';
import { assertObjectStoreConfig } from './config.js';
import { tenantKeyPrefix } from './tenant-prefix.js';
import { artifactHandleSegments, artifactPrefixSegments, assertArtifactHandle } from './paths.js';
import {
  assertExpectation,
  bytesToAsyncIterable,
  collectBoundedBody,
  collectChunks,
  verifiedChunks,
} from './streaming.js';
import {
  DEFAULT_MAX_ARTIFACT_BYTES,
  type ArtifactDigest,
  type ArtifactHead,
  type ArtifactStoreBackend,
  type ObjectStoreConnectionConfig,
} from './types.js';

const META_SHA256 = 'agentdb-sha256';
const META_SIZE = 'agentdb-size';
const META_MEDIA = 'agentdb-media-type';
const META_CLASS = 'agentdb-classification';

function metadataForPut(input: {
  sha256: string;
  size: number;
  mediaType: string;
  classification: string;
}): Record<string, string> {
  return {
    [META_SHA256]: input.sha256,
    [META_SIZE]: String(input.size),
    [META_MEDIA]: input.mediaType,
    [META_CLASS]: input.classification,
  };
}

export function createS3Client(config: ObjectStoreConnectionConfig): S3Client {
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

function readMetadata(head: { Metadata?: Record<string, string> | undefined }): {
  sha256: string | undefined;
  size: number | undefined;
} {
  const metadata = head.Metadata ?? {};
  const sha256 = metadata[META_SHA256];
  const sizeRaw = metadata[META_SIZE];
  const size = sizeRaw === undefined ? undefined : Number(sizeRaw);
  return { sha256, size: Number.isFinite(size) ? size : undefined };
}

function bucketExistsCode(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const name = 'name' in error ? String(error.name) : '';
  const code = 'Code' in error ? String((error as { Code: unknown }).Code) : '';
  return /BucketAlreadyOwnedByYou|BucketAlreadyExists/i.test(`${name} ${code}`);
}

function destroyBody(body: unknown): void {
  if (typeof body === 'object' && body !== null && 'destroy' in body) {
    const destroy = (body as { destroy: unknown }).destroy;
    if (typeof destroy === 'function') destroy.call(body);
  }
}

async function* mappedBody(body: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
  try {
    yield* body;
  } catch (error) {
    throw wrapObjectStoreError(error, 'artifact read failed');
  }
}

/** S3 DeleteObjects accepts at most 1000 keys per request. */
const MAX_DELETE_BATCH = 1000;

export interface S3ArtifactStoreOptions {
  /** ListObjectsV2 MaxKeys for tenant-prefix deletion (1..1000); tests use small pages. */
  readonly listPageSize?: number;
}

export function createS3ArtifactStore(
  config: ObjectStoreConnectionConfig,
  options: S3ArtifactStoreOptions = {},
): ArtifactStoreBackend {
  assertObjectStoreConfig(config);
  const client = createS3Client(config);
  const maxBytes = config.maxArtifactBytes ?? DEFAULT_MAX_ARTIFACT_BYTES;
  const listPageSize = Math.min(
    MAX_DELETE_BATCH,
    Math.max(1, Math.trunc(options.listPageSize ?? MAX_DELETE_BATCH)),
  );

  async function deleteKeyBatch(keys: readonly string[]): Promise<void> {
    let response;
    try {
      response = await client.send(
        new DeleteObjectsCommand({
          Bucket: config.bucket,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
        }),
      );
    } catch (error) {
      throw wrapObjectStoreError(error, 'tenant artifact delete failed');
    }
    const failures = response.Errors ?? [];
    if (failures.length > 0) {
      const code = failures[0]?.Code ?? 'unknown';
      throw new ArtifactStoreError(
        'unavailable',
        `tenant artifact delete failed for ${failures.length} object(s) (${code})`,
      );
    }
  }

  async function headRequired(handle: string) {
    try {
      return await client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: handle }));
    } catch (error) {
      throw wrapObjectStoreError(error, 'artifact missing');
    }
  }

  async function putObject(
    handle: string,
    bytes: Buffer,
    digest: ArtifactDigest,
    descriptor: { mediaType: string; classification: string },
  ): Promise<void> {
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: handle,
          Body: bytes,
          ContentLength: digest.size,
          Metadata: metadataForPut({ ...digest, ...descriptor }),
        }),
      );
    } catch (error) {
      throw wrapObjectStoreError(error, 'artifact write failed');
    }
  }

  const store: ArtifactStoreBackend = {
    async write(handle, bytes) {
      await store.writeStream(handle, bytesToAsyncIterable(bytes));
    },
    async writeStream(handle, body, expected = {}) {
      assertArtifactHandle(handle);
      // S3 metadata carries the digest, so the body is hashed before the upload starts.
      const collected = await collectBoundedBody(body, maxBytes, expected);
      const digest = { sha256: collected.sha256, size: collected.size };
      assertExpectation(digest, expected);
      await putObject(handle, collected.bytes, digest, {
        mediaType: 'application/octet-stream',
        classification: 'internal',
      });
      return digest;
    },
    async read(handle) {
      return collectChunks(await store.get(handle));
    },
    async put(body, metadata) {
      if (metadata.sha256) assertArtifactHandle(metadata.sha256);
      const expected = { sha256: metadata.sha256, size: metadata.size };
      const collected = await collectBoundedBody(body, maxBytes, expected);
      const digest = { sha256: collected.sha256, size: collected.size };
      assertExpectation(digest, expected);
      const handle = metadata.sha256 || collected.sha256;
      await putObject(handle, collected.bytes, digest, metadata);
      return {
        handle,
        sha256: collected.sha256,
        size: collected.size,
        mediaType: metadata.mediaType,
        classification: metadata.classification,
      };
    },
    async get(handle, expected) {
      assertArtifactHandle(handle);
      let response;
      try {
        response = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: handle }));
      } catch (error) {
        throw wrapObjectStoreError(error, 'artifact missing');
      }
      const body = response.Body as AsyncIterable<Uint8Array> | undefined;
      if (!body) throw new ArtifactStoreError('not_found', 'artifact missing');
      if (
        expected &&
        response.ContentLength !== undefined &&
        response.ContentLength !== expected.size
      ) {
        destroyBody(body);
        throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
      }
      return verifiedChunks(mappedBody(body), expected);
    },
    async verify(handle, expected) {
      assertArtifactHandle(handle);
      const head = await headRequired(handle);
      const recorded = readMetadata(head);
      // Size is checked first, matching the filesystem backend.
      if ((head.ContentLength ?? recorded.size) !== expected.size) {
        throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
      }
      if (recorded.sha256 !== expected.sha256) {
        throw new ArtifactStoreError('hash_mismatch', 'artifact hash mismatch');
      }
      for await (const chunk of await store.get(handle, expected)) void chunk;
    },
    async head(handle): Promise<ArtifactHead> {
      assertArtifactHandle(handle);
      const head = await headRequired(handle);
      const recorded = readMetadata(head);
      const size = head.ContentLength ?? recorded.size;
      if (size === undefined) {
        throw new ArtifactStoreError('unavailable', 'object store returned no object size');
      }
      return recorded.sha256 ? { size, sha256: recorded.sha256 } : { size };
    },
    async *list(prefix = '') {
      artifactPrefixSegments(prefix);
      let continuationToken: string | undefined;
      do {
        let page;
        try {
          page = await client.send(
            new ListObjectsV2Command({
              Bucket: config.bucket,
              ...(prefix ? { Prefix: prefix } : {}),
              ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
            }),
          );
        } catch (error) {
          throw wrapObjectStoreError(error, 'artifact list failed');
        }
        for (const object of page.Contents ?? []) {
          if (!object.Key || object.Size === undefined) continue;
          try {
            artifactHandleSegments(object.Key);
          } catch {
            continue;
          }
          yield { handle: object.Key, size: object.Size };
        }
        continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (continuationToken);
    },
    async deleteClaimed(input) {
      assertArtifactHandle(input.handle);
      let etag: string | undefined;
      try {
        const head = await client.send(
          new HeadObjectCommand({ Bucket: config.bucket, Key: input.handle }),
        );
        etag = head.ETag;
        if (input.expected) {
          const recorded = readMetadata(head);
          const sha256 = recorded.sha256 ?? '';
          const size = head.ContentLength ?? recorded.size ?? -1;
          try {
            assertExpectation({ sha256, size }, input.expected);
          } catch {
            throw new ArtifactStoreError(
              'fenced_delete',
              'artifact content does not match the claimed commitment',
            );
          }
        }
      } catch (error) {
        const mapped = wrapObjectStoreError(error, 'artifact missing');
        if (mapped.code === 'not_found') return;
        throw mapped;
      }
      try {
        await client.send(
          new DeleteObjectCommand({
            Bucket: config.bucket,
            Key: input.handle,
            ...(etag ? { IfMatch: etag } : {}),
          }),
        );
      } catch (error) {
        const mapped = wrapObjectStoreError(error, 'artifact delete failed');
        // Removed by someone else after the head request: the claim is satisfied.
        if (mapped.code === 'not_found') return;
        throw mapped;
      }
    },
    async reconcile() {
      try {
        await client.send(new HeadBucketCommand({ Bucket: config.bucket }));
      } catch (error) {
        throw wrapObjectStoreError(error, 'object store reconcile failed');
      }
    },
    async countTenantPrefix(tenantId): Promise<number> {
      const prefix = tenantKeyPrefix(tenantId);
      let total = 0;
      let token: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({
            Bucket: config.bucket,
            Prefix: prefix,
            MaxKeys: listPageSize,
            ...(token ? { ContinuationToken: token } : {}),
          }),
        );
        total += (page.Contents ?? []).filter((object) => object.Key?.startsWith(prefix)).length;
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
        if (page.IsTruncated && !token) throw new Error('incomplete tenant listing');
      } while (token);
      return total;
    },
    async deleteTenantPrefix(tenantId) {
      const prefix = tenantKeyPrefix(tenantId);
      let deleted = 0;
      let continuationToken: string | undefined;
      do {
        let page;
        try {
          page = await client.send(
            new ListObjectsV2Command({
              Bucket: config.bucket,
              Prefix: prefix,
              MaxKeys: listPageSize,
              ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
            }),
          );
        } catch (error) {
          throw wrapObjectStoreError(error, 'tenant artifact listing failed');
        }
        const keys = (page.Contents ?? [])
          .map((object) => object.Key)
          .filter((key): key is string => typeof key === 'string' && key.startsWith(prefix));
        for (let start = 0; start < keys.length; start += MAX_DELETE_BATCH) {
          const batch = keys.slice(start, start + MAX_DELETE_BATCH);
          await deleteKeyBatch(batch);
          deleted += batch.length;
        }
        continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (continuationToken);
      return { deleted };
    },
    async close() {
      client.destroy();
    },
  };
  return store;
}

export async function ensureS3Bucket(config: ObjectStoreConnectionConfig): Promise<void> {
  assertObjectStoreConfig(config);
  const client = createS3Client(config);
  try {
    await client.send(new CreateBucketCommand({ Bucket: config.bucket }));
  } catch (error) {
    if (bucketExistsCode(error)) return;
    throw wrapObjectStoreError(error, 'bucket create failed');
  } finally {
    client.destroy();
  }
}
