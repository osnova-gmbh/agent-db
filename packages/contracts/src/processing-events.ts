import { parseInputAttachments, type InputAttachment } from './binary-artifacts.js';
import { assertExactKeys } from './event-parse-primitives.js';
import { asRecord, requireInteger, requireString } from './parse.js';

export const PROCESSING_EVENT_STATUSES = ['started', 'completed', 'failed', 'recorded'] as const;
export type ProcessingEventStatus = (typeof PROCESSING_EVENT_STATUSES)[number];
export const PROCESSING_EVENT_COUNT_FIELDS = [
  'attachmentCount',
  'pageCount',
  'fieldCount',
  'candidateCount',
  'validationIssueCount',
  'artifactCount',
  'attempt',
  'promptChars',
  'responseChars',
  'ruleCount',
  'messageCount',
  'acceptedCount',
  'skippedCount',
  'reviewCount',
  'retryCount',
] as const;
export const PROCESSING_EVENT_CODE_FIELDS = ['outcome', 'classification', 'failureCode'] as const;
export const PROCESSING_EVENT_IDENTITY_FIELDS = ['model', 'provider'] as const;
export const PROCESSING_EVENT_HASH_FIELDS = ['policyRevision', 'inputSha256'] as const;

export interface RecordProcessingEventRequest {
  generation: number;
  stageKey: string;
  stageOrder: number;
  status: ProcessingEventStatus;
  reasonCode?: string;
  details: Record<string, string | number>;
  evidence: InputAttachment[];
}

function identifier(record: Record<string, unknown>, key: string): string {
  const value = requireString(record, key);
  if (value !== record[key] || !/^[a-z][a-z0-9._]{0,127}$/.test(value))
    throw new Error('validation_failed');
  return value;
}

export function parseProcessingEventDetails(value: unknown): Record<string, string | number> {
  const record = value === undefined ? {} : asRecord(value);
  assertExactKeys(record, [
    ...PROCESSING_EVENT_COUNT_FIELDS,
    ...PROCESSING_EVENT_CODE_FIELDS,
    ...PROCESSING_EVENT_IDENTITY_FIELDS,
    ...PROCESSING_EVENT_HASH_FIELDS,
    'contentHashPrefix',
    'margin',
    'elapsedSeconds',
  ]);
  const result: Record<string, string | number> = {};
  for (const [key, field] of Object.entries(record)) {
    if ((PROCESSING_EVENT_COUNT_FIELDS as readonly string[]).includes(key)) {
      if (!Number.isSafeInteger(field) || typeof field !== 'number' || field < 0 || field > 1000000)
        throw new Error('validation_failed');
    } else if ((PROCESSING_EVENT_CODE_FIELDS as readonly string[]).includes(key)) {
      identifier(record, key);
    } else if ((PROCESSING_EVENT_IDENTITY_FIELDS as readonly string[]).includes(key)) {
      if (typeof field !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$/.test(field))
        throw new Error('validation_failed');
    } else if ((PROCESSING_EVENT_HASH_FIELDS as readonly string[]).includes(key)) {
      if (typeof field !== 'string' || !/^[0-9a-f]{64}$/.test(field))
        throw new Error('validation_failed');
    } else if (key === 'contentHashPrefix') {
      if (typeof field !== 'string' || !/^[0-9a-f]{16}$/.test(field))
        throw new Error('validation_failed');
    } else if (key === 'margin') {
      if (
        typeof field !== 'string' ||
        !/^-?[0-9](\.[0-9]{1,8})?$/.test(field) ||
        Math.abs(Number(field)) > 1
      )
        throw new Error('validation_failed');
    } else if (typeof field !== 'number' || !Number.isFinite(field) || field < 0 || field > 86400) {
      throw new Error('validation_failed');
    }
    result[key] = field as string | number;
  }
  return result;
}

export function parseRecordProcessingEventRequest(value: unknown): RecordProcessingEventRequest {
  const record = asRecord(value);
  assertExactKeys(record, [
    'generation',
    'stageKey',
    'stageOrder',
    'status',
    'reasonCode',
    'details',
    'evidence',
  ]);
  const status = requireString(record, 'status');
  const stageOrder = requireInteger(record, 'stageOrder');
  if (!(PROCESSING_EVENT_STATUSES as readonly string[]).includes(status) || stageOrder > 1000000)
    throw new Error('validation_failed');
  const evidence = parseInputAttachments(record['evidence']);
  if (evidence.length > 8) throw new Error('validation_failed');
  return {
    generation: requireInteger(record, 'generation'),
    stageKey: identifier(record, 'stageKey'),
    stageOrder,
    status: status as ProcessingEventStatus,
    ...(record['reasonCode'] === undefined ? {} : { reasonCode: identifier(record, 'reasonCode') }),
    details: parseProcessingEventDetails(record['details']),
    evidence,
  };
}
