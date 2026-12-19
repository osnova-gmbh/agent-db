import { randomUUID } from 'node:crypto';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ArtifactStoreError,
  DEFAULT_MAX_ARTIFACT_BYTES,
  artifactStoreSettingsFromEnv,
  assertFilesystemArtifactRoot,
  createArtifactStoreBackend,
  createArtifactStoreReadinessProbe,
  createConfiguredArtifactStoreAdapters,
  createFilesystemArtifactStore,
  createFilesystemReadinessProbe,
  type FilesystemArtifactStore,
} from '../../packages/artifact-store/src/index.ts';
import { mapFilesystemError } from '../../packages/artifact-store/src/errors.ts';
import { INVALID_HANDLES, sha256Hex } from './artifact-store-contract.ts';

/** Runs a callback once, just before the next rename the store performs. */
const renameHook = vi.hoisted(() => ({
  before: undefined as undefined | ((from: string, to: string) => Promise<void>),
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  const rename: typeof actual.rename = async (from, to) => {
    const hook = renameHook.before;
    renameHook.before = undefined;
    if (hook) await hook(String(from), String(to));
    return actual.rename(from, to);
  };
  return { ...actual, rename, default: { ...actual, rename } };
});

let parent: string;
let root: string;
let outside: string;

beforeEach(async () => {
  parent = await mkdtemp(join(tmpdir(), 'agentdb-fs-artifact-unit-'));
  root = join(parent, 'root');
  outside = join(parent, 'outside');
  await mkdir(root, { mode: 0o700 });
  await mkdir(outside);
  await writeFile(join(outside, 'secret'), 'outside secret');
});

afterEach(async () => {
  renameHook.before = undefined;
  await chmod(root, 0o700).catch(() => undefined);
  await rm(parent, { recursive: true, force: true });
});

async function filesBelow(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)).split('\\').join('/'))
    .sort();
}

function claim(handle: string, expected?: { sha256?: string; size?: number }) {
  return {
    handle,
    retentionClaimId: randomUUID(),
    auditId: randomUUID(),
    ...(expected ? { expected } : {}),
  };
}

async function* single(bytes: Uint8Array): AsyncIterable<Uint8Array> {
  yield bytes;
}

async function drain(entries: AsyncIterable<unknown>): Promise<void> {
  for await (const entry of entries) void entry;
}

/**
 * Symbolic links, POSIX modes and an unwritable root behave differently on Windows
 * (links need privileges, chmod only toggles read-only), so those checks run on
 * POSIX only, the same way the migration and backup suites guard them.
 */
const POSIX = process.platform !== 'win32';

/** Creates a symbolic link; only called on POSIX. */
async function link(target: string, path: string, kind: 'dir' | 'file'): Promise<void> {
  await symlink(target, path, kind);
}

