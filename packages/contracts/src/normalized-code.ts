/** Stable lowercase normalized signal code: first char lowercase, then lowercase/digit/underscore. */
export const NORMALIZED_CODE_PATTERN = '^[a-z][a-z0-9_]{0,127}$';
export const NORMALIZED_CODE = new RegExp(NORMALIZED_CODE_PATTERN);
export const NORMALIZED_CODE_MAX_LENGTH = 128;

export function parseNormalizedCode(value: string): string {
  if (typeof value !== 'string' || value.length === 0 || value !== value.trim()) {
    throw new Error('validation_failed');
  }
  if (value.length > NORMALIZED_CODE_MAX_LENGTH || !NORMALIZED_CODE.test(value)) {
    throw new Error('validation_failed');
  }
  return value;
}

export function parseNormalizedCodeField(record: Record<string, unknown>, key: string): string {
  const raw = record[key];
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > NORMALIZED_CODE_MAX_LENGTH) {
    throw new Error('validation_failed');
  }
  return parseNormalizedCode(raw);
}
