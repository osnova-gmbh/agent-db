import { afterEach, describe, expect, it, vi } from 'vitest';
import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import {
  ArtifactStoreError,
  createCoordinatorRetention,
  createLocalArtifactStore,
  createS3ArtifactStore,
  tenantKeyPrefix,
} from '../../packages/artifact-store/src/index.ts';

const TENANT_A = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const TENANT_B = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4e';
const UPLOADS = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
];

const INVALID_TENANT_IDS = [
  '',
  '..',
  '.',
  'A-UPPER',
  '../x',
  `${TENANT_A}/`,
  `${TENANT_A}/..`,
  TENANT_A.toUpperCase(),
  TENANT_A.slice(0, 20),
  `${TENANT_A}0`,
  `${TENANT_A} `,
  `t/${TENANT_A}`,
];

const roots: string[] = [];

async function tempDir(label: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), `agentdb-${label}-`));
  roots.push(dir);
  return dir;
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const dir of roots.splice(0)) await rm(dir, { recursive: true, force: true });
});

function handlesFor(tenantId: string): string[] {
  return UPLOADS.flatMap((upload) => [1, 2].map((g) => `t/${tenantId}/u/${upload}/g/${g}`));
}

async function seed(root: string, tenantId: string): Promise<Map<string, Buffer>> {
  const store = createLocalArtifactStore(root);
  const bodies = new Map<string, Buffer>();
  for (const handle of handlesFor(tenantId)) {
    const body = Buffer.from(`${handle}:${Math.random()}`);
    await store.write(handle, body);
    bodies.set(handle, body);
  }
  return bodies;
}

/**
 * Runtime probe: directory symlinks need privileges or developer mode on Windows, where
 * an unprivileged junction (also a link that must never be followed) is the fallback.
 */
