import { createHash, timingSafeEqual } from 'node:crypto';

export function digestSha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function constantTimeEqual(expected: string, actual: string): boolean {
  const left = Buffer.from(expected, 'utf8');
  const right = Buffer.from(actual, 'utf8');
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}

export function constantTimeEqualHex(expectedHex: string, actualHex: string): boolean {
  if (expectedHex.length !== actualHex.length) {
    return false;
  }
  return constantTimeEqual(expectedHex.toLowerCase(), actualHex.toLowerCase());
}

export function base64UrlDecode(value: string): Buffer {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + padding, 'base64');
}
