/** Canonical administration of the authority used by live invocation claims. */
export interface GrantCapabilityRequest {
  capability: string;
  scope: { moduleKey?: string };
  principalId?: string;
  installationId?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseGrantCapabilityRequest(value: unknown): GrantCapabilityRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('validation_failed');
  const row = value as Record<string, unknown>;
  if (
    Object.keys(row).some(
      (k) => !['capability', 'scope', 'principalId', 'installationId'].includes(k),
    )
  )
    throw new Error('validation_failed');
  if (
    typeof row['capability'] !== 'string' ||
    row['capability'].length > 128 ||
    !/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(row['capability'])
  )
    throw new Error('validation_failed');
  const target = row['principalId'] === undefined ? 'installationId' : 'principalId';
  if (
    (row['principalId'] === undefined) === (row['installationId'] === undefined) ||
    typeof row[target] !== 'string' ||
    !UUID.test(row[target])
  )
    throw new Error('validation_failed');
  const scope = row['scope'];
  if (!scope || typeof scope !== 'object' || Array.isArray(scope))
    throw new Error('validation_failed');
  const s = scope as Record<string, unknown>;
  if (
    Object.keys(s).some((k) => k !== 'moduleKey') ||
    ('moduleKey' in s &&
      (typeof s['moduleKey'] !== 'string' || !/^[a-z][a-z0-9._-]{1,95}$/.test(s['moduleKey'])))
  )
    throw new Error('validation_failed');
  return { capability: row['capability'], scope: { ...s }, [target]: row[target] };
}

export function parseRevokeCapabilityRequest(value: unknown): { expectedVersion: number } {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('validation_failed');
  const row = value as Record<string, unknown>;
  if (
    Object.keys(row).length !== 1 ||
    typeof row['expectedVersion'] !== 'number' ||
    !Number.isSafeInteger(row['expectedVersion']) ||
    row['expectedVersion'] < 1
  )
    throw new Error('validation_failed');
  return { expectedVersion: row['expectedVersion'] };
}
