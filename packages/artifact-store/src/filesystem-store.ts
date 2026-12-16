import { createHash, randomBytes } from 'node:crypto';
import { constants, type BigIntStats, type Stats } from 'node:fs';
import {
  link,
  lstat,
  mkdir,
  open,
  readdir,
  rename,
  stat,
  unlink,
  type FileHandle,
} from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ArtifactStoreError, mapFilesystemError } from './errors.js';
import { deleteLocalTenantPrefix } from './tenant-prefix.js';
import {
  PROBE_FILE_PREFIX,
  TEMP_FILE_PREFIX,
  TOMBSTONE_FILE_PREFIX,
  artifactHandleSegments,
  artifactPrefixSegments,
  isReservedEntryName,
  isSweepableEntryName,
  resolveArtifactPath,
  type ResolvedArtifactPath,
} from './paths.js';
import {
  assertExpectation,
  assertRunningSize,
  bytesToAsyncIterable,
  collectChunks,
  toBuffer,
  verifiedChunks,
} from './streaming.js';
import {
  DEFAULT_MAX_ARTIFACT_BYTES,
  type ArtifactDigest,
  type ArtifactExpectation,
  type ArtifactListEntry,
  type FilesystemArtifactStore,
  type FilesystemArtifactStoreOptions,
} from './types.js';

/**
 * API and coordinator processes may share one root, so a young temporary file can
 * belong to a write that is still in flight.
 */
export const DEFAULT_STALE_TEMP_AGE_MS = 15 * 60 * 1000;

const IS_WINDOWS = process.platform === 'win32';
const O_NOFOLLOW = constants.O_NOFOLLOW ?? 0;
const CREATE_EXCLUSIVE = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | O_NOFOLLOW;
const READ_ONLY = constants.O_RDONLY | O_NOFOLLOW;
const DIRECTORY_MODE = 0o700;
const FILE_MODE = 0o600;
const CHUNK_BYTES = 64 * 1024;

function systemCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

function isMissing(error: unknown): boolean {
  const code = systemCode(error);
  return code === 'ENOENT' || code === 'ENOTDIR';
}

function randomSuffix(): string {
  return randomBytes(12).toString('hex');
}

function notFound(): ArtifactStoreError {
  return new ArtifactStoreError('not_found', 'artifact missing');
}

function symlinkRefused(): ArtifactStoreError {
  return new ArtifactStoreError(
    'unavailable',
    'artifact path refused: symbolic link in storage path',
  );
}

async function lstatOrUndefined(path: string): Promise<Stats | undefined> {
  try {
    return await lstat(path);
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

/** Persists directory entries (renames, creations, removals). Unsupported on Windows. */
export async function fsyncDirectory(directory: string): Promise<void> {
  if (IS_WINDOWS) return;
  const handle = await open(directory, constants.O_RDONLY);
  try {
    await handle.sync();
  } catch (error) {
    const code = systemCode(error);
    if (code !== 'EINVAL' && code !== 'ENOTSUP' && code !== 'EBADF') throw error;
  } finally {
    await handle.close();
  }
}

async function writeFully(handle: FileHandle, buffer: Buffer): Promise<void> {
  let offset = 0;
  while (offset < buffer.byteLength) {
    const { bytesWritten } = await handle.write(buffer, offset, buffer.byteLength - offset);
    offset += bytesWritten;
  }
}

/** Reads an open file from the start without closing it. */
async function digestOpenFile(handle: FileHandle): Promise<ArtifactDigest> {
  const hash = createHash('sha256');
  const buffer = Buffer.allocUnsafe(CHUNK_BYTES);
  let size = 0;
  for (;;) {
    const { bytesRead } = await handle.read(buffer, 0, CHUNK_BYTES, size);
    if (bytesRead === 0) break;
    hash.update(buffer.subarray(0, bytesRead));
    size += bytesRead;
  }
  return { sha256: hash.digest('hex'), size };
}

/** Streams an open file and closes it when the consumer finishes or stops. */
async function* readOpenFile(handle: FileHandle): AsyncGenerator<Uint8Array, void, undefined> {
  try {
    for (;;) {
      const buffer = Buffer.allocUnsafe(CHUNK_BYTES);
      let bytesRead: number;
      try {
        ({ bytesRead } = await handle.read(buffer, 0, CHUNK_BYTES, null));
      } catch (error) {
        throw mapFilesystemError(error, 'read', { missing: 'unavailable' });
      }
      if (bytesRead === 0) return;
      yield buffer.subarray(0, bytesRead);
    }
  } finally {
    await handle.close().catch(() => undefined);
  }
}

async function* guardedBody(body: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
  try {
    yield* body;
  } catch (error) {
    if (error instanceof ArtifactStoreError) throw error;
    throw new ArtifactStoreError('unavailable', 'artifact body read failed');
  }
}

function sameIdentity(a: BigIntStats, b: BigIntStats): boolean {
  return a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs;
}

async function renameWithRetry(from: string, to: string): Promise<void> {
  // Windows reports transient sharing violations while another process renames
  // over or reads the same name; POSIX rename is atomic and never retried.
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = systemCode(error);
      const transient = code === 'EPERM' || code === 'EACCES' || code === 'EBUSY';
      if (!IS_WINDOWS || !transient || attempt >= 20) throw error;
      await delay(10 + attempt * 10);
    }
  }
}

