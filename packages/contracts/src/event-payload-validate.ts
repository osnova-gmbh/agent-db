import { EVENT_ENVELOPE_LIMITS } from './schema/event-schemas.js';
import {
  assertCamelCasePayloadKey,
  isForbiddenPayloadKey,
  payloadUtf8ByteLength,
} from './event-payload-rules.js';

export function assertPayloadStructure(value: unknown, depth = 0): void {
  if (depth > EVENT_ENVELOPE_LIMITS.maxPayloadDepth) {
    throw new Error('validation_failed');
  }
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('validation_failed');
    return;
  }
  if (typeof value === 'string') {
    if (value.length > EVENT_ENVELOPE_LIMITS.maxPayloadStringLength) {
      throw new Error('validation_failed');
    }
    return;
  }
  if (Array.isArray(value)) {
    if (value.length > 64) throw new Error('validation_failed');
    for (const item of value) assertPayloadStructure(item, depth + 1);
    return;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record);
    if (keys.length > EVENT_ENVELOPE_LIMITS.maxPayloadProperties) {
      throw new Error('validation_failed');
    }
    for (const key of keys) {
      assertCamelCasePayloadKey(key);
      if (isForbiddenPayloadKey(key)) throw new Error('validation_failed');
      assertPayloadStructure(record[key], depth + 1);
    }
    return;
  }
  throw new Error('validation_failed');
}

export function assertInlinePayloadSize(payload: Record<string, unknown>): void {
  assertPayloadStructure(payload);
  if (payloadUtf8ByteLength(payload) > EVENT_ENVELOPE_LIMITS.maxInlinePayloadUtf8Bytes) {
    throw new Error('validation_failed');
  }
}
