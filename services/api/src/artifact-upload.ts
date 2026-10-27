import type { IncomingMessage } from 'node:http';
import type { ApiArtifactTransferPort, ApiRequestUnitOfWorkPort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

export async function writeArtifactUpload(
  artifacts: ApiArtifactTransferPort,
  handle: string,
  body: AsyncIterable<Uint8Array>,
  expected: { sha256?: string; size?: number },
): Promise<{ sha256: string; size: number }> {
  let inputFailure: HttpCommandError | undefined;
  async function* validatedBody(): AsyncIterable<Uint8Array> {
    try {
      yield* body;
    } catch (error) {
      if (error instanceof HttpCommandError) inputFailure = error;
      throw error;
    }
  }
  try {
    return await artifacts.writeHandle(handle, validatedBody(), expected);
  } catch (error) {
    // Preserve our input rejection even if the transport wraps stream failures.
    if (inputFailure) throw inputFailure;
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error.code === 'hash_mismatch' || error.code === 'size_mismatch')
    ) {
      throw new HttpCommandError('validation_failed', 'artifact commitment');
    }
    throw error;
  }
}

async function bodyStream(request: IncomingMessage): Promise<AsyncIterable<Uint8Array>> {
  return {
    async *[Symbol.asyncIterator]() {
      for await (const chunk of request) {
        yield Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      }
    },
  };
}

type UploadAllocation = {
  handle?: string;
  sha256?: string;
  byteLength?: number;
  lifecycle?: string;
  expiresAt?: string;
};

export async function handleArtifactUploadPut(input: {
  uploadId: string;
  request: IncomingMessage;
  identity: RequestIdentity;
  unitOfWork: ApiRequestUnitOfWorkPort;
  artifacts: ApiArtifactTransferPort;
}): Promise<{ uploadId: string; sha256: string; size: number }> {
  const allocation = (await input.unitOfWork.run(input.identity, async (scope) =>
    scope.queries.execute({
      name: 'artifacts.upload.get',
      input: { uploadId: input.uploadId },
    }),
  )) as UploadAllocation;
  const handle = allocation.handle;
  if (!handle || allocation.lifecycle !== 'allocated') {
    throw new HttpCommandError('not_found', 'upload');
  }
  if (allocation.expiresAt && Date.parse(allocation.expiresAt) <= Date.now()) {
    throw new HttpCommandError('validation_failed', 'upload lease expired');
  }
  const expected: { sha256?: string; size?: number } = {};
  if (allocation.sha256) expected.sha256 = allocation.sha256;
  if (allocation.byteLength !== undefined) expected.size = allocation.byteLength;
  const written = await writeArtifactUpload(
    input.artifacts,
    handle,
    await bodyStream(input.request),
    expected,
  );
  if (allocation.sha256 && written.sha256 !== allocation.sha256) {
    throw new HttpCommandError('validation_failed', 'hash mismatch');
  }
  if (allocation.byteLength && written.size !== allocation.byteLength) {
    throw new HttpCommandError('validation_failed', 'size mismatch');
  }
  return { uploadId: input.uploadId, sha256: written.sha256, size: written.size };
}
