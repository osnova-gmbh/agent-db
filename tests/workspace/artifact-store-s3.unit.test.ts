import { describe, expect, it } from 'vitest';
import {
  ArtifactStoreError,
  assertObjectStoreConfig,
  configuredObjectStoreFromEnv,
  createArtifactStoreAdapters,
  createArtifactStoreReadinessProbe,
  createLocalArtifactStore,
  createObjectStoreReadinessProbe,
  createS3ArtifactStore,
  wrapObjectStoreError,
  type ObjectStoreConnectionConfig,
} from '../../packages/artifact-store/src/index.ts';
import { bytesToAsyncIterable } from '../../packages/artifact-store/src/streaming.ts';

describe('artifact store configuration', () => {
  it('requires explicit object store settings for production adapters', () => {
    expect(() =>
      createArtifactStoreAdapters({
        endpoint: '',
        bucket: 'artifacts',
        region: 'us-east-1',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
        forcePathStyle: true,
      }),
    ).toThrow(ArtifactStoreError);
  });

  it('loads configured object store settings from environment', () => {
    const config = configuredObjectStoreFromEnv({
      AGENTDB_OBJECT_STORE_ENDPOINT: 'http://127.0.0.1:9000',
      AGENTDB_OBJECT_STORE_BUCKET: 'agentdb-artifacts',
      AGENTDB_OBJECT_STORE_REGION: 'us-east-1',
      AGENTDB_OBJECT_STORE_ACCESS_KEY: 'access-key',
      AGENTDB_OBJECT_STORE_SECRET_KEY: 'secret-key',
      AGENTDB_OBJECT_STORE_PATH_STYLE: 'true',
    });
    assertObjectStoreConfig(config);
    expect(config.forcePathStyle).toBe(true);
    expect(config.bucket).toBe('agentdb-artifacts');
  });
});

describe('artifact store errors', () => {
  it('redacts credential-like fragments from wrapped network errors', () => {
    const wrapped = wrapObjectStoreError(
      new Error('request failed access_key=super-secret-value authorization: Bearer abc'),
      'object store unavailable',
    );
    expect(wrapped.message).not.toContain('super-secret-value');
    expect(wrapped.message).not.toContain('Bearer abc');
  });
});

describe('S3 artifact store error mapping', () => {
  const s3Error = (name: string, status?: number) =>
    Object.assign(new Error(name), {
      name,
      ...(status === undefined ? {} : { $metadata: { httpStatusCode: status } }),
    });

  it.each([
    [s3Error('NoSuchKey'), 'not_found'],
    [s3Error('NotFound', 404), 'not_found'],
    [s3Error('Unknown', 404), 'not_found'],
    [s3Error('PreconditionFailed', 412), 'fenced_delete'],
    [s3Error('Unknown', 412), 'fenced_delete'],
    [s3Error('Unknown', 507), 'storage_full'],
    [Object.assign(s3Error('Unknown'), { Code: 'XMinioStorageFull' }), 'storage_full'],
    [Object.assign(s3Error('Unknown'), { Code: 'QuotaExceeded' }), 'storage_full'],
    [s3Error('EntityTooLarge', 400), 'size_exceeded'],
    [s3Error('AccessDenied', 403), 'unavailable'],
    [Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }), 'unavailable'],
  ])('maps %o to %s', (error, code) => {
    expect(wrapObjectStoreError(error, 'artifact read failed').code).toBe(code);
  });
});

describe('S3 artifact store without a server', () => {
  const unreachable: ObjectStoreConnectionConfig = {
    // Port 9 (discard) is closed on test hosts, so connections are refused at once.
    endpoint: 'http://127.0.0.1:9',
    bucket: 'artifacts',
    region: 'us-east-1',
    accessKeyId: 'access-key',
    secretAccessKey: 'do-not-print-this-secret',
    forcePathStyle: true,
  };

  it('reports an unreachable endpoint as not ready without exposing credentials', async () => {
    for (const probe of [
      createObjectStoreReadinessProbe(unreachable),
      createArtifactStoreReadinessProbe({ backend: 's3', objectStore: unreachable }),
    ]) {
      const result = await probe.check();
      expect(result.ready).toBe(false);
      expect(result.detail).toBeTruthy();
      expect(result.detail).not.toContain('do-not-print-this-secret');
    }
  }, 30_000);

  it('validates handles and prefixes before any request', async () => {
    const store = createS3ArtifactStore(unreachable);
    try {
      await expect(store.head('../escape')).rejects.toMatchObject({ code: 'invalid_handle' });
      await expect(store.write('a\b', Buffer.from('x'))).rejects.toMatchObject({
        code: 'invalid_handle',
      });
      const listing = (async () => {
        for await (const entry of store.list('../')) void entry;
      })();
      await expect(listing).rejects.toMatchObject({ code: 'invalid_handle' });
      await expect(
        store.writeStream('t/a/g/1', bytesToAsyncIterable(Buffer.alloc(10)), { size: 4 }),
      ).rejects.toMatchObject({ code: 'size_mismatch' });
      const limited = createS3ArtifactStore({ ...unreachable, maxArtifactBytes: 4 });
      await expect(limited.write('t/a/g/1', Buffer.alloc(10))).rejects.toMatchObject({
        code: 'size_exceeded',
      });
      await limited.close?.();
    } finally {
      await store.close?.();
    }
  });
});

describe('local artifact store verification', () => {
  it('rejects hash and size mismatches during put and verify', async () => {
    const store = createLocalArtifactStore(await createTempRoot());
    const body = 'local-artifact-payload';
    await expect(
      store.put(bytesToAsyncIterable(Buffer.from(body)), {
        sha256: 'deadbeef',
        size: body.length,
        mediaType: 'text/plain',
        classification: 'internal',
      }),
    ).rejects.toMatchObject({ code: 'hash_mismatch' });
    const stored = await store.put(bytesToAsyncIterable(Buffer.from(body)), {
      sha256: '',
      size: 0,
      mediaType: 'text/plain',
      classification: 'internal',
    });
    await expect(
      store.verify(stored.handle, { sha256: stored.sha256, size: stored.size + 1 }),
    ).rejects.toMatchObject({ code: 'size_mismatch' });
  });
});

async function createTempRoot(): Promise<string> {
  const { mkdtemp } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  return mkdtemp(join(tmpdir(), 'agentdb-artifact-unit-'));
}