/**
 * Checks that root is an absolute, existing, writable directory by creating,
 * syncing and removing a reserved probe file.
 */
export async function assertFilesystemArtifactRoot(root: string): Promise<void> {
  if (typeof root !== 'string' || !root.trim()) {
    throw new ArtifactStoreError('invalid_config', 'filesystem artifact root is required');
  }
  if (!isAbsolute(root)) {
    throw new ArtifactStoreError(
      'invalid_config',
      'filesystem artifact root must be an absolute path',
    );
  }
  let info: Stats;
  try {
    info = await stat(root);
  } catch (error) {
    if (isMissing(error)) {
      throw new ArtifactStoreError('invalid_config', 'filesystem artifact root does not exist');
    }
    throw mapFilesystemError(error, 'root check', { missing: 'unavailable' });
  }
  if (!info.isDirectory()) {
    throw new ArtifactStoreError('invalid_config', 'filesystem artifact root is not a directory');
  }
  const probe = join(root, `${PROBE_FILE_PREFIX}${randomSuffix()}`);
  let handle: FileHandle | undefined;
  try {
    handle = await open(probe, CREATE_EXCLUSIVE, FILE_MODE);
    await writeFully(handle, Buffer.from('agentdb artifact root probe\n'));
    await handle.sync();
  } catch (error) {
    const mapped = mapFilesystemError(error, 'root probe', { missing: 'unavailable' });
    if (mapped.code === 'storage_full') throw mapped;
    const code = systemCode(error)?.replace(/[^A-Z0-9_]/gi, '');
    throw new ArtifactStoreError(
      'unavailable',
      `filesystem artifact root is not writable${code ? ` (${code})` : ''}`,
    );
  } finally {
    await handle?.close().catch(() => undefined);
    await unlink(probe).catch(() => undefined);
  }
}

