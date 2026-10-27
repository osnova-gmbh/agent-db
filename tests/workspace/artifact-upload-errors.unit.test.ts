import { describe, expect, it } from 'vitest';
import type { ApiArtifactTransferPort } from '@agentdb/application';
import { ArtifactStoreError } from '../../packages/artifact-store/src/errors.ts';
import { writeArtifactUpload } from '../../services/api/src/artifact-upload.ts';
import { HttpCommandError } from '../../services/api/src/errors.ts';

function transfer(writeHandle: ApiArtifactTransferPort['writeHandle']): ApiArtifactTransferPort {
  const unused = async (): Promise<never> => {
    throw new Error('unused transfer operation');
  };
  return {
    capability: 'api-artifact-transfer',
    writeHandle,
    put: unused,
    get: unused,
    verifyHandle: unused,
  };
}

async function* bytes(): AsyncIterable<Uint8Array> {
  yield Buffer.from('fixture');
}

describe('incoming artifact upload error boundary', () => {
  it.each(['hash_mismatch', 'size_mismatch'] as const)(
    'rejects caller %s as input validation',
    async (code) => {
      await expect(
        writeArtifactUpload(
          transfer(async () => {
            throw new ArtifactStoreError(code, 'private storage diagnostic');
          }),
          'fixture',
          bytes(),
          {},
        ),
      ).rejects.toMatchObject({
        code: 'validation_failed',
        message: 'artifact commitment',
      });
    },
  );

  it.each(['unavailable', 'invalid_config', 'fenced_delete'] as const)(
    'preserves storage %s instead of blaming input',
    async (code) => {
      const failure = new ArtifactStoreError(code, 'private storage diagnostic');
      await expect(
        writeArtifactUpload(
          transfer(async () => {
            throw failure;
          }),
          'fixture',
          bytes(),
          {},
        ),
      ).rejects.toBe(failure);
    },
  );

  it('preserves its own size rejection when storage wraps the body failure', async () => {
    const inputFailure = new HttpCommandError('validation_failed', 'artifact size mismatch');
    async function* invalid(): AsyncIterable<Uint8Array> {
      yield Buffer.from('long');
      throw inputFailure;
    }
    const artifacts = transfer(async (_handle, body) => {
      try {
        for await (const chunk of body) expect(chunk).toBeInstanceOf(Uint8Array);
      } catch {
        throw new ArtifactStoreError('unavailable', 'wrapped stream failure');
      }
      throw new Error('Expected invalid body');
    });
    await expect(writeArtifactUpload(artifacts, 'fixture', invalid(), {})).rejects.toBe(
      inputFailure,
    );
  });

  it('does not turn an unexpected stream fault into input validation', async () => {
    const storageFailure = new ArtifactStoreError('unavailable', 'wrapped unexpected body failure');
    async function* invalid(): AsyncIterable<Uint8Array> {
      yield Buffer.from('partial');
      throw new Error('unexpected stream fault');
    }
    const artifacts = transfer(async (_handle, body) => {
      try {
        for await (const chunk of body) expect(chunk).toBeInstanceOf(Uint8Array);
      } catch {
        throw storageFailure;
      }
      throw new Error('Expected a failed stream');
    });
    await expect(writeArtifactUpload(artifacts, 'fixture', invalid(), {})).rejects.toBe(
      storageFailure,
    );
  });

  it('preserves the successful write commitment', async () => {
    const commitment = { sha256: 'a'.repeat(64), size: 7 };
    const artifacts = transfer(async (handle, body, expected) => {
      expect(handle).toBe('fixture');
      expect(expected).toEqual(commitment);
      const chunks: Uint8Array[] = [];
      for await (const chunk of body) chunks.push(chunk);
      expect(Buffer.concat(chunks).toString()).toBe('fixture');
      return commitment;
    });
    await expect(writeArtifactUpload(artifacts, 'fixture', bytes(), commitment)).resolves.toBe(
      commitment,
    );
  });
});
