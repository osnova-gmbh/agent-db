const SENSITIVE_KEY =
  /^(.*(?:password|secret|token|credential|authorization|bearer|api[_-]?key|access[_-]?key|secret[_-]?key|cookie|stack(?:trace)?|body|payload|artifact(?:body|content)?|context(?:body|content)?|reasoning|chain[_-]?of[_-]?thought|hidden[_-]?reasoning|cot|ssn|email|phone|tenant(?:id)?|principal(?:id)?|subject|issuer|user(?:id)?|request(?:body)?))$/i;

const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g;
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const BEARER_PATTERN = /\bBearer\s+\S+/gi;
const PASSWORD_PATTERN = /password\s*=\s*\S+/gi;

export const SENSITIVE_SENTINELS = {
  credential: 'SENTINEL-CREDENTIAL-014',
  token: 'SENTINEL-TOKEN-014',
  personalData: 'SENTINEL-PII-014@example.com',
  artifactBody: 'SENTINEL-ARTIFACT-BODY-014',
  hiddenReasoning: 'SENTINEL-HIDDEN-REASONING-014',
} as const;

const SENTINEL_VALUES = Object.values(SENSITIVE_SENTINELS);
const REDACTED = '[REDACTED]';
const MAX_DEPTH = 8;

export function redactString(value: string): string {
  let out = value;
  for (const sentinel of SENTINEL_VALUES) {
    out = out.split(sentinel).join(REDACTED);
  }
  out = out.replace(JWT_PATTERN, REDACTED);
  out = out.replace(EMAIL_PATTERN, REDACTED);
  out = out.replace(BEARER_PATTERN, REDACTED);
  out = out.replace(PASSWORD_PATTERN, REDACTED);
  return out;
}

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key);
}

export function redactUnknown(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) {
    return REDACTED;
  }
  if (typeof value === 'string') {
    return redactString(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => redactUnknown(entry, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      out[key] = isSensitiveKey(key) ? REDACTED : redactUnknown(entry, depth + 1);
    }
    return out;
  }
  return REDACTED;
}

export function redactLogAttributes(
  attributes: Readonly<Record<string, string | number | boolean>> | undefined,
): Record<string, string | number | boolean> | undefined {
  if (!attributes) {
    return undefined;
  }
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(attributes)) {
    if (isSensitiveKey(key)) {
      continue;
    }
    out[key] =
      typeof value === 'string'
        ? redactString(value)
        : (redactUnknown(value) as string | number | boolean);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