export function createFilesystemArtifactStore(
  root: string,
  options: FilesystemArtifactStoreOptions = {},
): FilesystemArtifactStore {
  if (typeof root !== 'string' || !root.trim()) {
    throw new ArtifactStoreError('invalid_config', 'filesystem artifact root is required');
  }
  if (!isAbsolute(root)) {
    throw new ArtifactStoreError(
      'invalid_config',
      'filesystem artifact root must be an absolute path',
    );
  }
  const maxBytes = options.maxArtifactBytes ?? DEFAULT_MAX_ARTIFACT_BYTES;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new ArtifactStoreError('invalid_config', 'maximum artifact size must be an integer');
  }
  const staleTempAgeMs = options.staleTempAgeMs ?? DEFAULT_STALE_TEMP_AGE_MS;
  const base = resolve(root);

  /**
   * Walks directory segments below the root, refusing symbolic links. In create
   * mode, missing directories are created with mode 0700; otherwise returns false
   * when a directory is missing.
   */
  async function walkDirectories(
    segments: readonly string[],
    mode: 'create' | 'existing',
  ): Promise<boolean> {
    let current = base;
    for (const segment of segments) {
      const next = join(current, segment);
      let info = await lstatOrUndefined(next);
      if (!info) {
        if (mode === 'existing') return false;
        try {
          await mkdir(next, { mode: DIRECTORY_MODE });
          await fsyncDirectory(current);
        } catch (error) {
          if (systemCode(error) !== 'EEXIST') throw error;
        }
        info = await lstat(next);
      }
      if (info.isSymbolicLink()) throw symlinkRefused();
      if (!info.isDirectory()) {
        if (mode === 'existing') return false;
        throw new ArtifactStoreError('unavailable', 'artifact path conflicts with an artifact');
      }
      current = next;
    }
    return true;
  }

  async function openArtifact(
    path: ResolvedArtifactPath,
  ): Promise<{ handle: FileHandle; info: BigIntStats }> {
    if (!(await walkDirectories(path.directories, 'existing'))) throw notFound();
    const entry = await lstatOrUndefined(path.file);
    if (!entry) throw notFound();
    if (entry.isSymbolicLink()) throw symlinkRefused();
    if (!entry.isFile()) throw notFound();
    const handle = await open(path.file, READ_ONLY);
    try {
      const info = await handle.stat({ bigint: true });
      if (!info.isFile()) throw notFound();
      return { handle, info };
    } catch (error) {
      await handle.close().catch(() => undefined);
      throw error;
    }
  }

  /** Streams a body into a fresh temporary file next to the destination. */
  async function stage(
    path: Pick<ResolvedArtifactPath, 'directories' | 'directory'>,
    body: AsyncIterable<Uint8Array>,
    expected: ArtifactExpectation,
  ): Promise<{ temp: string; digest: ArtifactDigest }> {
    await walkDirectories(path.directories, 'create');
    const temp = join(path.directory, `${TEMP_FILE_PREFIX}${randomSuffix()}`);
    const handle = await open(temp, CREATE_EXCLUSIVE, FILE_MODE);
    let staged = false;
    try {
      const hash = createHash('sha256');
      let size = 0;
      for await (const chunk of guardedBody(body)) {
        const buffer = toBuffer(chunk);
        if (buffer.byteLength === 0) continue;
        size += buffer.byteLength;
        if (size > maxBytes) {
          throw new ArtifactStoreError('size_exceeded', 'artifact body exceeds configured limit');
        }
        assertRunningSize(size, expected);
        hash.update(buffer);
        await writeFully(handle, buffer);
      }
      const digest = { sha256: hash.digest('hex'), size };
      assertExpectation(digest, expected);
      await handle.sync();
      await handle.close();
      staged = true;
      return { temp, digest };
    } finally {
      if (!staged) {
        await handle.close().catch(() => undefined);
        await unlink(temp).catch(() => undefined);
      }
    }
  }

  /** Atomically replaces the destination with a staged file and persists the rename. */
  async function commit(temp: string, path: ResolvedArtifactPath): Promise<void> {
    try {
      const existing = await lstatOrUndefined(path.file);
      if (existing?.isSymbolicLink()) throw symlinkRefused();
      if (existing?.isDirectory()) {
        throw new ArtifactStoreError('unavailable', 'artifact path conflicts with a directory');
      }
      await renameWithRetry(temp, path.file);
    } catch (error) {
      await unlink(temp).catch(() => undefined);
      throw error;
    }
    await fsyncDirectory(path.directory);
  }

  async function writeStream(
    handle: string,
    body: AsyncIterable<Uint8Array>,
    expected: ArtifactExpectation = {},
  ): Promise<ArtifactDigest> {
    const path = resolveArtifactPath(base, handle);
    try {
      const { temp, digest } = await stage(path, body, expected);
      await commit(temp, path);
      return digest;
    } catch (error) {
      throw mapFilesystemError(error, 'write', { missing: 'unavailable' });
    }
  }

  /** Puts a file at a tombstone name back, unless a newer artifact took its name. */
  async function restore(tombstone: string, file: string): Promise<void> {
    try {
      await link(tombstone, file);
    } catch (error) {
      if (systemCode(error) !== 'EEXIST' && !(await lstatOrUndefined(file))) {
        await rename(tombstone, file);
        return;
      }
    }
    await unlink(tombstone);
  }

  async function* listDirectory(
    directory: string,
    segments: readonly string[],
    prefix: string,
  ): AsyncGenerator<ArtifactListEntry> {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
      if (isMissing(error)) return;
      throw error;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (isReservedEntryName(entry.name) || entry.isSymbolicLink()) continue;
      const handle = [...segments, entry.name].join('/');
      try {
        artifactHandleSegments(handle);
      } catch {
        continue;
      }
      if (entry.isDirectory()) {
        if (handle.startsWith(prefix) || prefix.startsWith(`${handle}/`)) {
          yield* listDirectory(join(directory, entry.name), [...segments, entry.name], prefix);
        }
        continue;
      }
      if (!entry.isFile() || !handle.startsWith(prefix)) continue;
      const info = await lstatOrUndefined(join(directory, entry.name));
      if (!info?.isFile()) continue;
      yield { handle, size: info.size };
    }
  }

  async function sweepStaleFiles(
    sweepOptions: { readonly olderThanMs?: number } = {},
  ): Promise<number> {
    const cutoff = Date.now() - (sweepOptions.olderThanMs ?? staleTempAgeMs);
    let removed = 0;
    async function visit(directory: string): Promise<void> {
      let entries;
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch (error) {
        if (isMissing(error)) return;
        throw error;
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        const full = join(directory, entry.name);
        if (entry.isDirectory()) {
          if (!isReservedEntryName(entry.name)) await visit(full);
          continue;
        }
        if (!entry.isFile() || !isSweepableEntryName(entry.name)) continue;
        const info = await lstatOrUndefined(full);
        if (!info?.isFile() || info.mtimeMs > cutoff) continue;
        try {
          await unlink(full);
          removed += 1;
        } catch (error) {
          if (!isMissing(error)) throw error;
        }
      }
    }
    try {
      await visit(base);
    } catch (error) {
      throw mapFilesystemError(error, 'reconcile', { missing: 'unavailable' });
    }
    return removed;
  }

  const store: FilesystemArtifactStore = {
    root: base,
    async write(handle, bytes) {
      await writeStream(handle, bytesToAsyncIterable(bytes));
    },
    writeStream,
    async read(handle) {
      return collectChunks(await store.get(handle));
    },
    async put(body, metadata) {
      // A claimed digest must be a valid handle; staging then proves it equals the
      // computed one, so the file is always committed under the computed digest.
      if (metadata.sha256) resolveArtifactPath(base, metadata.sha256);
      try {
        const { temp, digest } = await stage({ directories: [], directory: base }, body, {
          sha256: metadata.sha256,
          size: metadata.size,
        });
        // A sha256 hex digest is one path segment, so it sits beside the staged file.
        await commit(temp, resolveArtifactPath(base, digest.sha256));
        return {
          handle: digest.sha256,
          sha256: digest.sha256,
          size: digest.size,
          mediaType: metadata.mediaType,
          classification: metadata.classification,
        };
      } catch (error) {
        throw mapFilesystemError(error, 'write', { missing: 'unavailable' });
      }
    },
    async get(handle, expected) {
      const path = resolveArtifactPath(base, handle);
      let opened: { handle: FileHandle; info: BigIntStats };
      try {
        opened = await openArtifact(path);
      } catch (error) {
        throw mapFilesystemError(error, 'read');
      }
      if (expected && Number(opened.info.size) !== expected.size) {
        await opened.handle.close().catch(() => undefined);
        throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
      }
      return verifiedChunks(readOpenFile(opened.handle), expected);
    },
    async verify(handle, expected) {
      const path = resolveArtifactPath(base, handle);
      let digest: ArtifactDigest;
      try {
        const opened = await openArtifact(path);
        try {
          if (Number(opened.info.size) !== expected.size) {
            throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
          }
          digest = await digestOpenFile(opened.handle);
        } finally {
          await opened.handle.close().catch(() => undefined);
        }
      } catch (error) {
        throw mapFilesystemError(error, 'verify');
      }
      if (digest.size !== expected.size) {
        throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
      }
      if (digest.sha256 !== expected.sha256) {
        throw new ArtifactStoreError('hash_mismatch', 'artifact hash mismatch');
      }
    },
    async head(handle) {
      const path = resolveArtifactPath(base, handle);
      try {
        if (!(await walkDirectories(path.directories, 'existing'))) throw notFound();
        const entry = await lstatOrUndefined(path.file);
        if (!entry) throw notFound();
        if (entry.isSymbolicLink()) throw symlinkRefused();
        if (!entry.isFile()) throw notFound();
        return { size: entry.size };
      } catch (error) {
        throw mapFilesystemError(error, 'head');
      }
    },
    async *list(prefix = '') {
      const segments = artifactPrefixSegments(prefix);
      try {
        if (!(await walkDirectories(segments, 'existing'))) return;
      } catch (error) {
        throw mapFilesystemError(error, 'list');
      }
      const entries = listDirectory(join(base, ...segments), segments, prefix);
      for (;;) {
        let next: IteratorResult<ArtifactListEntry>;
        try {
          next = await entries.next();
        } catch (error) {
          throw mapFilesystemError(error, 'list', { missing: 'unavailable' });
        }
        if (next.done) return;
        yield next.value;
      }
    },
    async deleteClaimed(input) {
      const path = resolveArtifactPath(base, input.handle);
      try {
        if (!(await walkDirectories(path.directories, 'existing'))) return;
        let opened: { handle: FileHandle; info: BigIntStats };
        try {
          opened = await openArtifact(path);
        } catch (error) {
          if (
            (error instanceof ArtifactStoreError && error.code === 'not_found') ||
            isMissing(error)
          ) {
            return;
          }
          throw error;
        }
        const identity = opened.info;
        try {
          if (input.expected) {
            const digest = await digestOpenFile(opened.handle);
            try {
              assertExpectation(digest, input.expected);
            } catch {
              throw new ArtifactStoreError(
                'fenced_delete',
                'artifact content does not match the claimed commitment',
              );
            }
          }
        } finally {
          await opened.handle.close().catch(() => undefined);
        }
        const tombstone = join(path.directory, `${TOMBSTONE_FILE_PREFIX}${randomSuffix()}`);
        try {
          await renameWithRetry(path.file, tombstone);
        } catch (error) {
          if (isMissing(error)) return;
          throw error;
        }
        const moved = await lstat(tombstone, { bigint: true });
        if (moved.isSymbolicLink() || !sameIdentity(identity, moved)) {
          await restore(tombstone, path.file);
          throw new ArtifactStoreError('fenced_delete', 'artifact changed before deletion');
        }
        await unlink(tombstone);
        await fsyncDirectory(path.directory);
      } catch (error) {
        throw mapFilesystemError(error, 'delete', { missing: 'unavailable' });
      }
    },
    async reconcile() {
      await assertFilesystemArtifactRoot(base);
      await sweepStaleFiles();
    },
    sweepStaleFiles,
    countTenantPrefix: async (tenantId) =>
      (await deleteLocalTenantPrefix(base, tenantId, false)).deleted,
    deleteTenantPrefix: (tenantId) => deleteLocalTenantPrefix(base, tenantId),
    async close() {
      return;
    },
  };
  return store;
}
