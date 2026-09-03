import { describe, expect, it } from 'vitest';
import {
  ArtifactStoreError,
  assertObjectStoreConfig,
  configuredObjectStoreFromEnv,
  createArtifactStoreAdapters,
  createLocalArtifactStore,
  wrapObjectStoreError,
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
