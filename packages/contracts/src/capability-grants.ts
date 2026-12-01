/** Canonical administration; effect scopes are not invocation authority. */
export type CapabilityGrantScope =
  | { moduleKey?: string }
  | { recipientId: string }
  | { installationId: string }
  | {
      objectId: string;
      purpose?: string;
      maxClassification?: string;
      validFrom?: string;
      validUntil?: string;
    };

export interface GrantCapabilityRequest {
  capability: string;
  scope: CapabilityGrantScope;
  principalId?: string;
  installationId?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function timestamp(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9]{4}-[0-9]{2}-[0-9]{2}T(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\.[0-9]{1,3})?(Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])$/.test(
      value,
    )
  )
    throw new Error('validation_failed');
  const day = new Date(value.slice(0, 10) + 'T00:00:00Z');
  const date = new Date(value);
  const clock = value.slice(11, 19).split(':').map(Number);
  if (
    !Number.isFinite(date.getTime()) ||
    (clock[0] ?? 24) > 23 ||
    (clock[1] ?? 60) > 59 ||
    (clock[2] ?? 60) > 59 ||
    !Number.isFinite(day.getTime()) ||
    day.toISOString().slice(0, 10) !== value.slice(0, 10) ||
    value.startsWith('0000') ||
    date.getUTCFullYear() < 1 ||
    date.getUTCFullYear() > 9999
  )
    throw new Error('validation_failed');
  return date.toISOString();
}

function parseScope(capability: string, value: unknown): CapabilityGrantScope {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('validation_failed');
  const s = { ...value } as Record<string, unknown>;
  let allowed = ['moduleKey'];
  if ('recipientId' in s) {
    allowed = ['recipientId'];
    if (
      !['messages.send', 'messages.read', 'messages.cancel'].includes(capability) ||
      typeof s['recipientId'] !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,255}$/.test(s['recipientId'])
    )
      throw new Error('validation_failed');
  } else if ('objectId' in s) {
    allowed = ['objectId', 'purpose', 'maxClassification', 'validFrom', 'validUntil'];
    if (
      !['object.read', 'object.events.read'].includes(capability) ||
      typeof s['objectId'] !== 'string' ||
      !UUID.test(s['objectId']) ||
      ('purpose' in s &&
        (typeof s['purpose'] !== 'string' || !/^[a-z][a-z0-9._:-]{0,127}$/.test(s['purpose']))) ||
      ('maxClassification' in s &&
        (typeof s['maxClassification'] !== 'string' ||
          !['public', 'internal', 'confidential', 'restricted'].includes(s['maxClassification'])))
    )
      throw new Error('validation_failed');
    for (const key of ['validFrom', 'validUntil']) if (key in s) s[key] = timestamp(s[key]);
    if (
      typeof s['validFrom'] === 'string' &&
      typeof s['validUntil'] === 'string' &&
      s['validFrom'] >= s['validUntil']
    )
      throw new Error('validation_failed');
  } else if ('installationId' in s) {
    allowed = ['installationId'];
    if (
      !['agent.settings.read', 'agent.settings.write'].includes(capability) ||
      typeof s['installationId'] !== 'string' ||
      !UUID.test(s['installationId'])
    )
      throw new Error('validation_failed');
  } else if (
    'moduleKey' in s &&
    (typeof s['moduleKey'] !== 'string' || !/^[a-z][a-z0-9._-]{1,95}$/.test(s['moduleKey']))
  )
    throw new Error('validation_failed');
  if (Object.keys(s).some((key) => !allowed.includes(key))) throw new Error('validation_failed');
  return s as CapabilityGrantScope;
}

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
  const scope = parseScope(row['capability'], row['scope']);
  return { capability: row['capability'], scope, [target]: row[target] };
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
