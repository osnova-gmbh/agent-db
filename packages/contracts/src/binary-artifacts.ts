import { assertExactKeys } from './event-parse-primitives.js';
import { asRecord, requireInteger, requireString, SHA256 } from './parse.js';

export const MAX_WORKER_ARTIFACT_BYTES = 5_000_000;
export const MAX_INPUT_ATTACHMENTS = 32;

export interface InputAttachment {
  artifactId: string;
  sha256: string;
  byteLength: number;
  mediaType: string;
}

export interface FinalizeExecutionArtifactUploadRequest {
  generation: number;
  sha256: string;
  byteLength: number;
}

export interface AllocateExecutionArtifactUploadRequest
  extends FinalizeExecutionArtifactUploadRequest {
  mediaType: string;
}

function commitment(record: Record<string, unknown>): { sha256: string; byteLength: number } {
  const sha256 = requireString(record, 'sha256');
  const byteLength = requireInteger(record, 'byteLength');
  if (!SHA256.test(sha256) || byteLength < 0 || byteLength > MAX_WORKER_ARTIFACT_BYTES) {
    throw new Error('validation_failed');
  }
  return { sha256, byteLength };
}

function mediaType(record: Record<string, unknown>): string {
  const value = requireString(record, 'mediaType');
  if (value.length > 128 || !/^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/.test(value)) {
    throw new Error('validation_failed');
  }
  return value;
}

export function parseInputAttachments(value: unknown): InputAttachment[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_INPUT_ATTACHMENTS)
    throw new Error('validation_failed');
  const ids = new Set<string>();
  return value
    .map((item) => {
      const record = asRecord(item);
      assertExactKeys(record, ['artifactId', 'sha256', 'byteLength', 'mediaType']);
      const artifactId = requireString(record, 'artifactId').toLowerCase();
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(artifactId) ||
        ids.has(artifactId)
      ) {
        throw new Error('validation_failed');
      }
      ids.add(artifactId);
      return { artifactId, ...commitment(record), mediaType: mediaType(record) };
    })
    .sort((left, right) => left.artifactId.localeCompare(right.artifactId));
}

export function parseFinalizeExecutionArtifactUploadRequest(
  value: unknown,
): FinalizeExecutionArtifactUploadRequest {
  const record = asRecord(value);
  assertExactKeys(record, ['generation', 'sha256', 'byteLength']);
  const generation = requireInteger(record, 'generation');
  if (generation < 1) throw new Error('validation_failed');
  return { generation, ...commitment(record) };
}

export function parseAllocateExecutionArtifactUploadRequest(
  value: unknown,
): AllocateExecutionArtifactUploadRequest {
  const record = asRecord(value);
  assertExactKeys(record, ['generation', 'sha256', 'byteLength', 'mediaType']);
  return {
    ...parseFinalizeExecutionArtifactUploadRequest({
      generation: record['generation'],
      sha256: record['sha256'],
      byteLength: record['byteLength'],
    }),
    mediaType: mediaType(record),
  };
}
