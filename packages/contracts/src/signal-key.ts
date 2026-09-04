/** Matches `core.signal_types.type_key` CHECK: 2..128 chars, `^[a-z][a-z0-9._]{1,127}$`. */
export const SIGNAL_TYPE_KEY_PATTERN = '^[a-z][a-z0-9._]{1,127}$';
export const SIGNAL_TYPE_KEY = new RegExp(SIGNAL_TYPE_KEY_PATTERN);
export const SIGNAL_TYPE_KEY_MIN_LENGTH = 2;
export const SIGNAL_TYPE_KEY_MAX_LENGTH = 128;

export function assertSignalTypeKey(value: string): void {
  if (
    value.length < SIGNAL_TYPE_KEY_MIN_LENGTH ||
    value.length > SIGNAL_TYPE_KEY_MAX_LENGTH ||
    !SIGNAL_TYPE_KEY.test(value)
  ) {
    throw new Error('validation_failed');
  }
}

export function parseSignalTypeKey(value: string): string {
  if (typeof value !== 'string' || value.length === 0 || value !== value.trim()) {
    throw new Error('validation_failed');
  }
  assertSignalTypeKey(value);
  return value;
}

export function parseSignalTypeKeyField(record: Record<string, unknown>, key: string): string {
  const raw = record[key];
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > SIGNAL_TYPE_KEY_MAX_LENGTH) {
    throw new Error('validation_failed');
  }
  return parseSignalTypeKey(raw);
}
