import { asRecord } from './parse.js';
import { assertExactKeys } from './event-parse-primitives.js';

export interface OperationalAttentionRoute {
  namespace: string;
  installationId: string;
  sourceId: string;
  configurationSha256: string;
  scanGeneration: number;
}
const routeKeys = [
  'namespace',
  'installationId',
  'sourceId',
  'configurationSha256',
  'scanGeneration',
];
function route(value: unknown, optional: string[]): Record<string, unknown> {
  const p = asRecord(value);
  assertExactKeys(p, [...routeKeys, ...optional]);
  if (
    typeof p['namespace'] !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(p['namespace'])
  )
    throw new Error('validation_failed');
  for (const k of ['installationId', 'sourceId']) {
    if (
      typeof p[k] !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(p[k]) ||
      p[k] === '00000000-0000-0000-0000-000000000000'
    )
      throw new Error('validation_failed');
  }
  if (
    typeof p['configurationSha256'] !== 'string' ||
    !/^[0-9a-f]{64}$/.test(p['configurationSha256'])
  )
    throw new Error('validation_failed');
  const generation = p['scanGeneration'];
  if (
    typeof generation !== 'number' ||
    !Number.isInteger(generation) ||
    generation < 1 ||
    generation > 2147483647
  )
    throw new Error('validation_failed');
  return p;
}
export function parseObserveOperationalAttentionRequest(value: unknown): Record<string, unknown> {
  const p = route(value, [
    'scanStaleSeconds',
    'processingStaleSeconds',
    'sourceSchemaVersion',
    'bookingEventId',
  ]);
  if (
    p['sourceSchemaVersion'] !== undefined &&
    ![1, 2].includes(p['sourceSchemaVersion'] as number)
  )
    throw new Error('validation_failed');
  if (
    p['bookingEventId'] !== undefined &&
    (p['sourceSchemaVersion'] !== 2 ||
      typeof p['bookingEventId'] !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(p['bookingEventId']) ||
      p['bookingEventId'] === '00000000-0000-0000-0000-000000000000')
  )
    throw new Error('validation_failed');
  for (const k of ['scanStaleSeconds', 'processingStaleSeconds']) {
    const v = p[k];
    if (v !== undefined && (typeof v !== 'number' || !Number.isInteger(v) || v < 60 || v > 604800))
      throw new Error('validation_failed');
  }
  return p;
}
export function parseQueryOperationalAttentionRequest(value: unknown): Record<string, unknown> {
  const p = route(value, ['after', 'through', 'limit', 'credentialAccount']);
  const account = p['credentialAccount'];
  if (
    account !== undefined &&
    (typeof account !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(account))
  )
    throw new Error('validation_failed');
  for (const k of ['after', 'through']) {
    const v = p[k];
    if (v !== undefined && (typeof v !== 'string' || !/^(0|[1-9][0-9]{0,17})$/.test(v)))
      throw new Error('validation_failed');
  }
  const limit = p['limit'];
  if (
    limit !== undefined &&
    (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 100)
  )
    throw new Error('validation_failed');
  return p;
}

export function parseLookupNotificationArtifactRequest(value: unknown): Record<string, unknown> {
  const p = asRecord(value);
  assertExactKeys(p, ['sha256']);
  if (typeof p['sha256'] !== 'string' || !/^[0-9a-f]{64}$/.test(p['sha256']))
    throw new Error('validation_failed');
  return p;
}
