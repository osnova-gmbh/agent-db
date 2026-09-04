import type { AgentDbId } from './ids.js';
import { assertCalendarUtcTimestamp, RFC3339_UTC } from './event-timestamp-validate.js';
import { EVENT_TYPE_KEY_PATTERN } from './schema/event-schemas.js';

export { RFC3339_UTC } from './event-timestamp-validate.js';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const SHA256 = /^[0-9a-f]{64}$/;
export const TYPE_KEY = new RegExp(EVENT_TYPE_KEY_PATTERN);

export function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('validation_failed');
  }
  return value as Record<string, unknown>;
}

export function assertExactKeys(record: Record<string, unknown>, allowed: readonly string[]): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) throw new Error('validation_failed');
  }
}

export function requireString(
  record: Record<string, unknown>,
  key: string,
  maxLength: number,
): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > maxLength) {
    throw new Error('validation_failed');
  }
  return value.trim();
}

export function optionalString(
  record: Record<string, unknown>,
  key: string,
  maxLength: number,
): string | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > maxLength) {
    throw new Error('validation_failed');
  }
  return value.trim();
}

export function requireUuid(record: Record<string, unknown>, key: string): AgentDbId {
  const value = requireString(record, key, 36);
  if (!UUID.test(value)) throw new Error('validation_failed');
  return value;
}

export function optionalUuid(record: Record<string, unknown>, key: string): AgentDbId | null {
  const value = record[key];
  if (value === null) return null;
  return requireUuid(record, key);
}

export const VERSION_INT_MAX = 2_147_483_647;

export function requirePositiveInt(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new Error('validation_failed');
  }
  return value;
}

export function requireVersionInt(record: Record<string, unknown>, key: string): number {
  const value = requirePositiveInt(record, key);
  if (value > VERSION_INT_MAX) throw new Error('validation_failed');
  return value;
}

export function requireNonNegativeInt(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error('validation_failed');
  }
  return value;
}

export function requireUtcTimestamp(record: Record<string, unknown>, key: string): string {
  const value = requireString(record, key, 40);
  if (!RFC3339_UTC.test(value) || !value.endsWith('Z')) {
    throw new Error('validation_failed');
  }
  assertCalendarUtcTimestamp(value);
  return value;
}

export function optionalUtcTimestamp(
  record: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  return requireUtcTimestamp(record, key);
}

export function requireClassification(record: Record<string, unknown>, key: string) {
  const value = requireString(record, key, 32);
  if (!['public', 'internal', 'confidential', 'restricted'].includes(value)) {
    throw new Error('validation_failed');
  }
  return value as 'public' | 'internal' | 'confidential' | 'restricted';
}
