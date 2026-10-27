import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { ApiArtifactTransferPort, ApiRequestUnitOfWorkPort } from '@agentdb/application';
import {
  MAX_WORKER_ARTIFACT_BYTES,
  type AllocateExecutionArtifactUploadRequest,
  type FinalizeExecutionArtifactUploadRequest,
  type RequestIdentity,
} from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';
import { writeArtifactUpload } from './artifact-upload.js';

type Transfer = {
  executionId: string;
  identity: RequestIdentity;
  unitOfWork: ApiRequestUnitOfWorkPort;
  artifacts: ApiArtifactTransferPort;
};

export function artifactMetadata(record: Record<string, unknown>): Record<string, unknown> {
  const result = { ...record };
  delete result['handle'];
  return result;
}

async function allocation(
  input: Transfer & { uploadId: string },
): Promise<Record<string, unknown>> {
  return input.unitOfWork.run(input.identity, (scope) =>
    scope.queries.execute({
      name: 'worker.artifacts.upload.get',
      input: {
        executionId: input.executionId,
        uploadId: input.uploadId,
        attemptToken: input.identity.attemptToken,
      },
    }),
  ) as Promise<Record<string, unknown>>;
}

export async function allocateExecutionArtifactUpload(
  input: Transfer & {
    body: AllocateExecutionArtifactUploadRequest;
    idempotencyKey: string;
  },
): Promise<Record<string, unknown>> {
  const result = (await input.unitOfWork.run(input.identity, (scope) =>
    scope.commands.execute({
      name: 'worker.artifacts.allocate',
      input: {
        executionId: input.executionId,
        ...input.body,
        attemptToken: input.identity.attemptToken,
        idempotencyKey: input.idempotencyKey,
      },
    }),
  )) as Record<string, unknown>;
  return artifactMetadata(result);
}

async function* boundedBody(request: IncomingMessage, expected: number): AsyncIterable<Uint8Array> {
  let count = 0;
  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    count += bytes.length;
    if (count > expected || count > MAX_WORKER_ARTIFACT_BYTES) {
      throw new HttpCommandError('validation_failed', 'artifact size mismatch');
    }
    yield bytes;
  }
  if (count !== expected) throw new HttpCommandError('validation_failed', 'artifact size mismatch');
}

export async function putExecutionArtifactUploadContent(
  input: Transfer & {
    uploadId: string;
    request: IncomingMessage;
  },
): Promise<Record<string, unknown>> {
  const record = await allocation(input);
  if (
    record['lifecycle'] !== 'allocated' ||
    Date.parse(String(record['expiresAt'])) <= Date.now()
  ) {
    throw new HttpCommandError('invalid_transition', 'upload is not active');
  }
  if (input.request.headers['content-type'] !== 'application/octet-stream') {
    throw new HttpCommandError('validation_failed', 'application/octet-stream required');
  }
  const size = Number(record['byteLength']);
  const sha256 = String(record['sha256']);
  const written = await writeArtifactUpload(
    input.artifacts,
    String(record['handle']),
    boundedBody(input.request, size),
    { sha256, size },
  );
  if (written.sha256 !== sha256 || written.size !== size) {
    throw new HttpCommandError('validation_failed', 'artifact commitment');
  }
  // A token may have expired or rotated during object-store I/O.
  await allocation(input);
  return { uploadId: input.uploadId, sha256, size };
}

export async function finalizeExecutionArtifactUpload(
  input: Transfer & {
    uploadId: string;
    body: FinalizeExecutionArtifactUploadRequest;
    idempotencyKey: string;
  },
): Promise<Record<string, unknown>> {
  const record = await allocation(input);
  if (record['sha256'] !== input.body.sha256 || record['byteLength'] !== input.body.byteLength) {
    throw new HttpCommandError('validation_failed', 'artifact commitment');
  }
  // New finalization requires verified bytes; never accept an allocation alone.
  if (record['lifecycle'] === 'allocated') {
    await input.artifacts.verifyHandle(String(record['handle']), {
      sha256: input.body.sha256,
      size: input.body.byteLength,
    });
  }
  const result = (await input.unitOfWork.run(input.identity, (scope) =>
    scope.commands.execute({
      name: 'worker.artifacts.finalize',
      input: {
        executionId: input.executionId,
        uploadId: input.uploadId,
        ...input.body,
        attemptToken: input.identity.attemptToken,
        idempotencyKey: input.idempotencyKey,
      },
    }),
  )) as Record<string, unknown>;
  // A replay may point at deduplicated content whose original temporary upload was cleaned up.
  await input.artifacts.verifyHandle(String(result['handle']), {
    sha256: input.body.sha256,
    size: input.body.byteLength,
  });
  return artifactMetadata(result);
}

export async function readArtifactBytes(
  record: Record<string, unknown>,
  artifacts: ApiArtifactTransferPort,
  maxBytes = MAX_WORKER_ARTIFACT_BYTES,
): Promise<Buffer> {
  const expected = record['byteLength'];
  if (
    typeof expected !== 'number' ||
    expected < 0 ||
    expected > maxBytes ||
    typeof record['handle'] !== 'string'
  ) {
    throw new HttpCommandError('validation_failed', 'artifact exceeds binary transfer limit');
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of await artifacts.get(record['handle'])) {
    size += chunk.byteLength;
    if (size > expected) throw new HttpCommandError('validation_failed', 'artifact size mismatch');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (size !== expected || createHash('sha256').update(bytes).digest('hex') !== record['sha256']) {
    throw new HttpCommandError('validation_failed', 'artifact commitment');
  }
  return bytes;
}
