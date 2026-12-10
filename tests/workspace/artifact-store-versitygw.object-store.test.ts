import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  createApiTransfer,
  createCoordinatorRetention,
  createObjectStoreReadinessProbe,
  createS3ArtifactStore,
  ensureS3Bucket,
} from '../../packages/artifact-store/src/index.ts';
import { bytesToAsyncIterable } from '../../packages/artifact-store/src/streaming.ts';
import { PREFLIGHT_ERROR, preflightDocker } from '../../scripts/compose.mjs';
import {
  sha256Hex,
  startObjectStoreFixture,
  type ObjectStoreFixture,
} from './object-store-fixture.ts';

describe('docker preflight for versitygw artifact integration', () => {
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

describe('S3-compatible artifact store with disposable versitygw', () => {
  let fixture: ObjectStoreFixture | undefined;

  beforeAll(async () => {
    await preflightDocker();
    fixture = await startObjectStoreFixture();
  }, 180_000);

  afterAll(async () => {
    await fixture?.cleanup();
  }, 120_000);

  it('passes readiness, put/get/verify/delete, and survives container restart', async () => {
    if (!fixture) throw new Error('versitygw fixture unavailable');
    const probe = createObjectStoreReadinessProbe(fixture.config);
    expect(await probe.check()).toEqual({ ready: true });

    const store = createS3ArtifactStore(fixture.config);
    const transfer = createApiTransfer(store);
    const retention = createCoordinatorRetention(store);
    const body = `versitygw-artifact-${Date.now()}`;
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
    if (!fixture) throw new Error('versitygw fixture unavailable');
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

  it('preserves a 5,000,000-byte binary artifact through streaming transfer and restart', async () => {
    if (!fixture) throw new Error('versitygw fixture unavailable');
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

  // The S3 operations used by packages/artifact-store/src/s3-store.ts must
  // behave as they did on the previous object store.
  it('matches the S3 semantics the artifact store depends on', async () => {
    if (!fixture) throw new Error('versitygw fixture unavailable');
    const { config } = fixture;
    const client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    });
    try {
      // CreateBucket on an existing bucket is tolerated; HeadBucket succeeds.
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

      // PutObject user metadata round-trips through HeadObject.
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
      const head = await client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
      expect(head.Metadata).toEqual(metadata);
      expect(head.ETag).toBe(first.ETag);
      await expect(
        client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: `${key}-absent` })),
      ).rejects.toMatchObject({ $metadata: { httpStatusCode: 404 } });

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

      // The artifact store maps a 412 to fenced_delete.
      const store = createS3ArtifactStore(config);
      const fenced = `t/test/u/${Date.now()}/g/fenced`;
      await store.write(fenced, Buffer.from('fenced-v1'));
      const stale = await client.send(
        new HeadObjectCommand({ Bucket: config.bucket, Key: fenced }),
      );
      await store.write(fenced, Buffer.from('fenced-v2'));
      await expect(
        client.send(
          new DeleteObjectCommand({ Bucket: config.bucket, Key: fenced, IfMatch: stale.ETag }),
        ),
      ).rejects.toMatchObject({ $metadata: { httpStatusCode: 412 } });
      await createCoordinatorRetention(store).deleteClaimed({
        handle: fenced,
        retentionClaimId: '33333333-3333-3333-3333-333333333333',
        auditId: '44444444-4444-4444-4444-444444444444',
      });
      await expect(store.read(fenced)).rejects.toMatchObject({ code: 'not_found' });
      await store.close();
    } finally {
      client.destroy();
    }
  }, 120_000);
});
