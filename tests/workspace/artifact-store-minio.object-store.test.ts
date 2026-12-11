import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
  createApiTransfer,
  createCoordinatorRetention,
  createObjectStoreReadinessProbe,
  createS3ArtifactStore,
} from '../../packages/artifact-store/src/index.ts';
import { bytesToAsyncIterable } from '../../packages/artifact-store/src/streaming.ts';
import { PREFLIGHT_ERROR, preflightDocker } from '../../scripts/compose.mjs';
import { sha256Hex, startMinioFixture, type MinioFixture } from './minio-fixture.ts';

describe('docker preflight for MinIO artifact integration', () => {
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

describe('S3-compatible artifact store with disposable MinIO', () => {
  let fixture: MinioFixture | undefined;

  beforeAll(async () => {
    await preflightDocker();
    fixture = await startMinioFixture();
  }, 180_000);

  afterAll(async () => {
    await fixture?.cleanup();
  }, 120_000);

  it('passes readiness, put/get/verify/delete, and survives container restart', async () => {
    if (!fixture) throw new Error('MinIO fixture unavailable');
    const probe = createObjectStoreReadinessProbe(fixture.config);
    expect(await probe.check()).toEqual({ ready: true });

    const store = createS3ArtifactStore(fixture.config);
    const transfer = createApiTransfer(store);
    const retention = createCoordinatorRetention(store);
    const body = `minio-artifact-${Date.now()}`;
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
    if (!fixture) throw new Error('MinIO fixture unavailable');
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
    if (!fixture) throw new Error('MinIO fixture unavailable');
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
    if (!fixture) throw new Error('MinIO fixture unavailable');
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
});
