import { canonicalJson } from '@agentdb/module-kit';

// Only legacy settings INPUT aliases may gain optional properties. Published
// alias rows are preserved; installed module validators remain authoritative.
export function compatibleLegacySchema(old: unknown, next: unknown): boolean {
  if (
    !old ||
    !next ||
    typeof old !== 'object' ||
    typeof next !== 'object' ||
    Array.isArray(old) ||
    Array.isArray(next)
  )
    return false;
  const a = old as Record<string, unknown>,
    b = next as Record<string, unknown>;
  if (canonicalJson(a['type']) !== canonicalJson(b['type'])) return false;
  if (
    a['enum'] &&
    (!Array.isArray(b['enum']) ||
      (b['enum'] as unknown[]).some((v) => !(a['enum'] as unknown[]).includes(v)))
  )
    return false;
  for (const key of ['minimum', 'minLength', 'minItems'])
    if (a[key] !== undefined && (b[key] === undefined || Number(b[key]) < Number(a[key])))
      return false;
  for (const key of ['maximum', 'maxLength', 'maxItems'])
    if (a[key] !== undefined && (b[key] === undefined || Number(b[key]) > Number(a[key])))
      return false;
  if (a['properties']) {
    const ap = a['properties'] as Record<string, unknown>,
      bp = b['properties'] as Record<string, unknown>;
    if (
      !bp ||
      Object.keys(ap).some((key) => !Object.hasOwn(bp, key)) ||
      Object.keys(bp).some(
        (key) => !Object.hasOwn(ap, key) && (b['required'] as string[] | undefined)?.includes(key),
      ) ||
      Object.keys(ap).some((k) => !compatibleLegacySchema(ap[k], bp[k])) ||
      a['additionalProperties'] !== b['additionalProperties'] ||
      (a['required'] as string[] | undefined)?.some(
        (k) => !(b['required'] as string[] | undefined)?.includes(k),
      )
    )
      return false;
  }
  if (a['items'] && !compatibleLegacySchema(a['items'], b['items'])) return false;
  return true;
}
