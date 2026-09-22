import { createHash } from 'node:crypto';
import type { ApiArtifactTransferPort, ApiRequestUnitOfWorkPort } from '@agentdb/application';
import type { RequestIdentity, StoreExecutionArtifactRequest } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

export async function storeExecutionArtifact(input: {
  executionId: string;
  body: StoreExecutionArtifactRequest;
  identity: RequestIdentity;
  idempotencyKey: string;
  unitOfWork: ApiRequestUnitOfWorkPort;
  artifacts: ApiArtifactTransferPort;
}): Promise<unknown> {
  const bytes = Buffer.from(input.body.content, 'utf8');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const commandInput = {
    executionId: input.executionId,
    generation: input.body.generation,
    attemptToken: input.identity.attemptToken,
    mediaType: input.body.mediaType,
    sha256,
    byteLength: bytes.length,
    idempotencyKey: input.idempotencyKey,
  };
  const allocation = (await input.unitOfWork.run(input.identity, (scope) =>
    scope.commands.execute({ name: 'worker.artifacts.allocate', input: commandInput }),
  )) as { uploadId: string; handle: string };
  const written = await input.artifacts.writeHandle(
    allocation.handle,
    (async function* () {
      yield bytes;
    })(),
    { sha256, size: bytes.length },
  );
  if (written.sha256 !== sha256 || written.size !== bytes.length) {
    throw new HttpCommandError('validation_failed', 'artifact commitment');
  }
  return input.unitOfWork.run(input.identity, (scope) =>
    scope.commands.execute({
      name: 'worker.artifacts.finalize',
      input: { ...commandInput, uploadId: allocation.uploadId },
    }),
  );
}

export async function readClaimArtifact(
  record: Record<string, unknown>,
  artifacts: ApiArtifactTransferPort,
): Promise<Record<string, unknown>> {
  if (
    typeof record['handle'] !== 'string' ||
    typeof record['byteLength'] !== 'number' ||
    record['byteLength'] > 65536
  ) {
    throw new HttpCommandError('validation_failed', 'claim text exceeds 65536 UTF-8 bytes');
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of await artifacts.get(record['handle'])) {
    size += chunk.byteLength;
    if (size > 65536) throw new HttpCommandError('validation_failed', 'claim text too large');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (
    size !== record['byteLength'] ||
    createHash('sha256').update(bytes).digest('hex') !== record['sha256']
  ) {
    throw new HttpCommandError('validation_failed', 'claim artifact commitment');
  }
  let content: string;
  try {
    content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new HttpCommandError('validation_failed', 'claim artifact is not UTF-8');
  }
  const commitment = { ...record };
  delete commitment['handle'];
  return { ...commitment, content };
}