describe('filesystem artifact handles', () => {
  it('refuses every escape attempt and writes nothing anywhere', async () => {
    const store = createFilesystemArtifactStore(root);
    const body = Buffer.from('payload');
    const digest = { sha256: sha256Hex(body), size: body.length };
    const escapes = [
      ...INVALID_HANDLES,
      join(outside, 'secret'),
      `${root}/../outside/secret`,
      'root/../../outside/secret',
      'a/..%2F..%2Foutside',
      'a/%2F',
      'a/%5C',
      'a\u2215b',
      'a\uff0fb',
      'a/b\u0000/c',
      'D:',
      'D:\\outside',
      '\\\\?\\C:\\outside',
      'a/b:stream',
      '~/outside',
    ];
    for (const handle of escapes) {
      const invalid = { code: 'invalid_handle' };
      await expect(store.write(handle, body), handle).rejects.toMatchObject(invalid);
      await expect(store.writeStream(handle, single(body)), handle).rejects.toMatchObject(invalid);
      await expect(store.read(handle), handle).rejects.toMatchObject(invalid);
      await expect(store.head(handle), handle).rejects.toMatchObject(invalid);
      await expect(store.verify(handle, digest), handle).rejects.toMatchObject(invalid);
      await expect(store.deleteClaimed(claim(handle)), handle).rejects.toMatchObject(invalid);
      if (handle) {
        await expect(
          store.put(single(body), {
            sha256: handle,
            size: body.length,
            mediaType: 'text/plain',
            classification: 'internal',
          }),
          handle,
        ).rejects.toMatchObject(invalid);
      }
    }
    expect((await readdir(parent)).sort()).toEqual(['outside', 'root']);
    expect(await filesBelow(outside)).toEqual(['secret']);
    expect(await readFile(join(outside, 'secret'), 'utf8')).toBe('outside secret');
    expect(await filesBelow(root)).toEqual([]);
  });

  it('refuses a symbolic link to an outside directory at any depth', async () => {
    if (POSIX) {
      const store = createFilesystemArtifactStore(root);
      await link(outside, join(root, 't'), 'dir');
      await mkdir(join(root, 'a'));
      await link(outside, join(root, 'a', 'b'), 'dir');
      const refused = { code: 'unavailable' };
      for (const directory of ['t', 'a/b']) {
        await expect(store.write(`${directory}/x`, Buffer.from('in'))).rejects.toMatchObject(
          refused,
        );
        await expect(store.write(`${directory}/u/x`, Buffer.from('in'))).rejects.toMatchObject(
          refused,
        );
        await expect(store.read(`${directory}/secret`)).rejects.toMatchObject(refused);
        await expect(store.get(`${directory}/secret`)).rejects.toMatchObject(refused);
        await expect(store.head(`${directory}/secret`)).rejects.toMatchObject(refused);
        await expect(
          store.verify(`${directory}/secret`, { sha256: sha256Hex('outside secret'), size: 14 }),
        ).rejects.toMatchObject(refused);
        await expect(store.deleteClaimed(claim(`${directory}/secret`))).rejects.toMatchObject(
          refused,
        );
        await expect(drain(store.list(`${directory}/`))).rejects.toMatchObject(refused);
      }
      const listed: string[] = [];
      for await (const entry of store.list()) listed.push(entry.handle);
      expect(listed).toEqual([]);
      expect(await filesBelow(outside)).toEqual(['secret']);
      expect(await readFile(join(outside, 'secret'), 'utf8')).toBe('outside secret');
    }
  });

  it('refuses a symbolic link to an outside file', async () => {
    if (POSIX) {
      const store = createFilesystemArtifactStore(root);
      const target = join(outside, 'secret');
      const sha = sha256Hex('outside secret');
      await link(target, join(root, 'f'), 'file');
      await link(target, join(root, sha), 'file');
      const refused = { code: 'unavailable' };
      await expect(store.read('f')).rejects.toMatchObject(refused);
      await expect(store.get('f')).rejects.toMatchObject(refused);
      await expect(store.head('f')).rejects.toMatchObject(refused);
      await expect(store.verify('f', { sha256: sha, size: 14 })).rejects.toMatchObject(refused);
      await expect(store.write('f', Buffer.from('overwrite'))).rejects.toMatchObject(refused);
      await expect(store.deleteClaimed(claim('f'))).rejects.toMatchObject(refused);
      await expect(
        store.put(single(Buffer.from('outside secret')), {
          sha256: sha,
          size: 14,
          mediaType: 'text/plain',
          classification: 'internal',
        }),
      ).rejects.toMatchObject(refused);
      const listed: string[] = [];
      for await (const entry of store.list()) listed.push(entry.handle);
      expect(listed).toEqual([]);
      expect(await readFile(target, 'utf8')).toBe('outside secret');
      expect((await readdir(root)).sort()).toEqual([sha, 'f'].sort());
    }
  });
});

