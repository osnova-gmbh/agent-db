import { assertExactKeys } from './event-parse-primitives.js';
import { asRecord, requireInteger, requireString } from './parse.js';

export interface StoreExecutionArtifactRequest {
  generation: number;
  mediaType: 'application/json' | 'text/plain';
  content: string;
}

export function parseStoreExecutionArtifactRequest(value: unknown): StoreExecutionArtifactRequest {
  const record = asRecord(value);
  assertExactKeys(record, ['generation', 'mediaType', 'content']);
  const generation = requireInteger(record, 'generation');
  const mediaType = requireString(record, 'mediaType');
  const content = record['content'];
  if (
    generation < 1 ||
    (mediaType !== 'application/json' && mediaType !== 'text/plain') ||
    typeof content !== 'string' ||
    Buffer.from(content, 'utf8').toString('utf8') !== content ||
    content.includes('\u0000') ||
    Buffer.byteLength(content, 'utf8') > 65536
  ) {
    throw new Error('validation_failed');
  }
  if (mediaType === 'application/json') {
    try {
      JSON.parse(content);
    } catch {
      throw new Error('validation_failed');
    }
  }
  return { generation, mediaType, content };
}
