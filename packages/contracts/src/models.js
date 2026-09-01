export const CONTRACT_VERSION = '1.0.0';
export const OPENAPI_VERSION = '1.0.0';

const id = { type: 'string', minLength: 1 };
const timestamp = {
  type: 'string',
  format: 'date-time',
  pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?Z$',
};

const object = (properties, required) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: true,
});

export const schemas = {
  AgentDbId: { $schema: 'https://json-schema.org/draft/2020-12/schema', ...id },
  IsoTimestamp: { $schema: 'https://json-schema.org/draft/2020-12/schema', ...timestamp },
  RequestIdentity: object(
    {
      tenantId: { $ref: '#/$defs/AgentDbId' },
      principalId: { $ref: '#/$defs/AgentDbId' },
      requestId: { $ref: '#/$defs/AgentDbId' },
      correlationId: { $ref: '#/$defs/AgentDbId' },
      attemptId: { $ref: '#/$defs/AgentDbId' },
      attemptToken: { type: 'string' },
    },
    ['tenantId', 'principalId', 'requestId', 'correlationId'],
  ),
  AgentDbError: object(
    {
      code: { type: 'string' },
      message: { type: 'string' },
      correlationId: { $ref: '#/$defs/AgentDbId' },
    },
    ['code', 'message', 'correlationId'],
  ),
  EventEnvelope: object(
    {
      eventId: { $ref: '#/$defs/AgentDbId' },
      occurredAt: { $ref: '#/$defs/IsoTimestamp' },
      payload: {},
    },
    ['eventId', 'occurredAt', 'payload'],
  ),
  ArtifactDescriptor: object(
    {
      handle: { type: 'string' },
      sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      size: { type: 'integer', minimum: 0 },
      mediaType: { type: 'string' },
      classification: { type: 'string' },
    },
    ['handle', 'sha256', 'size', 'mediaType', 'classification'],
  ),
};

export const probeSchemas = {
  HealthResponse: object(
    { status: { const: 'alive' }, service: { enum: ['api', 'coordinator'] } },
    ['status', 'service'],
  ),
  ReadyResponse: object({ status: { const: 'ready' } }, ['status']),
  UnavailableResponse: object({ status: { const: 'unavailable' } }, ['status']),
  NotFoundResponse: object({ status: { const: 'not_found' } }, ['status']),
  MethodNotAllowedResponse: object({ status: { const: 'method_not_allowed' } }, ['status']),
};

export const fixtures = {
  AgentDbId: 'id',
  IsoTimestamp: '1970-01-01T00:00:00Z',
  RequestIdentity: {
    tenantId: 'tenant',
    principalId: 'principal',
    requestId: 'request',
    correlationId: 'correlation',
  },
  AgentDbError: { code: '', message: '', correlationId: 'correlation' },
  EventEnvelope: { eventId: 'event', occurredAt: '1970-01-01T00:00:00Z', payload: null },
  ArtifactDescriptor: {
    handle: '',
    sha256: '0000000000000000000000000000000000000000000000000000000000000000',
    size: 0,
    mediaType: '',
    classification: '',
  },
  HealthResponse: { status: 'alive', service: 'api' },
  ReadyResponse: { status: 'ready' },
  UnavailableResponse: { status: 'unavailable' },
  NotFoundResponse: { status: 'not_found' },
  MethodNotAllowedResponse: { status: 'method_not_allowed' },
};

function dereference(schema, root) {
  const name = schema.$ref?.replace('#/$defs/', '');
  return name ? root.$defs[name] : schema;
}

export function validate(schema, value, root = { $defs: schemas }) {
  schema = dereference(schema, root);
  if (schema.const !== undefined && value !== schema.const) return false;
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (schema.type === 'string') {
    return (
      typeof value === 'string' &&
      (schema.minLength === undefined || value.length >= schema.minLength) &&
      (schema.pattern === undefined || new RegExp(schema.pattern).test(value)) &&
      (schema.format !== 'date-time' || isUtcDateTime(value))
    );
  }
  if (schema.type === 'integer') {
    return Number.isInteger(value) && (schema.minimum === undefined || value >= schema.minimum);
  }
  if (schema.type === 'object') {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    if (!schema.required.every((key) => Object.hasOwn(value, key))) return false;
    return Object.entries(schema.properties).every(
      ([key, child]) => !Object.hasOwn(value, key) || validate(child, value[key], root),
    );
  }
  return true;
}

function isUtcDateTime(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?Z$/.exec(value);
  if (!match) return false;
  const [, year, month, day, hour, minute, second] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    date.getUTCHours() === hour &&
    date.getUTCMinutes() === minute &&
    date.getUTCSeconds() === second
  );
}
