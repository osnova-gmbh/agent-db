import { createHash } from 'node:crypto';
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
import { bytesToAsyncIterable, collectBoundedBody } from './streaming.js';
import { tenantKeyPrefix } from './tenant-prefix.js';
import {
  DEFAULT_MAX_ARTIFACT_BYTES,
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

function createClient(config: ObjectStoreConnectionConfig): S3Client {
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
  const client = createClient(config);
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

  const store: ArtifactStoreBackend = {
    async write(handle, bytes) {
      const digest = createHash('sha256').update(bytes).digest('hex');
      try {
        await client.send(
          new PutObjectCommand({
            Bucket: config.bucket,
            Key: handle,
            Body: Buffer.from(bytes),
            ContentLength: bytes.byteLength,
            Metadata: metadataForPut({
              sha256: digest,
              size: bytes.byteLength,
              mediaType: 'application/octet-stream',
              classification: 'internal',
            }),
          }),
        );
      } catch (error) {
        throw wrapObjectStoreError(error, 'artifact write failed');
      }
    },
    async read(handle) {
      try {
        const response = await client.send(
          new GetObjectCommand({ Bucket: config.bucket, Key: handle }),
        );
        const body = response.Body;
        if (!body) throw new ArtifactStoreError('not_found', 'artifact missing');
        const chunks: Buffer[] = [];
        for await (const chunk of body as AsyncIterable<Uint8Array>) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        return Buffer.concat(chunks);
      } catch (error) {
        throw wrapObjectStoreError(error, 'artifact missing');
      }
    },
    async put(body, metadata) {
      const collected = await collectBoundedBody(body, maxBytes);
      if (metadata.sha256 && metadata.sha256 !== collected.sha256) {
        throw new ArtifactStoreError('hash_mismatch', 'artifact hash mismatch');
      }
      if (metadata.size > 0 && metadata.size !== collected.size) {
        throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
      }
      const handle = metadata.sha256 || collected.sha256;
      try {
        await client.send(
          new PutObjectCommand({
            Bucket: config.bucket,
            Key: handle,
            Body: collected.bytes,
            ContentLength: collected.size,
            Metadata: metadataForPut({
              sha256: collected.sha256,
              size: collected.size,
              mediaType: metadata.mediaType,
              classification: metadata.classification,
            }),
          }),
        );
      } catch (error) {
        throw wrapObjectStoreError(error, 'artifact write failed');
      }
      return {
        handle,
        sha256: collected.sha256,
        size: collected.size,
        mediaType: metadata.mediaType,
        classification: metadata.classification,
      };
    },
    async get(handle) {
      return bytesToAsyncIterable(await store.read(handle));
    },
    async verify(handle, expected) {
      const head = await headRequired(handle);
      const recorded = readMetadata(head);
      if (recorded.sha256 !== expected.sha256) {
        throw new ArtifactStoreError('hash_mismatch', 'artifact hash mismatch');
      }
      if (recorded.size !== expected.size) {
        throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
      }
      const bytes = await store.read(handle);
      const actualSha256 = createHash('sha256').update(bytes).digest('hex');
      if (actualSha256 !== expected.sha256) {
        throw new ArtifactStoreError('hash_mismatch', 'artifact hash mismatch');
      }
      if (bytes.byteLength !== expected.size) {
        throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
      }
    },
    async deleteClaimed(input) {
      let etag: string | undefined;
      try {
        const head = await client.send(
          new HeadObjectCommand({ Bucket: config.bucket, Key: input.handle }),
        );
        etag = head.ETag;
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
        throw wrapObjectStoreError(error, 'artifact delete failed');
      }
    },
    async reconcile() {
      try {
        await client.send(new HeadBucketCommand({ Bucket: config.bucket }));
      } catch (error) {
        throw wrapObjectStoreError(error, 'object store reconcile failed');
      }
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
  const client = createClient(config);
  try {
    await client.send(new CreateBucketCommand({ Bucket: config.bucket }));
  } catch (error) {
    if (bucketExistsCode(error)) return;
    throw wrapObjectStoreError(error, 'bucket create failed');
  } finally {
    client.destroy();
  }
}
