import type { ApiArtifactTransferPort, ApiRequestUnitOfWorkPort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

type UploadAllocation = {
  handle?: string;
  sha256?: string | null;
  byteLength?: number | null;
  lifecycle?: string;
  expiresAt?: string;
  expired?: boolean;
};

export async function handleArtifactUploadFinalize(input: {
  uploadId: string;
  sha256: string;
  byteLength: number;
  identity: RequestIdentity;
  idempotencyKey: string;
  unitOfWork: ApiRequestUnitOfWorkPort;
  artifacts: ApiArtifactTransferPort;
}): Promise<unknown> {
  const allocation = (await input.unitOfWork.run(input.identity, async (scope) =>
    scope.queries.execute({
      name: 'artifacts.upload.get',
      input: { uploadId: input.uploadId },
    }),
  )) as UploadAllocation;
  const handle = allocation.handle;
  if (!handle) {
    throw new HttpCommandError('not_found', 'upload');
  }
  if (allocation.lifecycle === 'allocated') {
    // Use the database clock and reject an expired lease before touching storage.
    if (allocation.expired === true) {
      throw new HttpCommandError('invalid_transition', 'upload lease');
    }
    if (allocation.sha256 && allocation.sha256 !== input.sha256) {
      throw new HttpCommandError('validation_failed', 'hash mismatch');
    }
    if (
      allocation.byteLength !== undefined &&
      allocation.byteLength !== null &&
      allocation.byteLength !== input.byteLength
    ) {
      throw new HttpCommandError('validation_failed', 'size mismatch');
    }
    try {
      await input.artifacts.verifyHandle(handle, {
        sha256: input.sha256,
        size: input.byteLength,
      });
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : undefined;
      if (code === 'hash_mismatch' || code === 'size_mismatch') {
        throw new HttpCommandError(
          'validation_failed',
          error instanceof Error ? error.message : 'artifact verification failed',
        );
      }
      // A missing object cannot satisfy a finalized content commitment.
      throw error;
    }
  }
  return input.unitOfWork.run(input.identity, async (scope) =>
    scope.commands.execute({
      name: 'artifacts.finalize',
      input: {
        uploadId: input.uploadId,
        sha256: input.sha256,
        byteLength: input.byteLength,
        idempotencyKey: input.idempotencyKey,
      },
    }),
  );
}
