import { createHash } from 'node:crypto';

/**
 * Deterministic canonical JSON serialization for hook specification hashing.
 * Object keys are sorted lexicographically; undefined object properties are omitted;
 * non-finite numbers and unsupported JS values throw immediately.
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new RangeError('canonicalJson does not permit non-finite numbers');
    }
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    const items: string[] = [];
    for (const item of value) {
      if (item === undefined) {
        throw new TypeError('canonicalJson does not permit undefined array elements');
      }
      items.push(canonicalJson(item));
    }
    return `[${items.join(',')}]`;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value) as object | null;
    if (proto !== null && proto !== Object.prototype) {
      throw new TypeError('canonicalJson only accepts plain objects');
    }
    const entries: string[] = [];
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    for (const key of keys) {
      const prop = record[key];
      if (prop === undefined) continue;
      entries.push(`${JSON.stringify(key)}:${canonicalJson(prop)}`);
    }
    return `{${entries.join(',')}}`;
  }
  throw new TypeError(`canonicalJson does not support values of type ${typeof value}`);
}

/** Lowercase 64-character SHA-256 hex digest of UTF-8 text or raw bytes. */
export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

function escapePythonRegexChar(ch: string): string {
  return /[\\^$.*+?()[\]{}|]/.test(ch) ? `\\${ch}` : ch;
}

/**
 * Compile a slash-normalized glob pattern into an anchored Python regular expression.
 *
 * Semantics:
 * - Leading or intermediate double-star + slash matches zero or more directory segments.
 * - Trailing slash + double-star matches the directory itself and anything under it.
 * - Double-star matches across path separators (`.*`).
 * - Single star matches any characters except `/`.
 * - Question mark matches any single character except `/`.
 */
export function globToPythonRegex(rawGlob: string): string {
  const glob = rawGlob.trim().replaceAll('\\', '/');
  let out = '';
  let i = 0;
  while (i < glob.length) {
    if (glob.startsWith('**/', i)) {
      out += '(?:.*/)?';
      i += 3;
    } else if (glob.startsWith('/**', i) && i > 0 && i + 3 === glob.length) {
      out += '(?:/.*)?';
      i += 3;
    } else if (glob.startsWith('/**', i) && i + 3 === glob.length) {
      out += '/.*';
      i += 3;
    } else if (glob.startsWith('**', i)) {
      out += '.*';
      i += 2;
    } else {
      const ch = glob[i]!;
      if (ch === '*') {
        out += '[^/]*';
      } else if (ch === '?') {
        out += '[^/]';
      } else {
        out += escapePythonRegexChar(ch);
      }
      i += 1;
    }
  }
  return `^${out}$`;
}

/**
 * Compile a simple tool-name glob (`*`, `?`) into a case-insensitive anchored Python regex.
 */
export function toolPatternToPythonRegex(rawPattern: string): string {
  const pattern = rawPattern.trim();
  let out = '';
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i]!;
    if (ch === '*') {
      out += '.*';
    } else if (ch === '?') {
      out += '.';
    } else {
      out += escapePythonRegexChar(ch);
    }
  }
  return `^${out}$`;
}
