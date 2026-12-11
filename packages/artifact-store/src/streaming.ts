import { createHash } from 'node:crypto';
import { ArtifactStoreError } from './errors.js';
import type { ArtifactDigest, ArtifactExpectation } from './types.js';

export function toBuffer(chunk: Uint8Array): Buffer {
  return Buffer.isBuffer(chunk)
    ? chunk
    : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
}

export async function collectBoundedBody(
  body: AsyncIterable<Uint8Array>,
  maxBytes: number,
  expected: ArtifactExpectation = {},
): Promise<{ bytes: Buffer; sha256: string; size: number }> {
  const hash = createHash('sha256');
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of body) {
      const buffer = toBuffer(chunk);
      size += buffer.byteLength;
      if (size > maxBytes) {
        throw new ArtifactStoreError('size_exceeded', 'artifact body exceeds configured limit');
      }
      assertRunningSize(size, expected);
      hash.update(buffer);
      chunks.push(buffer);
    }
  } catch (error) {
    if (error instanceof ArtifactStoreError) throw error;
    throw new ArtifactStoreError('unavailable', 'artifact body read failed');
  }
  return { bytes: Buffer.concat(chunks), sha256: hash.digest('hex'), size };
}

export function bytesToAsyncIterable(bytes: Uint8Array): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield bytes;
  })();
}

/** Throws when a completed body does not satisfy an optional commitment. */
export function assertExpectation(actual: ArtifactDigest, expected: ArtifactExpectation): void {
  if (expected.sha256 && expected.sha256 !== actual.sha256) {
    throw new ArtifactStoreError('hash_mismatch', 'artifact hash mismatch');
  }
  if (expected.size !== undefined && expected.size > 0 && expected.size !== actual.size) {
    throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
  }
}

/** Throws as soon as a running byte count can no longer satisfy an optional commitment. */
export function assertRunningSize(size: number, expected: ArtifactExpectation): void {
  if (expected.size !== undefined && expected.size > 0 && size > expected.size) {
    throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
  }
}

/**
 * Passes chunks through while hashing them. With an expectation, the final chunk is
 * held back until size and digest match, so a consumer never receives the complete
 * body of a corrupted artifact.
 */
export async function* verifiedChunks(
  source: AsyncIterable<Uint8Array>,
  expected: ArtifactDigest | undefined,
): AsyncGenerator<Uint8Array, void, undefined> {
  if (!expected) {
    yield* source;
    return;
  }
  const hash = createHash('sha256');
  let size = 0;
  let pending: Buffer | undefined;
  for await (const chunk of source) {
    const buffer = toBuffer(chunk);
    if (buffer.byteLength === 0) continue;
    size += buffer.byteLength;
    if (size > expected.size) {
      throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
    }
    hash.update(buffer);
    if (pending) yield pending;
    pending = buffer;
  }
  if (size !== expected.size) {
    throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
  }
  if (hash.digest('hex') !== expected.sha256) {
    throw new ArtifactStoreError('hash_mismatch', 'artifact hash mismatch');
  }
  if (pending) yield pending;
}

export async function collectChunks(source: AsyncIterable<Uint8Array>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of source) chunks.push(toBuffer(chunk));
  return Buffer.concat(chunks);
}
