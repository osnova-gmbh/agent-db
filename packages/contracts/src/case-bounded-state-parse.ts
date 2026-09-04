import { CAMEL_CASE_PAYLOAD_KEY } from './event-payload-rules.js';
import {
  CASE_TYPE_LIMITS,
  type CaseBoundedStateInput,
  type CaseBoundedStateValue,
} from './case-type-types.js';
import {
  asRecord,
  assertExactKeys,
  optionalUtcTimestamp,
  requireVersionInt,
} from './event-parse-primitives.js';

const BOUNDED_STATE_KEYS = ['stateVersion', 'values', 'updatedAt'] as const;

const FINITE_NUMBER_MIN = -1.7976931348623157e308;
const FINITE_NUMBER_MAX = 1.7976931348623157e308;

function assertCaseStatePropertyKey(key: string): void {
  if (!CAMEL_CASE_PAYLOAD_KEY.test(key)) throw new Error('validation_failed');
}

function isContainerValue(value: unknown): value is unknown[] | Record<string, unknown> {
  return Array.isArray(value) || (value !== null && typeof value === 'object');
}

/** Depth 1..maxStateDepth: containers allowed; at maxStateDepth only scalars. */
function parseBoundedStateValue(value: unknown, depth: number): CaseBoundedStateValue {
  if (depth > CASE_TYPE_LIMITS.maxStateDepth) throw new Error('validation_failed');
  if (isContainerValue(value) && depth === CASE_TYPE_LIMITS.maxStateDepth) {
    throw new Error('validation_failed');
  }
  if (value === null) return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < FINITE_NUMBER_MIN || value > FINITE_NUMBER_MAX) {
      throw new Error('validation_failed');
    }
    return value;
  }
  if (typeof value === 'string') {
    if (value.length > CASE_TYPE_LIMITS.maxStateStringLength) throw new Error('validation_failed');
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length > CASE_TYPE_LIMITS.maxStateArrayItems) throw new Error('validation_failed');
    return value.map((item) => parseBoundedStateValue(item, depth + 1));
  }
  const record = asRecord(value);
  const keys = Object.keys(record);
  if (keys.length > CASE_TYPE_LIMITS.maxStateProperties) throw new Error('validation_failed');
  const result: Record<string, CaseBoundedStateValue> = {};
  for (const key of keys) {
    assertCaseStatePropertyKey(key);
    result[key] = parseBoundedStateValue(record[key], depth + 1);
  }
  return result;
}

export function parseCaseBoundedStateInput(value: unknown): CaseBoundedStateInput {
  const record = asRecord(value);
  assertExactKeys(record, BOUNDED_STATE_KEYS);
  const valuesRecord = asRecord(record['values']);
  const keys = Object.keys(valuesRecord);
  if (keys.length > CASE_TYPE_LIMITS.maxStateProperties) throw new Error('validation_failed');
  const values: Record<string, CaseBoundedStateValue> = {};
  for (const key of keys) {
    assertCaseStatePropertyKey(key);
    values[key] = parseBoundedStateValue(valuesRecord[key], 1);
  }
  const state: CaseBoundedStateInput = {
    stateVersion: requireVersionInt(record, 'stateVersion'),
    values,
  };
  const updatedAt = optionalUtcTimestamp(record, 'updatedAt');
  if (updatedAt !== undefined) state.updatedAt = updatedAt;
  return state;
}
