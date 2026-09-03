import type { IncomingMessage } from 'node:http';
import type { ApiArtifactTransferPort, ApiRequestUnitOfWorkPort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

async function bodyStream(request: IncomingMessage): Promise<AsyncIterable<Uint8Array>> {
  return {
    async *[Symbol.asyncIterator]() {
      for await (const chunk of request) {
        yield Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      }
    },
  };
}

export async function handleArtifactUploadPut(input: {
  uploadId: string;
  request: IncomingMessage;
  identity: RequestIdentity;
  unitOfWork: ApiRequestUnitOfWorkPort;
  artifacts: ApiArtifactTransferPort;
}): Promise<{ uploadId: string; sha256: string; size: number }> {
  return input.unitOfWork.run(input.identity, async (scope) => {
    const allocation = (await scope.queries.execute({
      name: 'artifacts.upload.get',
      input: { uploadId: input.uploadId },
    })) as {
      handle?: string;
      sha256?: string;
      byteLength?: number;
      lifecycle?: string;
      expiresAt?: string;
    };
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
    const written = await input.artifacts.writeHandle(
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
  });
}
