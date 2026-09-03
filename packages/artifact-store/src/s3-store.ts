import { createHash } from 'node:crypto';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { ArtifactStoreError, wrapObjectStoreError } from './errors.js';
import { assertObjectStoreConfig } from './config.js';
import { bytesToAsyncIterable, collectBoundedBody } from './streaming.js';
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

export function createS3ArtifactStore(config: ObjectStoreConnectionConfig): ArtifactStoreBackend {
  assertObjectStoreConfig(config);
  const client = createClient(config);
  const maxBytes = config.maxArtifactBytes ?? DEFAULT_MAX_ARTIFACT_BYTES;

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
