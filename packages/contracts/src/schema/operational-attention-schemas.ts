import { AGENTDB_ID, SHA256_SCHEMA, NON_EMPTY_STRING } from './primitives.js';
import { responseObject, strictRequest, type ContractSchemaRegistry } from './types.js';
const route = {
  namespace: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$' },
  installationId: AGENTDB_ID,
  sourceId: AGENTDB_ID,
  configurationSha256: SHA256_SCHEMA,
  scanGeneration: { type: 'integer', minimum: 1, maximum: 2147483647 },
};
const required = Object.keys(route);
const position = { type: 'string', pattern: '^(0|[1-9][0-9]{0,17})$' };
const threshold = { type: 'integer', minimum: 60, maximum: 604800 };
export const OPERATIONAL_ATTENTION_SCHEMAS: ContractSchemaRegistry = {
  LookupNotificationArtifactRequest: strictRequest({ sha256: SHA256_SCHEMA }, ['sha256']),
  NotificationArtifactLookup: responseObject({ artifact: { type: ['object', 'null'] } }, [
    'artifact',
  ]),
  ObserveOperationalAttentionRequest: strictRequest(
    {
      ...route,
      scanStaleSeconds: threshold,
      processingStaleSeconds: threshold,
      sourceSchemaVersion: { type: 'integer', enum: [1, 2] },
      bookingEventId: AGENTDB_ID,
    },
    required,
  ),
  QueryOperationalAttentionRequest: strictRequest(
    {
      ...route,
      credentialAccount: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$' },
      after: position,
      through: position,
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
    required,
  ),
  OperationalAttentionObservation: responseObject(
    {
      routeKey: SHA256_SCHEMA,
      through: position,
      observedRecords: { type: 'integer', minimum: 0 },
      transitionsCreated: { type: 'integer', minimum: 0 },
    },
    ['routeKey', 'through', 'observedRecords', 'transitionsCreated'],
  ),
  OperationalAttentionPage: responseObject(
    {
      routeKey: SHA256_SCHEMA,
      through: position,
      nextAfter: { anyOf: [position, { type: 'null' }] },
      items: {
        type: 'array',
        maxItems: 100,
        items: responseObject(
          {
            eventId: AGENTDB_ID,
            position,
            incidentAnchor: NON_EMPTY_STRING(128),
            transitionVersion: NON_EMPTY_STRING(128),
            transitionKind: { type: 'string', enum: ['failure', 'recovery', 'booked'] },
            source: { type: 'object' },
          },
          [
            'eventId',
            'position',
            'incidentAnchor',
            'transitionVersion',
            'transitionKind',
            'source',
          ],
        ),
      },
    },
    ['routeKey', 'through', 'nextAfter', 'items'],
  ),
};