const dirLinkType = await (async (): Promise<'dir' | 'junction' | undefined> => {
  const dir = await mkdtemp(join(tmpdir(), 'agentdb-symlink-probe-'));
  try {
    await mkdir(join(dir, 'target'));
    for (const type of ['dir', 'junction'] as const) {
      try {
        await symlink(join(dir, 'target'), join(dir, `link-${type}`), type);
        return type;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EPERM') throw error;
      }
    }
    return undefined;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
})();
if (dirLinkType === undefined) throw new Error('directory links are unavailable');

describe('tenant key prefix', () => {
  it('always ends with the tenant id and a trailing slash', () => {
    expect(tenantKeyPrefix(TENANT_A)).toBe(`t/${TENANT_A}/`);
  });

  it.each(INVALID_TENANT_IDS)('rejects invalid tenant id %j', (tenantId) => {
    expect(() => tenantKeyPrefix(tenantId)).toThrow(ArtifactStoreError);
  });
});

describe('filesystem deleteTenantPrefix', () => {
  it('removes exactly one tenant, leaves others byte-for-byte intact, and is idempotent', async () => {
    const root = await tempDir('tenant-purge');
    const store = createLocalArtifactStore(root);
    const bodiesA = await seed(root, TENANT_A);
    const bodiesB = await seed(root, TENANT_B);

    await expect(store.countTenantPrefix!(TENANT_A)).resolves.toBe(bodiesA.size);
    await expect(store.deleteTenantPrefix(TENANT_A)).resolves.toEqual({
      deleted: bodiesA.size,
    });

    for (const handle of bodiesA.keys()) {
      await expect(store.read(handle)).rejects.toMatchObject({ code: 'not_found' });
    }
    await expect(lstat(join(root, 't', TENANT_A))).rejects.toMatchObject({ code: 'ENOENT' });
    for (const [handle, body] of bodiesB) {
      expect((await store.read(handle)).equals(body)).toBe(true);
    }

    await expect(store.deleteTenantPrefix(TENANT_A)).resolves.toEqual({ deleted: 0 });
    const retention = createCoordinatorRetention(store);
    await expect(retention.deleteTenantPrefix(TENANT_B)).resolves.toEqual({
      deleted: bodiesB.size,
    });
    await expect(retention.deleteTenantPrefix(TENANT_B)).resolves.toEqual({ deleted: 0 });
  });

  it('returns zero for an empty root', async () => {
    const store = createLocalArtifactStore(await tempDir('tenant-purge-empty'));
    await expect(store.deleteTenantPrefix(TENANT_A)).resolves.toEqual({ deleted: 0 });
  });

  it.each(INVALID_TENANT_IDS)('rejects %j without touching storage', async (tenantId) => {
    const root = await tempDir('tenant-purge-invalid');
    const bodiesA = await seed(root, TENANT_A);
    const store = createLocalArtifactStore(root);
    await expect(store.deleteTenantPrefix(tenantId)).rejects.toMatchObject({
      name: 'ArtifactStoreError',
      code: 'invalid_config',
    });
    for (const [handle, body] of bodiesA) {
      expect((await store.read(handle)).equals(body)).toBe(true);
    }
  });

  it('unlinks a symlinked tenant directory without deleting the target files', async () => {
    const root = await tempDir('tenant-purge-link');
    const outside = await tempDir('tenant-purge-outside');
    await mkdir(join(outside, 'nested'), { recursive: true });
    await writeFile(join(outside, 'keep.txt'), 'outside-keep');
    await writeFile(join(outside, 'nested', 'keep.txt'), 'outside-nested-keep');
    await mkdir(join(root, 't'), { recursive: true });
    await symlink(outside, join(root, 't', TENANT_A), dirLinkType);
    const bodiesB = await seed(root, TENANT_B);

    const store = createLocalArtifactStore(root);
    await expect(store.deleteTenantPrefix(TENANT_A)).resolves.toEqual({ deleted: 0 });

    await expect(lstat(join(root, 't', TENANT_A))).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await readFile(join(outside, 'keep.txt'), 'utf8')).toBe('outside-keep');
    expect(await readFile(join(outside, 'nested', 'keep.txt'), 'utf8')).toBe('outside-nested-keep');
    for (const [handle, body] of bodiesB) {
      expect((await store.read(handle)).equals(body)).toBe(true);
    }
  });

  it('unlinks symlinks nested inside the tenant directory without following them', async () => {
    const root = await tempDir('tenant-purge-nested-link');
    const outside = await tempDir('tenant-purge-nested-outside');
    await writeFile(join(outside, 'keep.txt'), 'outside-keep');
    const bodiesA = await seed(root, TENANT_A);
    await symlink(outside, join(root, 't', TENANT_A, 'u', 'escape'), dirLinkType);

    const store = createLocalArtifactStore(root);
    await expect(store.deleteTenantPrefix(TENANT_A)).resolves.toEqual({
      deleted: bodiesA.size,
    });
    expect(await readFile(join(outside, 'keep.txt'), 'utf8')).toBe('outside-keep');
    await expect(lstat(join(root, 't', TENANT_A))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('refuses to purge through a symlinked tenants directory', async () => {
    const root = await tempDir('tenant-purge-t-link');
    const outside = await tempDir('tenant-purge-t-outside');
    await mkdir(join(outside, TENANT_A), { recursive: true });
    await writeFile(join(outside, TENANT_A, 'keep.txt'), 'outside-keep');
    await symlink(outside, join(root, 't'), dirLinkType);

    const store = createLocalArtifactStore(root);
    await expect(store.deleteTenantPrefix(TENANT_A)).rejects.toMatchObject({
      code: 'unavailable',
    });
    expect(await readFile(join(outside, TENANT_A, 'keep.txt'), 'utf8')).toBe('outside-keep');
    expect((await lstat(join(root, 't'))).isSymbolicLink()).toBe(true);
  });
});

describe('S3 deleteTenantPrefix request shape', () => {
  const config = {
    endpoint: 'http://127.0.0.1:1',
    bucket: 'agentdb-artifacts',
    region: 'us-east-1',
    accessKeyId: 'test-access',
    secretAccessKey: 'test-secret',
    forcePathStyle: true,
  };

  function fakeBucket(keys: string[], deleteErrors = false) {
    const objects = new Set(keys);
    const calls: { list: unknown[]; delete: unknown[] } = { list: [], delete: [] };
    vi.spyOn(S3Client.prototype, 'send').mockImplementation((async (command: unknown) => {
      if (command instanceof ListObjectsV2Command) {
        const input = command.input;
        calls.list.push(input);
        const matching = [...objects].filter((key) => key.startsWith(input.Prefix ?? '')).sort();
        const start = input.ContinuationToken ? Number(input.ContinuationToken) : 0;
        const pageSize = input.MaxKeys ?? 1000;
        const page = matching.slice(start, start + pageSize);
        const next = start + pageSize;
        return {
          Contents: page.map((Key) => ({ Key })),
          IsTruncated: next < matching.length,
          ...(next < matching.length ? { NextContinuationToken: String(next) } : {}),
        };
      }
      if (command instanceof DeleteObjectsCommand) {
        const input = command.input;
        calls.delete.push(input);
        if (deleteErrors) {
          return { Errors: [{ Key: input.Delete?.Objects?.[0]?.Key, Code: 'AccessDenied' }] };
        }
        return {};
      }
      throw new Error('unexpected command');
    }) as never);
    return calls;
  }

  it('paginates the tenant prefix with a trailing slash and deletes quietly', async () => {
    const keysA = handlesFor(TENANT_A);
    const keysB = handlesFor(TENANT_B);
    const calls = fakeBucket([...keysA, ...keysB]);
    const store = createS3ArtifactStore(config, { listPageSize: 4 });

    await expect(store.countTenantPrefix!(TENANT_A)).resolves.toBe(keysA.length);
    expect(calls.delete).toHaveLength(0);
    calls.list.length = 0;
    await expect(store.deleteTenantPrefix(TENANT_A)).resolves.toEqual({ deleted: keysA.length });

    expect(calls.list).toHaveLength(2);
    for (const input of calls.list) {
      expect(input).toMatchObject({ Prefix: `t/${TENANT_A}/`, MaxKeys: 4 });
    }
    expect(calls.list[1]).toMatchObject({ ContinuationToken: '4' });
    const deletedKeys = calls.delete.flatMap((input) => {
      const typed = input as { Delete: { Quiet: boolean; Objects: { Key: string }[] } };
      expect(typed.Delete.Quiet).toBe(true);
      expect(typed.Delete.Objects.length).toBeLessThanOrEqual(1000);
      return typed.Delete.Objects.map((object) => object.Key);
    });
    expect(deletedKeys.sort()).toEqual([...keysA].sort());
    await store.close?.();
  });

  it('treats per-key DeleteObjects errors as unavailable', async () => {
    fakeBucket(handlesFor(TENANT_A), true);
    const store = createS3ArtifactStore(config);
    await expect(store.deleteTenantPrefix(TENANT_A)).rejects.toMatchObject({
      code: 'unavailable',
    });
    await store.close?.();
  });

  it.each(INVALID_TENANT_IDS)('rejects %j before any request', async (tenantId) => {
    const calls = fakeBucket(handlesFor(TENANT_A));
    const store = createS3ArtifactStore(config);
    await expect(store.deleteTenantPrefix(tenantId)).rejects.toMatchObject({
      code: 'invalid_config',
    });
    expect(calls.list).toHaveLength(0);
    expect(calls.delete).toHaveLength(0);
    await store.close?.();
  });
});