describe('filesystem artifact content-addressed put', () => {
  const metadata = { mediaType: 'text/plain', classification: 'internal' } as const;

  it('commits under the computed digest whether or not one is claimed', async () => {
    const store = createFilesystemArtifactStore(root);
    const sha = sha256Hex('content addressed');
    for (const claimed of ['', sha]) {
      const stored = await store.put(single(Buffer.from('content addressed')), {
        ...metadata,
        sha256: claimed,
        size: 0,
      });
      expect(stored).toMatchObject({ handle: sha, sha256: sha, size: 17 });
    }
    expect(await filesBelow(root)).toEqual([sha]);
  });

  it('refuses a multi-segment claimed digest and writes nothing', async () => {
    const store = createFilesystemArtifactStore(root);
    await expect(
      store.put(single(Buffer.from('content addressed')), {
        ...metadata,
        sha256: 'ab/cd',
        size: 0,
      }),
    ).rejects.toMatchObject({ code: 'hash_mismatch' });
    expect(await filesBelow(root)).toEqual([]);
  });
});

describe('filesystem artifact permissions', () => {
  it('creates files with mode 0600 and directories with mode 0700', async () => {
    if (POSIX) {
      const store = createFilesystemArtifactStore(root);
      await store.write('t/a/u/b/g/1', Buffer.from('private'));
      const stored = await store.put(single(Buffer.from('content addressed')), {
        sha256: '',
        size: 0,
        mediaType: 'text/plain',
        classification: 'internal',
      });
      for (const directory of ['t', 't/a', 't/a/u', 't/a/u/b', 't/a/u/b/g']) {
        expect((await stat(join(root, directory))).mode & 0o777, directory).toBe(0o700);
      }
      for (const file of ['t/a/u/b/g/1', stored.handle]) {
        expect((await stat(join(root, file))).mode & 0o777, file).toBe(0o600);
      }
    }
  });
});

describe('filesystem artifact conditional delete', () => {
  const body = Buffer.from('original body');
  const replacement = Buffer.from('replacement body, written concurrently');

  async function storeWith(handle: string): Promise<FilesystemArtifactStore> {
    const store = createFilesystemArtifactStore(root);
    await store.write(handle, body);
    return store;
  }

  for (const expected of [undefined, { sha256: sha256Hex(body), size: body.length }]) {
    it(`refuses with fenced_delete when the file is replaced before removal (${
      expected ? 'with' : 'without'
    } commitment)`, async () => {
      const handle = 't/a/u/b/g/1';
      const store = await storeWith(handle);
      renameHook.before = async (_from, to) => {
        expect(basename(to)).toMatch(/^\.del-/);
        await store.write(handle, replacement);
      };
      await expect(store.deleteClaimed(claim(handle, expected))).rejects.toMatchObject({
        code: 'fenced_delete',
      });
      expect(Buffer.from(await store.read(handle))).toEqual(replacement);
      expect(await filesBelow(root)).toEqual([handle]);
    });
  }

  it('treats a file removed before deletion as deleted', async () => {
    const handle = 't/a/u/b/g/2';
    const store = await storeWith(handle);
    renameHook.before = async (from) => {
      await rm(from);
    };
    await store.deleteClaimed(claim(handle));
    await expect(store.head(handle)).rejects.toMatchObject({ code: 'not_found' });
    expect(await filesBelow(root)).toEqual([]);
  });

  it('refuses with fenced_delete when content no longer matches the commitment', async () => {
    const handle = 't/a/u/b/g/3';
    const store = await storeWith(handle);
    await writeFile(join(root, ...handle.split('/')), replacement);
    await expect(
      store.deleteClaimed(claim(handle, { sha256: sha256Hex(body), size: body.length })),
    ).rejects.toMatchObject({ code: 'fenced_delete' });
    expect(Buffer.from(await store.read(handle))).toEqual(replacement);
  });
});

