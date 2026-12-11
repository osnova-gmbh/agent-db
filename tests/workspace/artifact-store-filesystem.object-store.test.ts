import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, open, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ArtifactStoreError,
  DEFAULT_STALE_TEMP_AGE_MS,
  assertFilesystemArtifactRoot,
  createFilesystemArtifactStore,
  createFilesystemReadinessProbe,
} from '../../packages/artifact-store/src/index.ts';
import {
  chunked,
  collect,
  describeArtifactStoreContract,
  sha256Hex,
} from './artifact-store-contract.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const isWindows = process.platform === 'win32';

async function tempRoot(label: string): Promise<string> {
  return mkdtemp(join(tmpdir(), `agentdb-fs-artifacts-${label}-`));
}

/** Lists every file below root as a relative POSIX path. */
async function filesBelow(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).split('\\').join('/'))
    .sort();
}

/** Writes to path until the filesystem refuses even a single byte. */
async function fillFilesystem(path: string): Promise<void> {
  const file = await open(path, 'w');
  try {
    for (let size = 64 * 1024; size >= 1; size = Math.floor(size / 2)) {
      const chunk = Buffer.alloc(size, 0x7a);
      for (;;) {
        try {
          await file.write(chunk);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOSPC') throw error;
          break;
        }
      }
    }
  } finally {
    await file.close();
  }
}

function handleFor(generation = 1): string {
  return `t/${randomUUID()}/u/${randomUUID()}/g/${generation}`;
}

describeArtifactStoreContract('filesystem', async (options) => {
  const root = await tempRoot('contract');
  const store = createFilesystemArtifactStore(
    root,
    options.maxArtifactBytes === undefined ? {} : { maxArtifactBytes: options.maxArtifactBytes },
  );
  return {
    store,
    async corrupt(handle, bytes) {
      await writeFile(join(root, ...handle.split('/')), bytes);
    },
    async cleanup() {
      await store.close();
      await rm(root, { recursive: true, force: true });
    },
  };
});

