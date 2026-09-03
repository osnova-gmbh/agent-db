import { createHash } from 'node:crypto';
import { ArtifactStoreError } from './errors.js';

export async function collectBoundedBody(
  body: AsyncIterable<Uint8Array>,
  maxBytes: number,
): Promise<{ bytes: Buffer; sha256: string; size: number }> {
  const hash = createHash('sha256');
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of body) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.byteLength;
      if (size > maxBytes) {
        throw new ArtifactStoreError('size_exceeded', 'artifact body exceeds configured limit');
      }
      hash.update(buffer);
      chunks.push(buffer);
    }
  } catch (error) {
    if (error instanceof ArtifactStoreError) throw error;
    throw new ArtifactStoreError(
      'unavailable',
      error instanceof Error ? error.message : 'artifact read failed',
    );
  }
  return { bytes: Buffer.concat(chunks), sha256: hash.digest('hex'), size };
}

export function bytesToAsyncIterable(bytes: Uint8Array): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield bytes;
  })();
}
