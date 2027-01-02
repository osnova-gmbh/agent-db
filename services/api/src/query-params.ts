import { HttpCommandError } from './errors.js';

/**
 * A list `limit` query parameter: a canonical positive decimal no greater than `max`.
 * `Number()` alone would also admit `0x10`, `1e2`, ` 7 ` and `5.0`.
 */
export function parseDecimalLimit(raw: string, max: number, field = 'limit'): number {
  if (!/^[1-9][0-9]{0,8}$/.test(raw) || Number(raw) > max) {
    throw new HttpCommandError('validation_failed', field);
  }
  return Number(raw);
}

const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true });
const PERCENT_RUN = /(?:%[0-9A-Fa-f]{2})+/g;

/**
 * True when every run of percent-encoded bytes in a raw query string is well-formed UTF-8.
 * URLSearchParams would silently decode `%FF` or a truncated sequence to U+FFFD, so a
 * caller's value would reach storage changed. A correctly encoded U+FFFD (`%EF%BF%BD`)
 * stays valid, and a `%` not followed by two hex digits stays literal text, as URL parsing
 * has it.
 */
export function isWellFormedPercentEncoding(search: string): boolean {
  for (const [run] of search.matchAll(PERCENT_RUN)) {
    const bytes = new Uint8Array(run.length / 3);
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Number.parseInt(run.slice(index * 3 + 1, index * 3 + 3), 16);
    }
    try {
      STRICT_UTF8.decode(bytes);
    } catch {
      return false;
    }
  }
  return true;
}
