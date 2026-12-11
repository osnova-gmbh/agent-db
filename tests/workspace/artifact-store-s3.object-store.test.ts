import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  type ObjectStoreConnectionConfig,
  createApiTransfer,
  createCoordinatorRetention,
  createObjectStoreReadinessProbe,
  createS3ArtifactStore,
  ensureS3Bucket,
} from '../../packages/artifact-store/src/index.ts';
import { bytesToAsyncIterable } from '../../packages/artifact-store/src/streaming.ts';
import { PREFLIGHT_ERROR, preflightDocker } from '../../scripts/compose.mjs';
import { describeArtifactStoreContract } from './artifact-store-contract.ts';
import { sha256Hex, startS3TestServer, type S3TestServer } from './s3-test-server-fixture.ts';

describe('docker preflight for S3 artifact integration', () => {
  it('fails explicitly when Docker is missing instead of skipping', async () => {
    const { join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
    await expect(
      preflightDocker({
        ...process.env,
        AGENTDB_DOCKER_BIN: join(repoRoot, 'definitely-missing-docker'),
      }),
    ).rejects.toThrow(PREFLIGHT_ERROR);
  });
});

describe('S3-compatible artifact store with a disposable S3 test server', () => {
  let fixture: S3TestServer | undefined;

  beforeAll(async () => {
    await preflightDocker();
    fixture = await startS3TestServer();
  }, 180_000);

  afterAll(async () => {
    await fixture?.cleanup();
  }, 120_000);

  it('passes readiness, put/get/verify/delete, and survives container restart', async () => {
    if (!fixture) throw new Error('S3 test server unavailable');
    const probe = createObjectStoreReadinessProbe(fixture.config);
    expect(await probe.check()).toEqual({ ready: true });

    const store = createS3ArtifactStore(fixture.config);
    const transfer = createApiTransfer(store);
    const retention = createCoordinatorRetention(store);
    const body = `s3-artifact-${Date.now()}`;
    const digest = sha256Hex(body);
    const handle = `t/test/u/${Date.now()}/g/1`;

    await store.write(handle, Buffer.from(body));
    await store.verify(handle, { sha256: digest, size: Buffer.byteLength(body) });

    const chunks: Buffer[] = [];
    for await (const chunk of await transfer.get(handle)) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks).toString('utf8')).toBe(body);

    const streamed = await transfer.put(bytesToAsyncIterable(Buffer.from(body)), {
      sha256: digest,
      size: Buffer.byteLength(body),
      mediaType: 'text/plain',
      classification: 'internal',
    });
    expect(streamed.sha256).toBe(digest);

    await fixture.stopContainer();
    await fixture.startContainer();
    const afterRestart = await store.read(handle);
    expect(afterRestart.toString('utf8')).toBe(body);

    await retention.deleteClaimed({
      handle,
      retentionClaimId: '11111111-1111-1111-1111-111111111111',
      auditId: '22222222-2222-2222-2222-222222222222',
    });
    await expect(store.read(handle)).rejects.toMatchObject({ code: 'not_found' });
  }, 180_000);

  it('rejects wrong hash, wrong size, and missing objects', async () => {
    if (!fixture) throw new Error('S3 test server unavailable');
    const store = createS3ArtifactStore(fixture.config);
    const handle = `t/test/u/${Date.now()}/g/2`;
    const body = 'hash-verification-payload';
    await store.write(handle, Buffer.from(body));
    const digest = sha256Hex(body);
    await expect(
      store.verify(handle, { sha256: '0'.repeat(64), size: Buffer.byteLength(body) }),
    ).rejects.toMatchObject({ code: 'hash_mismatch' });
    await expect(
      store.verify(handle, { sha256: digest, size: Buffer.byteLength(body) + 1 }),
    ).rejects.toMatchObject({ code: 'size_mismatch' });

    const client = new S3Client({
      endpoint: fixture.config.endpoint,
      region: fixture.config.region,
      forcePathStyle: fixture.config.forcePathStyle,
      credentials: {
        accessKeyId: fixture.config.accessKeyId,
        secretAccessKey: fixture.config.secretAccessKey,
      },
    });
    try {
      const corruptBody = 'x'.repeat(Buffer.byteLength(body));
      await client.send(
        new PutObjectCommand({
          Bucket: fixture.config.bucket,
          Key: handle,
          Body: corruptBody,
          Metadata: {
            'agentdb-sha256': digest,
            'agentdb-size': String(Buffer.byteLength(body)),
          },
        }),
      );
      await expect(
        store.verify(handle, { sha256: digest, size: Buffer.byteLength(body) }),
      ).rejects.toMatchObject({ code: 'hash_mismatch' });
    } finally {
      client.destroy();
    }

    await expect(store.read('missing/object/key')).rejects.toMatchObject({ code: 'not_found' });
  }, 60_000);

  it('deletes exactly one tenant prefix across list pages and is idempotent', async () => {
    if (!fixture) throw new Error('S3 test server unavailable');
    const store = createS3ArtifactStore(fixture.config, { listPageSize: 2 });
    const retention = createCoordinatorRetention(store);
    const tenantA = randomUUID();
    const tenantB = randomUUID();
    const handles = (tenant: string) =>
      [1, 2, 3, 4, 5].map((generation) => `t/${tenant}/u/${randomUUID()}/g/${generation}`);
    const handlesA = handles(tenantA);
    const bodiesB = new Map(handles(tenantB).map((handle) => [handle, `body-${handle}`]));
    for (const handle of handlesA) await store.write(handle, Buffer.from(`body-${handle}`));
    for (const [handle, body] of bodiesB) await store.write(handle, Buffer.from(body));

    await expect(retention.deleteTenantPrefix(tenantA)).resolves.toEqual({
      deleted: handlesA.length,
    });
    for (const handle of handlesA) {
      await expect(store.read(handle)).rejects.toMatchObject({ code: 'not_found' });
    }
    for (const [handle, body] of bodiesB) {
      expect((await store.read(handle)).toString('utf8')).toBe(body);
    }
    await expect(store.deleteTenantPrefix(tenantA)).resolves.toEqual({ deleted: 0 });
    await expect(store.deleteTenantPrefix('../x')).rejects.toMatchObject({
      code: 'invalid_config',
    });
    await expect(store.deleteTenantPrefix(tenantB)).resolves.toEqual({
      deleted: bodiesB.size,
    });
    await store.close?.();
  }, 60_000);

  it('preserves a 5,000,000-byte binary artifact through streaming transfer and restart', async () => {
    if (!fixture) throw new Error('S3 test server unavailable');
    const store = createS3ArtifactStore(fixture.config);
    const transfer = createApiTransfer(store);
    const body = Buffer.alloc(5_000_000, 255);
    body.write('%PDF-1.7\n');
    const sha256 = createHash('sha256').update(body).digest('hex');
    const handle = `t/test/u/${Date.now()}/g/binary`;
    const written = await transfer.writeHandle(handle, bytesToAsyncIterable(body), {
      sha256,
      size: body.length,
    });
    expect(written).toEqual({ sha256, size: body.length });
    await fixture.stopContainer();
    await fixture.startContainer();
    await transfer.verifyHandle(handle, { sha256, size: body.length });
    const chunks: Buffer[] = [];
    for await (const chunk of await transfer.get(handle)) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks).equals(body)).toBe(true);
  }, 180_000);

  // The S3 operations used by packages/artifact-store/src/s3-store.ts and the
  // object-store backup in scripts/backup-restore.mjs.
  it('provides the S3 semantics the artifact store depends on', async () => {
    if (!fixture) throw new Error('S3 test server unavailable');
    const { config } = fixture;
    const client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    });
    try {
      // CreateBucket on an existing bucket is tolerated; HeadBucket distinguishes absence.
      await ensureS3Bucket(config);
      await expect(
        client.send(new CreateBucketCommand({ Bucket: config.bucket })),
      ).rejects.toMatchObject({
        name: expect.stringMatching(/BucketAlreadyOwnedByYou|BucketAlreadyExists/),
      });
      await client.send(new HeadBucketCommand({ Bucket: config.bucket }));
      await expect(
        client.send(new HeadBucketCommand({ Bucket: `${config.bucket}-absent` })),
      ).rejects.toMatchObject({ $metadata: { httpStatusCode: 404 } });
      await expect(
        createS3ArtifactStore({ ...config, bucket: `${config.bucket}-absent` }).reconcile(),
      ).rejects.toMatchObject({ code: 'not_found' });

      // PutObject user metadata and the ETag round-trip through HeadObject.
      const key = `t/test/u/${Date.now()}/g/semantics`;
      const metadata = {
        'agentdb-sha256': sha256Hex('semantics-v1'),
        'agentdb-size': '12',
        'agentdb-media-type': 'text/plain',
        'agentdb-classification': 'internal',
      };
      const first = await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: 'semantics-v1',
          Metadata: metadata,
        }),
      );
      expect(first.ETag).toMatch(/^"[0-9a-f]+"$/);
      const head = await client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
      expect(head.Metadata).toEqual(metadata);
      expect(head.ETag).toBe(first.ETag);
      expect(head.ContentLength).toBe(12);
      await expect(
        client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: `${key}-absent` })),
      ).rejects.toMatchObject({ $metadata: { httpStatusCode: 404 } });

      // GetObject streams the body.
      const got = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
      const gotChunks: Buffer[] = [];
      for await (const chunk of got.Body as AsyncIterable<Uint8Array>) {
        gotChunks.push(Buffer.from(chunk));
      }
      expect(Buffer.concat(gotChunks).toString('utf8')).toBe('semantics-v1');

      // DeleteObject with a stale IfMatch is refused with 412 and keeps the object.
      const second = await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: 'semantics-v2',
          Metadata: metadata,
        }),
      );
      expect(second.ETag).not.toBe(first.ETag);
      await expect(
        client.send(
          new DeleteObjectCommand({ Bucket: config.bucket, Key: key, IfMatch: first.ETag }),
        ),
      ).rejects.toMatchObject({ $metadata: { httpStatusCode: 412 } });
      const kept = await client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
      expect(kept.ETag).toBe(second.ETag);

      // DeleteObject with the current IfMatch removes it.
      await client.send(
        new DeleteObjectCommand({ Bucket: config.bucket, Key: key, IfMatch: second.ETag }),
      );
      await expect(
        client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: key })),
      ).rejects.toMatchObject({ $metadata: { httpStatusCode: 404 } });

      // ListObjectsV2 paginates with continuation tokens.
      const prefix = `t/test/u/${Date.now()}/list/`;
      const listed = Array.from({ length: 5 }, (_, index) => `${prefix}${index}`);
      for (const listedKey of listed) {
        await client.send(
          new PutObjectCommand({ Bucket: config.bucket, Key: listedKey, Body: listedKey }),
        );
      }
      const seen: string[] = [];
      let pages = 0;
      let continuationToken: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({
            Bucket: config.bucket,
            Prefix: prefix,
            MaxKeys: 2,
            ContinuationToken: continuationToken,
          }),
        );
        pages += 1;
        for (const item of page.Contents ?? []) if (item.Key) seen.push(item.Key);
        continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (continuationToken);
      expect(pages).toBe(3);
      expect(seen).toEqual(listed);
    } finally {
      client.destroy();
    }
  }, 120_000);

  // Same expectations as the filesystem backend. Each fixture owns a fresh bucket.
  describeArtifactStoreContract('S3', async (options) => {
    if (!fixture) throw new Error('S3 test server unavailable');
    const config: ObjectStoreConnectionConfig = {
      ...fixture.config,
      bucket: `${fixture.config.bucket}-c${randomBytes(4).toString('hex')}`,
      ...(options.maxArtifactBytes === undefined
        ? {}
        : { maxArtifactBytes: options.maxArtifactBytes }),
    };
    await ensureS3Bucket(config);
    const store = createS3ArtifactStore(config);
    const client = s3Client(config);
    return {
      store,
      async corrupt(handle, bytes) {
        // Different bytes under the old recorded digest, as silent media corruption would leave.
        const head = await client.send(
          new HeadObjectCommand({ Bucket: config.bucket, Key: handle }),
        );
        await client.send(
          new PutObjectCommand({
            Bucket: config.bucket,
            Key: handle,
            Body: Buffer.from(bytes),
            Metadata: head.Metadata ?? {},
          }),
        );
      },
      async cleanup() {
        await store.close?.();
        client.destroy();
      },
    };
  });
});

function s3Client(config: ObjectStoreConnectionConfig): S3Client {
  return new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
}
