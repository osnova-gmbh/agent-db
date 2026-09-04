/** Nonblank string with no leading or trailing whitespace; value is never trimmed. */
export const EXACT_UNPADDED_STRING_PATTERN = '^[^\\s](?:.*[^\\s])?$';
const EXACT_UNPADDED_STRING = new RegExp(EXACT_UNPADDED_STRING_PATTERN);

export function requireExactNonBlankString(
  record: Record<string, unknown>,
  key: string,
  maxLength: number,
): string {
  const value = record[key];
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) {
    throw new Error('validation_failed');
  }
  if (!EXACT_UNPADDED_STRING.test(value)) {
    throw new Error('validation_failed');
  }
  return value;
}

export function requireExactEnum<T extends string>(
  record: Record<string, unknown>,
  key: string,
  allowed: ReadonlySet<T>,
): T {
  const value = record[key];
  if (typeof value !== 'string' || value !== value.trim()) {
    throw new Error('validation_failed');
  }
  if (!allowed.has(value as T)) throw new Error('validation_failed');
  return value as T;
}
