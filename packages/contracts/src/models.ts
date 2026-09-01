export const CONTRACT_VERSION = '1.0.0';
export const OPENAPI_VERSION = '1.0.0';

type Schema = {
  type?: string | string[];
  pattern?: string;
  minimum?: number;
  properties?: Record<string, Schema>;
  required?: readonly string[];
  additionalProperties?: boolean | Schema;
  $ref?: string;
};

const id: Schema = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]*$' };
const timestamp: Schema = {
  type: 'string',
  pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?Z$',
};
const object = (properties: Record<string, Schema>, required: readonly string[]): Schema => ({
  type: 'object',
  properties,
  required,
  additionalProperties: true,
});

export const models = {
  AgentDbId: { schema: id, fixture: 'id_1' },
  IsoTimestamp: { schema: timestamp, fixture: '1970-01-01T00:00:00Z' },
  RequestIdentity: {
    schema: object(
      {
        tenantId: id,
        principalId: id,
        requestId: id,
        correlationId: id,
        attemptId: id,
        attemptToken: { type: 'string' },
      },
      ['tenantId', 'principalId', 'requestId', 'correlationId'],
    ),
    fixture: {
      tenantId: 'tenant_1',
      principalId: 'principal_1',
      requestId: 'request_1',
      correlationId: 'correlation_1',
    },
  },
  AgentDbError: {
    schema: object({ code: { type: 'string' }, message: { type: 'string' }, correlationId: id }, [
      'code',
      'message',
      'correlationId',
    ]),
    fixture: { code: '', message: '', correlationId: 'correlation_1' },
  },
  EventEnvelope: {
    schema: object({ eventId: id, occurredAt: timestamp, payload: {} }, [
      'eventId',
      'occurredAt',
      'payload',
    ]),
    fixture: { eventId: 'event_1', occurredAt: '1970-01-01T00:00:00Z', payload: null },
  },
  ArtifactDescriptor: {
    schema: object(
      {
        handle: { type: 'string' },
        sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        size: { type: 'integer', minimum: 0 },
        mediaType: { type: 'string' },
        classification: { type: 'string' },
      },
      ['handle', 'sha256', 'size', 'mediaType', 'classification'],
    ),
    fixture: { handle: '', sha256: '0'.repeat(64), size: 0, mediaType: '', classification: '' },
  },
} as const;

export type ModelName = keyof typeof models;

function matches(schema: Schema, value: unknown): boolean {
  if (schema.type === 'string') {
    return typeof value === 'string' && (!schema.pattern || new RegExp(schema.pattern).test(value));
  }
  if (schema.type === 'integer') {
    return (
      Number.isInteger(value) && (schema.minimum === undefined || Number(value) >= schema.minimum)
    );
  }
  if (schema.type === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
    const record = value as Record<string, unknown>;
    if (schema.required?.some((key) => !(key in record))) return false;
    return Object.entries(schema.properties ?? {}).every(
      ([key, child]) => !(key in record) || matches(child, record[key]),
    );
  }
  return true;
}

export function validate(name: ModelName, value: unknown): boolean {
  return matches(models[name].schema, value);
}
