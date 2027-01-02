/**
 * Text that PostgreSQL can store unchanged. `text` and `jsonb` refuse U+0000, `jsonb`
 * refuses an unpaired UTF-16 surrogate escape, and the driver rewrites an unpaired
 * surrogate in a `text` parameter to U+FFFD. Either way a caller value would fail as an
 * internal error or be stored altered, so the edge rejects it as `validation_failed`.
 */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

export function isStorableText(value: string): boolean {
  return !value.includes('\u0000') && !LONE_SURROGATE.test(value);
}

/**
 * Walks a parsed JSON value without recursion (JSON.parse accepts nesting deeper than
 * the call stack) and throws `validation_failed` on any key or string that is not
 * storable text.
 */
export function assertStorableJsonText(value: unknown): void {
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const item = pending.pop();
    if (typeof item === 'string') {
      if (!isStorableText(item)) throw new Error('validation_failed');
    } else if (Array.isArray(item)) {
      for (const element of item) pending.push(element);
    } else if (item !== null && typeof item === 'object') {
      for (const [key, element] of Object.entries(item)) {
        if (!isStorableText(key)) throw new Error('validation_failed');
        pending.push(element);
      }
    }
  }
}
