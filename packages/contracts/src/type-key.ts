/** Matches `core.object_types.type_key` CHECK: 2..64 chars, `[a-z][a-z0-9_]*`. */
export const OBJECT_TYPE_KEY_PATTERN = '^[a-z][a-z0-9_]{1,63}$';
export const OBJECT_TYPE_KEY = new RegExp(OBJECT_TYPE_KEY_PATTERN);
export const OBJECT_TYPE_KEY_MIN_LENGTH = 2;
export const OBJECT_TYPE_KEY_MAX_LENGTH = 64;

function requireExactString(
  record: Record<string, unknown>,
  key: string,
  maxLength: number,
): string {
  const value = record[key];
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) {
    throw new Error('validation_failed');
  }
  if (value !== value.trim()) throw new Error('validation_failed');
  return value;
}

export function assertObjectTypeKey(value: string): void {
  if (
    value.length < OBJECT_TYPE_KEY_MIN_LENGTH ||
    value.length > OBJECT_TYPE_KEY_MAX_LENGTH ||
    !OBJECT_TYPE_KEY.test(value)
  ) {
    throw new Error('validation_failed');
  }
}

export function parseObjectTypeKeyField(record: Record<string, unknown>, key: string): string {
  const value = requireExactString(record, key, OBJECT_TYPE_KEY_MAX_LENGTH);
  assertObjectTypeKey(value);
  return value;
}

export function parseObjectTypeKeyList(value: unknown, maxItems: number): readonly string[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > maxItems) {
    throw new Error('validation_failed');
  }
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || item !== item.trim()) throw new Error('validation_failed');
    assertObjectTypeKey(item);
    if (seen.has(item)) throw new Error('validation_failed');
    seen.add(item);
    keys.push(item);
  }
  return keys;
}
