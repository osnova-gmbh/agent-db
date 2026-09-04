import { CAMEL_CASE_PAYLOAD_KEY } from './event-payload-rules.js';
import { SIGNAL_INSTANCE_LIMITS, type SignalBoundedDetailsValue } from './signal-instance-types.js';
import { asRecord } from './event-parse-primitives.js';

const FINITE_NUMBER_MIN = -1.7976931348623157e308;
const FINITE_NUMBER_MAX = 1.7976931348623157e308;

function assertDetailsPropertyKey(key: string): void {
  if (!CAMEL_CASE_PAYLOAD_KEY.test(key)) throw new Error('validation_failed');
}

function isContainerValue(value: unknown): value is unknown[] | Record<string, unknown> {
  return Array.isArray(value) || (value !== null && typeof value === 'object');
}

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function assertInlineDetailsBudget(value: unknown): void {
  const encoded = JSON.stringify(value);
  if (utf8ByteLength(encoded) > SIGNAL_INSTANCE_LIMITS.maxInlineDetailsUtf8Bytes) {
    throw new Error('validation_failed');
  }
}

/** Depth 1..maxDetailsDepth: containers allowed; at maxDetailsDepth only scalars. */
export function parseSignalBoundedDetailsValue(
  value: unknown,
  depth: number,
): SignalBoundedDetailsValue {
  if (depth > SIGNAL_INSTANCE_LIMITS.maxDetailsDepth) throw new Error('validation_failed');
  if (isContainerValue(value) && depth === SIGNAL_INSTANCE_LIMITS.maxDetailsDepth) {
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
    if (value.length > SIGNAL_INSTANCE_LIMITS.maxDetailsStringLength) {
      throw new Error('validation_failed');
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length > SIGNAL_INSTANCE_LIMITS.maxDetailsArrayItems) {
      throw new Error('validation_failed');
    }
    return value.map((item) => parseSignalBoundedDetailsValue(item, depth + 1));
  }
  const record = asRecord(value);
  const keys = Object.keys(record);
  if (keys.length > SIGNAL_INSTANCE_LIMITS.maxDetailsProperties) {
    throw new Error('validation_failed');
  }
  const result: Record<string, SignalBoundedDetailsValue> = {};
  for (const key of keys) {
    assertDetailsPropertyKey(key);
    result[key] = parseSignalBoundedDetailsValue(record[key], depth + 1);
  }
  return result;
}

export function parseSignalDetailsRecord(value: unknown): Readonly<Record<string, unknown>> {
  const record = asRecord(value);
  const keys = Object.keys(record);
  if (keys.length > SIGNAL_INSTANCE_LIMITS.maxDetailsProperties) {
    throw new Error('validation_failed');
  }
  const details: Record<string, SignalBoundedDetailsValue> = {};
  for (const key of keys) {
    assertDetailsPropertyKey(key);
    details[key] = parseSignalBoundedDetailsValue(record[key], 1);
  }
  assertInlineDetailsBudget(details);
  return details;
}