describe('filesystem artifact store settings', () => {
  const s3Env = {
    AGENTDB_OBJECT_STORE_ENDPOINT: 'http://127.0.0.1:7070',
    AGENTDB_OBJECT_STORE_BUCKET: 'artifacts',
    AGENTDB_OBJECT_STORE_ACCESS_KEY: 'access-key',
    AGENTDB_OBJECT_STORE_SECRET_KEY: 'do-not-print-this-secret',
    AGENTDB_OBJECT_STORE_PATH_STYLE: 'true',
  };

  it('selects the filesystem backend with an absolute root', () => {
    expect(
      artifactStoreSettingsFromEnv({
        AGENTDB_ARTIFACT_STORE: 'filesystem',
        AGENTDB_ARTIFACT_ROOT: root,
      }),
    ).toEqual({ backend: 'filesystem', root });
    expect(
      artifactStoreSettingsFromEnv({
        ...s3Env,
        AGENTDB_ARTIFACT_STORE: ' Filesystem ',
        AGENTDB_ARTIFACT_ROOT: ` ${root} `,
      }),
    ).toEqual({ backend: 'filesystem', root });
  });

  it('selects S3 explicitly or when only an object store endpoint is configured', () => {
    for (const env of [{ ...s3Env, AGENTDB_ARTIFACT_STORE: 's3' }, s3Env]) {
      const settings = artifactStoreSettingsFromEnv(env);
      expect(settings.backend).toBe('s3');
      if (settings.backend === 's3') {
        expect(settings.objectStore).toMatchObject({
          endpoint: 'http://127.0.0.1:7070',
          bucket: 'artifacts',
          region: 'us-east-1',
          forcePathStyle: true,
        });
      }
    }
  });

  it('refuses incomplete or unknown settings without a temporary-directory fallback', () => {
    const cases: Array<Record<string, string>> = [
      {},
      { AGENTDB_ARTIFACT_STORE: '' },
      { AGENTDB_ARTIFACT_ROOT: root },
      { AGENTDB_ARTIFACT_STORE: 'filesystem' },
      { AGENTDB_ARTIFACT_STORE: 'filesystem', AGENTDB_ARTIFACT_ROOT: '   ' },
      { AGENTDB_ARTIFACT_STORE: 'filesystem', AGENTDB_ARTIFACT_ROOT: 'data/artifacts' },
      { AGENTDB_ARTIFACT_STORE: 'filesystem', AGENTDB_ARTIFACT_ROOT: './artifacts' },
      { AGENTDB_ARTIFACT_STORE: 'disk', AGENTDB_ARTIFACT_ROOT: root },
      { AGENTDB_ARTIFACT_STORE: 'minio', ...s3Env },
      { AGENTDB_ARTIFACT_STORE: 's3' },
      { AGENTDB_ARTIFACT_STORE: 's3', ...s3Env, AGENTDB_OBJECT_STORE_SECRET_KEY: '' },
    ];
    for (const env of cases) {
      let caught: unknown;
      try {
        artifactStoreSettingsFromEnv(env);
      } catch (error) {
        caught = error;
      }
      expect(caught, JSON.stringify(Object.keys(env))).toBeInstanceOf(ArtifactStoreError);
      expect((caught as ArtifactStoreError).code).toBe('invalid_config');
      expect((caught as ArtifactStoreError).message).not.toContain('do-not-print-this-secret');
      expect((caught as ArtifactStoreError).message).not.toContain(tmpdir());
    }
    expect(() => createConfiguredArtifactStoreAdapters({})).toThrow(ArtifactStoreError);
  });

  it('builds a filesystem backend on the configured root with the default limit', () => {
    const settings = artifactStoreSettingsFromEnv({
      AGENTDB_ARTIFACT_STORE: 'filesystem',
      AGENTDB_ARTIFACT_ROOT: root,
    });
    expect(createArtifactStoreBackend(settings).root).toBe(root);
    expect(DEFAULT_MAX_ARTIFACT_BYTES).toBe(100 * 1024 * 1024);
    expect(() => createFilesystemArtifactStore('relative/root')).toThrow(
      expect.objectContaining({ code: 'invalid_config' }),
    );
    expect(() => createFilesystemArtifactStore('')).toThrow(
      expect.objectContaining({ code: 'invalid_config' }),
    );
  });
});

