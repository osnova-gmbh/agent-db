import { asRecord } from './parse.js';
import { assertExactKeys } from './event-parse-primitives.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseProcessingBatchRequest(value: unknown): { processingIds: string[] } {
  const record = asRecord(value);
  assertExactKeys(record, ['processingIds']);
  const ids = record['processingIds'];
  if (
    !Array.isArray(ids) ||
    ids.length < 1 ||
    ids.length > 50 ||
    ids.some((id: unknown) => typeof id !== 'string' || !UUID.test(id)) ||
    new Set(ids).size !== ids.length
  )
    throw new Error('validation_failed');
  return { processingIds: ids as string[] };
}
