export const RFC3339_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;

export function assertCalendarUtcTimestamp(value: string): void {
  const match = RFC3339_UTC.exec(value);
  if (!match) throw new Error('validation_failed');

  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const hour = Number(value.slice(11, 13));
  const minute = Number(value.slice(14, 16));
  const second = Number(value.slice(17, 19));
  let millisecond = 0;
  if (match[1] !== undefined) {
    const fraction = match[1].slice(1).padEnd(3, '0').slice(0, 3);
    millisecond = Number(fraction);
  }

  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second, millisecond));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    date.getUTCHours() !== hour ||
    date.getUTCMinutes() !== minute ||
    date.getUTCSeconds() !== second ||
    date.getUTCMilliseconds() !== millisecond
  ) {
    throw new Error('validation_failed');
  }
}

/** Nanosecond-resolution UTC instant for strict `valid_until > valid_from` checks. */
export function utcTimestampToNanoseconds(value: string): bigint {
  assertCalendarUtcTimestamp(value);
  const match = RFC3339_UTC.exec(value);
  if (!match) throw new Error('validation_failed');

  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const hour = Number(value.slice(11, 13));
  const minute = Number(value.slice(14, 16));
  const second = Number(value.slice(17, 19));
  let nanos = 0n;
  if (match[1] !== undefined) {
    nanos = BigInt(match[1].slice(1).padEnd(9, '0').slice(0, 9));
  }
  const epochMillis = Date.UTC(year, month - 1, day, hour, minute, second);
  return BigInt(epochMillis) * 1_000_000n + nanos;
}

export function assertUtcTimestampAfter(later: string, earlier: string): void {
  if (utcTimestampToNanoseconds(later) <= utcTimestampToNanoseconds(earlier)) {
    throw new Error('validation_failed');
  }
}