describe('filesystem artifact root checks and readiness', () => {
  it('accepts a writable directory and leaves no probe file', async () => {
    await assertFilesystemArtifactRoot(root);
    expect(await readdir(root)).toEqual([]);
    expect(await createFilesystemReadinessProbe(root).check()).toEqual({ ready: true });
    expect(
      await createArtifactStoreReadinessProbe({ backend: 'filesystem', root }).check(),
    ).toEqual({ ready: true });
    expect(await readdir(root)).toEqual([]);
  });

  it('rejects a missing root, a file, and a relative path', async () => {
    const missing = join(parent, 'missing');
    const file = join(outside, 'secret');
    for (const [path, message] of [
      [missing, /does not exist/],
      [file, /not a directory/],
      ['relative/root', /absolute/],
      ['', /required/],
    ] as const) {
      await expect(assertFilesystemArtifactRoot(path)).rejects.toMatchObject({
        code: 'invalid_config',
        message: expect.stringMatching(message),
      });
      const readiness = await createFilesystemReadinessProbe(path).check();
      expect(readiness.ready).toBe(false);
      expect(readiness.detail).toMatch(message);
      expect(readiness.detail).not.toContain(parent);
    }
    await expect(createFilesystemArtifactStore(missing).reconcile()).rejects.toMatchObject({
      code: 'invalid_config',
    });
  });

  // root ignores directory permission bits, so the EACCES path cannot occur in a root container.
  it('rejects a root that is not writable', async () => {
    if (POSIX && process.getuid?.() !== 0) {
      await chmod(root, 0o500);
      await expect(assertFilesystemArtifactRoot(root)).rejects.toMatchObject({
        code: 'unavailable',
        message: expect.stringMatching(/not writable \(EACCES\)/),
      });
      const readiness = await createFilesystemReadinessProbe(root).check();
      expect(readiness).toEqual({ ready: false, detail: expect.stringMatching(/not writable/) });
      await expect(
        createFilesystemArtifactStore(root).write('t/a/g/1', Buffer.from('x')),
      ).rejects.toMatchObject({ code: 'unavailable' });
    }
  });
});

describe('filesystem artifact error mapping', () => {
  const systemError = (code: string) =>
    Object.assign(new Error(`${code}: failed, open '${join(parent, 'secret')}'`), { code });

  it.each([
    ['ENOENT', {}, 'not_found'],
    ['ENOTDIR', {}, 'not_found'],
    ['ENOENT', { missing: 'unavailable' as const }, 'unavailable'],
    ['ENOSPC', {}, 'storage_full'],
    ['EDQUOT', {}, 'storage_full'],
    ['ELOOP', {}, 'unavailable'],
    ['EACCES', {}, 'unavailable'],
    ['EIO', {}, 'unavailable'],
  ])('maps %s (%o) to %s without host paths', (code, options, expected) => {
    const mapped = mapFilesystemError(systemError(code), 'write', options);
    expect(mapped).toBeInstanceOf(ArtifactStoreError);
    expect(mapped.code).toBe(expected);
    expect(mapped.message).not.toContain(parent);
  });

  it('keeps artifact store errors and maps unknown failures to unavailable', () => {
    const original = new ArtifactStoreError('hash_mismatch', 'artifact hash mismatch');
    expect(mapFilesystemError(original, 'read')).toBe(original);
    expect(mapFilesystemError(new Error('opaque'), 'read').code).toBe('unavailable');
    expect(mapFilesystemError({ code: 'E../../x' }, 'read').message).not.toContain('/');
  });
});
