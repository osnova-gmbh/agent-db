export const CONTRACT_VERSION = '1.0.0';
export const OPENAPI_VERSION = '1.0.0';

type Schema = {
  type?: string;
  format?: string;
  pattern?: string;
  minimum?: number;
  required?: readonly string[];
  properties?: Readonly<Record<string, Schema>>;
  additionalProperties?: boolean | Schema;
  $ref?: string;
};

const id = { type: 'string', pattern: '^[^\\s]+$' } as const;
const timestamp = {
  type: 'string',
  format: 'date-time',
  pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?Z$',
} as const;

export const contractModels = {
  AgentDbId: id,
  IsoTimestamp: timestamp,
  RequestIdentity: {
    type: 'object',
    required: ['tenantId', 'principalId', 'requestId', 'correlationId'],
    properties: {
      tenantId: { $ref: '#/$defs/AgentDbId' },
      principalId: { $ref: '#/$defs/AgentDbId' },
      requestId: { $ref: '#/$defs/AgentDbId' },
      correlationId: { $ref: '#/$defs/AgentDbId' },
      attemptId: { $ref: '#/$defs/AgentDbId' },
      attemptToken: { type: 'string' },
    },
    additionalProperties: false,
  },
  AgentDbError: {
    type: 'object',
    required: ['code', 'message', 'correlationId'],
    properties: {
      code: { type: 'string' },
      message: { type: 'string' },
      correlationId: { $ref: '#/$defs/AgentDbId' },
    },
    additionalProperties: true,
  },
  EventEnvelope: {
    type: 'object',
    required: ['eventId', 'occurredAt', 'payload'],
    properties: {
      eventId: { $ref: '#/$defs/AgentDbId' },
      occurredAt: { $ref: '#/$defs/IsoTimestamp' },
      payload: {},
    },
    additionalProperties: true,
  },
  ArtifactDescriptor: {
    type: 'object',
    required: ['handle', 'sha256', 'size', 'mediaType', 'classification'],
    properties: {
      handle: { type: 'string' },
      sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      size: { type: 'integer', minimum: 0 },
      mediaType: { type: 'string' },
      classification: { type: 'string' },
    },
    additionalProperties: true,
  },
} as const satisfies Record<string, Schema>;

export type ContractName = keyof typeof contractModels;

export const smallestValidFixtures: Record<ContractName, unknown> = {
  AgentDbId: 'id',
  IsoTimestamp: '2026-01-01T00:00:00Z',
  RequestIdentity: {
    tenantId: 'tenant',
    principalId: 'principal',
    requestId: 'request',
    correlationId: 'correlation',
  },
  AgentDbError: { code: '', message: '', correlationId: 'correlation' },
  EventEnvelope: { eventId: 'event', occurredAt: '2026-01-01T00:00:00Z', payload: null },
  ArtifactDescriptor: {
    handle: '',
    sha256: '0000000000000000000000000000000000000000000000000000000000000000',
    size: 0,
    mediaType: '',
    classification: '',
  },
};

function validateSchema(schema: Schema, value: unknown): boolean {
  if (schema.$ref) {
    const name = schema.$ref.split('/').at(-1) as ContractName;
    return validateSchema(contractModels[name], value);
  }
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
    if (
      schema.additionalProperties === false &&
      Object.keys(record).some((key) => !schema.properties?.[key])
    )
      return false;
    return Object.entries(schema.properties ?? {}).every(
      ([key, property]) => !(key in record) || validateSchema(property, record[key]),
    );
  }
  return true;
}

export function validateContract(name: ContractName, value: unknown): boolean {
  return validateSchema(contractModels[name], value);
}
