/** Canonical camelCase payload keys forbidden at every nested object level. */
export const FORBIDDEN_EVENT_PAYLOAD_KEYS = [
  'token',
  'bearerToken',
  'attemptToken',
  'accessToken',
  'refreshToken',
  'password',
  'secret',
  'apiKey',
  'credential',
  'credentials',
  'authorization',
  'privateKey',
  'sessionSecret',
  'body',
  'rawBody',
  'content',
  'rawContent',
  'bytes',
  'rawBytes',
] as const;

export type ForbiddenEventPayloadKey = (typeof FORBIDDEN_EVENT_PAYLOAD_KEYS)[number];

export const CAMEL_CASE_PAYLOAD_KEY = /^[a-z][a-zA-Z0-9]*$/;

const FORBIDDEN_NORMALIZED = new Set(
  FORBIDDEN_EVENT_PAYLOAD_KEYS.map((key) => normalizePayloadKey(key)),
);

export function normalizePayloadKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

export function isForbiddenPayloadKey(key: string): boolean {
  return FORBIDDEN_NORMALIZED.has(normalizePayloadKey(key));
}

export function assertCamelCasePayloadKey(key: string): void {
  if (!CAMEL_CASE_PAYLOAD_KEY.test(key)) {
    throw new Error('validation_failed');
  }
}

export function payloadUtf8ByteLength(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), 'utf8');
}

/** Case-insensitive ECMA-262 pattern for one normalized forbidden payload key. */
export function forbiddenPayloadKeyPattern(normalizedKey: string): string {
  return `^${[...normalizedKey]
    .map((char) => `[${char.toLowerCase()}${char.toUpperCase()}]`)
    .join('')}$`;
}

export function forbiddenPayloadKeyPatterns(): Array<{ pattern: string }> {
  return FORBIDDEN_EVENT_PAYLOAD_KEYS.map((key) => ({
    pattern: forbiddenPayloadKeyPattern(normalizePayloadKey(key)),
  }));
}