describe('filesystem artifact store crash safety', () => {
  it.skipIf(isWindows)(
    'leaves only a temporary file when the writer is killed mid-write',
    async () => {
      const entry = join(repoRoot, 'packages/artifact-store/dist/index.js');
      expect(existsSync(entry), 'build @agentdb/artifact-store before this suite').toBe(true);
      const root = await tempRoot('crash');
      try {
        const handle = handleFor();
        const child = spawn(
          process.execPath,
          [join(repoRoot, 'tests/fixtures/artifact-store/slow-writer.mjs'), entry, root, handle],
          { stdio: ['ignore', 'pipe', 'pipe'] },
        );
        let stderr = '';
        child.stderr.on('data', (data: Buffer) => (stderr += data.toString()));
        const exited = new Promise<NodeJS.Signals | number | null>((resolveExit) =>
          child.on('exit', (code, signal) => resolveExit(signal ?? code)),
        );
        await new Promise<void>((resolveStarted, rejectStarted) => {
          child.stdout.on('data', (data: Buffer) => {
            if (data.toString().includes('streaming')) resolveStarted();
          });
          child.on('exit', () => rejectStarted(new Error(`writer exited early: ${stderr}`)));
        });

        const during = await filesBelow(root);
        expect(during).toHaveLength(1);
        expect(during[0]).toMatch(/\/\.tmp-[0-9a-f]+$/);

        child.kill('SIGKILL');
        expect(await exited).toBe('SIGKILL');

        const store = createFilesystemArtifactStore(root);
        await expect(store.head(handle)).rejects.toMatchObject({ code: 'not_found' });
        expect(existsSync(join(root, ...handle.split('/')))).toBe(false);
        expect(await filesBelow(root)).toEqual(during);

        // A fresh temporary file may belong to an in-flight write; reconcile keeps it.
        await store.reconcile();
        expect(await filesBelow(root)).toEqual(during);

        // Once older than the stale threshold, reconcile removes it.
        const aged = new Date(Date.now() - DEFAULT_STALE_TEMP_AGE_MS - 60_000);
        await utimes(join(root, ...during[0]!.split('/')), aged, aged);
        await store.reconcile();
        expect(await filesBelow(root)).toEqual([]);
        await expect(store.head(handle)).rejects.toMatchObject({ code: 'not_found' });
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );
});

describe('filesystem artifact store concurrency', () => {
  async function* slowly(bytes: Buffer): AsyncIterable<Uint8Array> {
    for await (const chunk of chunked(bytes, 16 * 1024)) {
      await new Promise((resolveTick) => setImmediate(resolveTick));
      yield chunk;
    }
  }

  it('keeps exactly one complete version when two writers race on a handle', async () => {
    const root = await tempRoot('writers');
    const store = createFilesystemArtifactStore(root);
    try {
      for (let round = 0; round < 5; round += 1) {
        const handle = handleFor(round);
        const first = Buffer.alloc(512 * 1024, 0x41 + round);
        const second = Buffer.alloc(512 * 1024 - 7, 0x61 + round);
        await Promise.all([
          store.writeStream(handle, slowly(first)),
          store.writeStream(handle, slowly(second)),
        ]);
        const stored = Buffer.from(await store.read(handle));
        const winner = stored.equals(first) ? first : second;
        expect(stored.equals(winner)).toBe(true);
        await store.verify(handle, { sha256: sha256Hex(winner), size: winner.length });
      }
      expect((await filesBelow(root)).filter((file) => file.includes('/.'))).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('never returns partial content when a delete races a read', async () => {
    const root = await tempRoot('delete-read');
    const store = createFilesystemArtifactStore(root);
    try {
      const body = Buffer.alloc(1024 * 1024);
      for (let index = 0; index < body.length; index += 1) body[index] = index & 0xff;
      const outcomes = new Set<string>();
      for (let round = 0; round < 20; round += 1) {
        const handle = handleFor(round);
        await store.write(handle, body);
        const read = (async () => {
          try {
            return await collect(await store.get(handle));
          } catch (error) {
            return error;
          }
        })();
        const deleted = store.deleteClaimed({
          handle,
          retentionClaimId: randomUUID(),
          auditId: randomUUID(),
        });
        const [outcome] = await Promise.all([read, deleted]);
        if (outcome instanceof ArtifactStoreError) {
          expect(outcome.code).toBe('not_found');
          outcomes.add('not_found');
        } else {
          expect(Buffer.isBuffer(outcome) && outcome.equals(body)).toBe(true);
          outcomes.add('complete');
        }
        await expect(store.head(handle)).rejects.toMatchObject({ code: 'not_found' });
      }
      expect(outcomes.size).toBeGreaterThan(0);

      // A reader that already holds the file keeps receiving the complete body.
      const handle = handleFor(99);
      await store.write(handle, body);
      const iterator = (await store.get(handle))[Symbol.asyncIterator]();
      const first = await iterator.next();
      expect(first.done).toBe(false);
      await store.deleteClaimed({ handle, retentionClaimId: randomUUID(), auditId: randomUUID() });
      await expect(store.head(handle)).rejects.toMatchObject({ code: 'not_found' });
      const chunks = [Buffer.from(first.value!)];
      for (let next = await iterator.next(); !next.done; next = await iterator.next()) {
        chunks.push(Buffer.from(next.value));
      }
      expect(Buffer.concat(chunks).equals(body)).toBe(true);
      expect(await filesBelow(root)).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('filesystem artifact store disk full', () => {
  const smallRoot = process.env['AGENTDB_TEST_SMALL_FS_ROOT'];

  if (!smallRoot && process.env['CI']) {
    it('requires AGENTDB_TEST_SMALL_FS_ROOT on CI', () => {
      throw new Error(
        'AGENTDB_TEST_SMALL_FS_ROOT must point to a small dedicated filesystem (for example a 2 MiB tmpfs) on CI',
      );
    });
    return;
  }

  it.skipIf(!smallRoot)(
    'reports storage_full and leaves neither the artifact nor a temporary file',
    async () => {
      const root = await mkdtemp(join(smallRoot!, 'artifacts-'));
      try {
        const store = createFilesystemArtifactStore(root);
        const handle = handleFor();
        const body = Buffer.alloc(8 * 1024 * 1024, 0x5a);
        await expect(store.writeStream(handle, chunked(body, 64 * 1024))).rejects.toMatchObject({
          code: 'storage_full',
        });
        await expect(store.head(handle)).rejects.toMatchObject({ code: 'not_found' });
        expect(await filesBelow(root)).toEqual([]);

        // The store keeps working once space is available.
        const small = Buffer.from('fits');
        await store.write(handle, small);
        expect(Buffer.from(await store.read(handle))).toEqual(small);

        // With no space left, the root check and the readiness probe report storage_full.
        const filler = join(root, 'filler');
        await fillFilesystem(filler);
        await expect(assertFilesystemArtifactRoot(root)).rejects.toMatchObject({
          code: 'storage_full',
        });
        const readiness = await createFilesystemReadinessProbe(root).check();
        expect(readiness.ready).toBe(false);
        expect(readiness.detail).toMatch(/storage full/);
        await expect(store.write(handleFor(2), Buffer.alloc(64 * 1024, 1))).rejects.toMatchObject({
          code: 'storage_full',
        });
        expect((await filesBelow(root)).filter((file) => file.includes('/.'))).toEqual([]);
        await rm(filler);
        await assertFilesystemArtifactRoot(root);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );
});
