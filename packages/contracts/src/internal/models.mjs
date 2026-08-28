export const CONTRACT_VERSION = '1.0.0';
export const OPENAPI_VERSION = '1.0.0';

const id = { type: 'string', minLength: 1 };

export const schemas = {
  AgentDbId: { type: 'string', minLength: 1 },
  IsoTimestamp: { type: 'string', format: 'date-time' },
  RequestIdentity: {
    type: 'object',
    additionalProperties: false,
    required: ['tenantId', 'principalId', 'requestId', 'correlationId'],
    properties: {
      tenantId: id,
      principalId: id,
      requestId: id,
      correlationId: id,
      attemptId: id,
      attemptToken: { type: 'string', minLength: 1 },
    },
  },
  AgentDbError: {
    type: 'object',
    additionalProperties: false,
    required: ['code', 'message', 'correlationId'],
    properties: { code: id, message: id, correlationId: id },
  },
  EventEnvelope: {
    type: 'object',
    additionalProperties: false,
    required: ['eventId', 'occurredAt', 'payload'],
    properties: {
      eventId: id,
      occurredAt: { type: 'string', format: 'date-time' },
      payload: {},
    },
  },
  ArtifactDescriptor: {
    type: 'object',
    additionalProperties: false,
    required: ['handle', 'sha256', 'size', 'mediaType', 'classification'],
    properties: {
      handle: id,
      sha256: { type: 'string', pattern: '^[0-9a-f]{64}$' },
      size: { type: 'integer', minimum: 0 },
      mediaType: id,
      classification: id,
    },
  },
  HealthResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['status', 'service'],
    properties: {
      status: { const: 'alive' },
      service: { type: 'string', enum: ['api', 'coordinator'] },
    },
  },
  ReadinessResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['status'],
    properties: { status: { type: 'string', enum: ['ready', 'unavailable'] } },
  },
  ReleaseManifest: { type: 'object', additionalProperties: true },
};

export const canonicalFixture = {
  tenantId: 't',
  principalId: 'p',
  requestId: 'r',
  correlationId: 'c',
};

export const probePaths = {
  '/health': { schema: 'HealthResponse', responses: { 200: 'alive' } },
  '/ready': { schema: 'ReadinessResponse', responses: { 200: 'ready', 503: 'unavailable' } },
  '/version': { schema: 'ReleaseManifest', responses: { 200: 'version manifest' } },
};

export function validate(schema, value, path = '$') {
  const errors = [];
  if (schema.type === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value))
      return [`${path} must be an object`];
    for (const key of schema.required ?? [])
      if (!(key in value)) errors.push(`${path}.${key} is required`);
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value))
        if (!(key in schema.properties)) errors.push(`${path}.${key} is not allowed`);
    }
    for (const [key, child] of Object.entries(schema.properties ?? {})) {
      if (key in value) errors.push(...validate(child, value[key], `${path}.${key}`));
    }
  } else if (schema.type === 'string') {
    if (typeof value !== 'string') errors.push(`${path} must be a string`);
    else {
      if (schema.minLength && value.length < schema.minLength) errors.push(`${path} is too short`);
      if (schema.pattern && !new RegExp(schema.pattern).test(value))
        errors.push(`${path} has invalid format`);
      if (
        schema.format === 'date-time' &&
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value)
      )
        errors.push(`${path} must be RFC 3339 UTC`);
    }
  } else if (schema.type === 'integer' && !Number.isInteger(value))
    errors.push(`${path} must be an integer`);
  if (schema.minimum !== undefined && value < schema.minimum)
    errors.push(`${path} is below minimum`);
  if (schema.const !== undefined && value !== schema.const)
    errors.push(`${path} must equal ${schema.const}`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path} is not an allowed value`);
  return errors;
}
