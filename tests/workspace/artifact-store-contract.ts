import { createHash, randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ArtifactStoreBackend } from '../../packages/artifact-store/src/index.ts';

export interface ArtifactStoreContractFixture {
  readonly store: ArtifactStoreBackend;
  /** Replaces the stored bytes of a handle out of band, bypassing the store. */
  corrupt(handle: string, bytes: Uint8Array): Promise<void>;
  cleanup(): Promise<void>;
}

export type ArtifactStoreContractFactory = (options: {
  maxArtifactBytes?: number;
}) => Promise<ArtifactStoreContractFixture>;

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Yields a body in several chunks so streaming paths see more than one chunk. */
export async function* chunked(bytes: Uint8Array, chunkSize = 4096): AsyncIterable<Uint8Array> {
  for (let offset = 0; offset < bytes.byteLength; offset += chunkSize) {
    yield bytes.subarray(offset, Math.min(offset + chunkSize, bytes.byteLength));
  }
}

export async function collect(body: AsyncIterable<Uint8Array>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

function payload(size: number, seed: number): Buffer {
  const bytes = Buffer.alloc(size);
  for (let index = 0; index < size; index += 1) bytes[index] = (index * 31 + seed) & 0xff;
  return bytes;
}

function claim(handle: string, expected?: { sha256?: string; size?: number }) {
  return {
    handle,
    retentionClaimId: randomUUID(),
    auditId: randomUUID(),
    ...(expected ? { expected } : {}),
  };
}

const metadata = { mediaType: 'application/octet-stream', classification: 'internal' } as const;

/** Handles every backend refuses: traversal, absolute, encoded, separators and reserved names. */
export const INVALID_HANDLES: readonly string[] = [
  '',
  '.',
  '..',
  '../escape',
  'a/../../escape',
  'a/./b',
  '/absolute',
  '//server/share',
  'a//b',
  'a/',
  '.hidden',
  'a/.tmp-abc',
  'a\\b',
  '..\\escape',
  'C:/escape',
  'C:escape',
  'c:\\escape',
  'a%2Fb',
  '%2e%2e/escape',
  '..%2fescape',
  'a/b\0',
  'nul',
  'a/CON.txt',
  'a b',
  'a/b.',
  'x'.repeat(1025),
];

export const INVALID_PREFIXES: readonly string[] = [
  '/',
  '../',
  'a/../',
  '/absolute/',
  'a//',
  '.hidden/',
  'a\\b',
  'a/b\0',
  'C:/',
  '%2e%2e/',
];

async function drain(entries: AsyncIterable<unknown>): Promise<void> {
  for await (const entry of entries) void entry;
}

/**
 * Behaviour every artifact store backend must share. Uses only the public backend
 * interface plus the fixture's out-of-band corruption hook.
 */
export function describeArtifactStoreContract(
  name: string,
  factory: ArtifactStoreContractFactory,
): void {
  describe(`${name} artifact store contract`, () => {
    let fixture: ArtifactStoreContractFixture;
    let store: ArtifactStoreBackend;
    const tenant = () => `t/${randomUUID()}`;
    const handleIn = (prefix: string, generation = 1) =>
      `${prefix}/u/${randomUUID()}/g/${generation}`;

    beforeEach(async () => {
      fixture = await factory({});
      store = fixture.store;
    });

    afterEach(async () => {
      await fixture.cleanup();
    });

    it('round-trips put and get by content hash', async () => {
      const body = payload(70_000, 1);
      const sha256 = sha256Hex(body);
      const stored = await store.put(chunked(body), { sha256: '', size: 0, ...metadata });
      expect(stored).toMatchObject({ handle: sha256, sha256, size: body.length, ...metadata });
      expect(await collect(await store.get(stored.handle))).toEqual(body);
      const again = await store.put(chunked(body), { sha256, size: body.length, ...metadata });
      expect(again.handle).toBe(sha256);
      await store.verify(sha256, { sha256, size: body.length });
    });

    it('round-trips write, writeStream and read', async () => {
      const prefix = tenant();
      const small = payload(1234, 2);
      const handle = handleIn(prefix);
      await store.write(handle, small);
      expect(Buffer.from(await store.read(handle))).toEqual(small);

      const large = payload(200_000, 3);
      const streamed = handleIn(prefix, 2);
      const digest = await store.writeStream(streamed, chunked(large, 8192), {
        sha256: sha256Hex(large),
        size: large.length,
      });
      expect(digest).toEqual({ sha256: sha256Hex(large), size: large.length });
      expect(Buffer.from(await store.read(streamed))).toEqual(large);
      expect(
        await collect(await store.get(streamed, { sha256: digest.sha256, size: digest.size })),
      ).toEqual(large);

      const empty = handleIn(prefix, 3);
      await store.write(empty, new Uint8Array());
      expect((await store.read(empty)).byteLength).toBe(0);
      await store.verify(empty, { sha256: sha256Hex(new Uint8Array()), size: 0 });
    });

    it('verifies stored content and reports head metadata', async () => {
      const body = payload(5000, 4);
      const handle = handleIn(tenant());
      await store.write(handle, body);
      await store.verify(handle, { sha256: sha256Hex(body), size: body.length });
      const head = await store.head(handle);
      expect(head.size).toBe(body.length);
      if (head.sha256 !== undefined) expect(head.sha256).toBe(sha256Hex(body));
    });

    it('lists stored artifacts by handle prefix', async () => {
      const prefix = tenant();
      const uploadA = randomUUID();
      const uploadB = randomUUID();
      const entries = [
        { handle: `${prefix}/u/${uploadA}/g/1`, size: 10 },
        { handle: `${prefix}/u/${uploadA}/g/2`, size: 20 },
        { handle: `${prefix}/u/${uploadB}/g/1`, size: 30 },
      ];
      for (const [index, entry] of entries.entries()) {
        await store.write(entry.handle, payload(entry.size, index));
      }
      const other = handleIn(tenant());
      await store.write(other, payload(5, 9));

      const listed = async (listPrefix: string) => {
        const found: Array<{ handle: string; size: number }> = [];
        for await (const entry of store.list(listPrefix)) {
          found.push({ handle: entry.handle, size: entry.size });
        }
        return found.sort((a, b) => a.handle.localeCompare(b.handle));
      };
      const sorted = [...entries].sort((a, b) => a.handle.localeCompare(b.handle));
      expect(await listed(`${prefix}/`)).toEqual(sorted);
      expect(await listed(`${prefix}/u/${uploadA}/`)).toEqual(
        sorted.filter((entry) => entry.handle.includes(uploadA)),
      );
      expect(await listed(`${prefix}/u/${uploadA.slice(0, 8)}`)).toEqual(
        sorted.filter((entry) => entry.handle.includes(uploadA)),
      );
      expect(await listed(`${tenant()}/`)).toEqual([]);
    });

    it('deletes claimed artifacts conditionally', async () => {
      const prefix = tenant();
      const body = payload(4096, 5);
      const handle = handleIn(prefix);
      await store.write(handle, body);
      await store.deleteClaimed(claim(handle));
      await expect(store.head(handle)).rejects.toMatchObject({ code: 'not_found' });
      await store.deleteClaimed(claim(handle));

      const guarded = handleIn(prefix, 2);
      await store.write(guarded, body);
      await expect(
        store.deleteClaimed(claim(guarded, { sha256: sha256Hex(payload(4096, 6)) })),
      ).rejects.toMatchObject({ code: 'fenced_delete' });
      expect(Buffer.from(await store.read(guarded))).toEqual(body);
      await expect(
        store.deleteClaimed(claim(guarded, { size: body.length + 1 })),
      ).rejects.toMatchObject({ code: 'fenced_delete' });
      await store.deleteClaimed(claim(guarded, { sha256: sha256Hex(body), size: body.length }));
      await expect(store.head(guarded)).rejects.toMatchObject({ code: 'not_found' });
    });

    it('reports missing artifacts as not_found', async () => {
      const handle = handleIn(tenant());
      await expect(store.get(handle)).rejects.toMatchObject({ code: 'not_found' });
      await expect(store.read(handle)).rejects.toMatchObject({ code: 'not_found' });
      await expect(store.head(handle)).rejects.toMatchObject({ code: 'not_found' });
      await expect(
        store.verify(handle, { sha256: sha256Hex(new Uint8Array()), size: 0 }),
      ).rejects.toMatchObject({ code: 'not_found' });
    });

    it('rejects hash mismatches without storing or yielding corrupted content', async () => {
      const body = payload(30_000, 7);
      const wrongSha = sha256Hex(payload(30_000, 8));
      await expect(
        store.put(chunked(body), { sha256: wrongSha, size: body.length, ...metadata }),
      ).rejects.toMatchObject({ code: 'hash_mismatch' });
      await expect(store.head(wrongSha)).rejects.toMatchObject({ code: 'not_found' });

      const prefix = tenant();
      const rejected = handleIn(prefix);
      await expect(
        store.writeStream(rejected, chunked(body), { sha256: wrongSha }),
      ).rejects.toMatchObject({ code: 'hash_mismatch' });
      await expect(store.head(rejected)).rejects.toMatchObject({ code: 'not_found' });

      const handle = handleIn(prefix, 2);
      await store.write(handle, body);
      await expect(
        store.verify(handle, { sha256: wrongSha, size: body.length }),
      ).rejects.toMatchObject({ code: 'hash_mismatch' });

      const corrupted = Buffer.from(body);
      corrupted[corrupted.length - 1] ^= 0xff;
      await fixture.corrupt(handle, corrupted);
      const expected = { sha256: sha256Hex(body), size: body.length };
      await expect(store.verify(handle, expected)).rejects.toMatchObject({
        code: 'hash_mismatch',
      });
      let received = 0;
      await expect(
        (async () => {
          for await (const chunk of await store.get(handle, expected)) received += chunk.byteLength;
        })(),
      ).rejects.toMatchObject({ code: 'hash_mismatch' });
      expect(received).toBeLessThan(body.length);
    });

    it('rejects size mismatches', async () => {
      const body = payload(20_000, 9);
      const sha256 = sha256Hex(body);
      const prefix = tenant();
      const rejected = handleIn(prefix);
      await expect(
        store.writeStream(rejected, chunked(body), { size: body.length - 1 }),
      ).rejects.toMatchObject({ code: 'size_mismatch' });
      await expect(store.head(rejected)).rejects.toMatchObject({ code: 'not_found' });
      await expect(
        store.writeStream(rejected, chunked(body), { size: body.length + 1 }),
      ).rejects.toMatchObject({ code: 'size_mismatch' });
      await expect(store.head(rejected)).rejects.toMatchObject({ code: 'not_found' });
      await expect(
        store.put(chunked(body), { sha256: '', size: body.length + 1, ...metadata }),
      ).rejects.toMatchObject({ code: 'size_mismatch' });

      const handle = handleIn(prefix, 2);
      await store.write(handle, body);
      await expect(store.verify(handle, { sha256, size: body.length + 1 })).rejects.toMatchObject({
        code: 'size_mismatch',
      });
      await expect(
        (async () => collect(await store.get(handle, { sha256, size: body.length + 1 })))(),
      ).rejects.toMatchObject({ code: 'size_mismatch' });
    });

    it('rejects invalid handles and prefixes with invalid_handle', async () => {
      const body = payload(16, 12);
      const digest = { sha256: sha256Hex(body), size: body.length };
      const invalid = { code: 'invalid_handle' };
      for (const handle of INVALID_HANDLES) {
        await expect(store.write(handle, body), handle).rejects.toMatchObject(invalid);
        await expect(store.writeStream(handle, chunked(body)), handle).rejects.toMatchObject(
          invalid,
        );
        await expect(store.read(handle), handle).rejects.toMatchObject(invalid);
        await expect(store.get(handle), handle).rejects.toMatchObject(invalid);
        await expect(store.head(handle), handle).rejects.toMatchObject(invalid);
        await expect(store.verify(handle, digest), handle).rejects.toMatchObject(invalid);
        await expect(store.deleteClaimed(claim(handle)), handle).rejects.toMatchObject(invalid);
        if (handle) {
          await expect(
            store.put(chunked(body), { sha256: handle, size: body.length, ...metadata }),
            handle,
          ).rejects.toMatchObject(invalid);
        }
      }
      for (const prefix of INVALID_PREFIXES) {
        await expect(drain(store.list(prefix)), prefix).rejects.toMatchObject(invalid);
      }
      const all: string[] = [];
      for await (const entry of store.list()) all.push(entry.handle);
      expect(all).toEqual([]);
    });

    it('replaces an artifact on overwrite and treats directory-like handles as missing', async () => {
      const prefix = tenant();
      const handle = handleIn(prefix);
      const first = payload(3000, 13);
      const second = payload(1000, 14);
      await store.write(handle, first);
      await store.write(handle, second);
      expect(Buffer.from(await store.read(handle))).toEqual(second);
      expect((await store.head(handle)).size).toBe(second.length);
      await store.verify(handle, { sha256: sha256Hex(second), size: second.length });

      const parent = handle.slice(0, handle.lastIndexOf('/'));
      await expect(store.head(parent)).rejects.toMatchObject({ code: 'not_found' });
      await expect(store.get(parent)).rejects.toMatchObject({ code: 'not_found' });
      await store.deleteClaimed(claim(parent));
      expect(Buffer.from(await store.read(handle))).toEqual(second);
    });

    it('stores nothing when the body fails part way', async () => {
      const handle = handleIn(tenant());
      async function* failing(): AsyncIterable<Uint8Array> {
        yield payload(8192, 15);
        throw new Error('client disconnected');
      }
      await expect(store.writeStream(handle, failing())).rejects.toMatchObject({
        code: 'unavailable',
      });
      await expect(store.head(handle)).rejects.toMatchObject({ code: 'not_found' });
    });

    it('enforces the configured maximum artifact size', async () => {
      const limited = await factory({ maxArtifactBytes: 1024 });
      try {
        const prefix = tenant();
        const atLimit = handleIn(prefix);
        await limited.store.write(atLimit, payload(1024, 10));
        expect((await limited.store.head(atLimit)).size).toBe(1024);

        const tooLarge = payload(4096, 11);
        await expect(
          limited.store.put(chunked(tooLarge, 512), { sha256: '', size: 0, ...metadata }),
        ).rejects.toMatchObject({ code: 'size_exceeded' });
        await expect(limited.store.head(sha256Hex(tooLarge))).rejects.toMatchObject({
          code: 'not_found',
        });
        const rejected = handleIn(prefix, 2);
        await expect(
          limited.store.writeStream(rejected, chunked(tooLarge, 512)),
        ).rejects.toMatchObject({ code: 'size_exceeded' });
        await expect(limited.store.head(rejected)).rejects.toMatchObject({ code: 'not_found' });
      } finally {
        await limited.cleanup();
      }
    });
  });
}
