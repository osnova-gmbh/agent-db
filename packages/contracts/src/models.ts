export const CONTRACT_VERSION = '1.0.0';
export const OPENAPI_VERSION = '1.0.0';

export type AgentDbId = string;
export type IsoTimestamp = string;
export interface RequestIdentity {
  tenantId: AgentDbId;
  principalId: AgentDbId;
  requestId: AgentDbId;
  correlationId: AgentDbId;
  attemptId?: AgentDbId;
  attemptToken?: string;
}
export interface AgentDbError {
  code: string;
  message: string;
  correlationId: AgentDbId;
}
export interface EventEnvelope<TPayload = unknown> {
  eventId: AgentDbId;
  occurredAt: IsoTimestamp;
  payload: TPayload;
}
export interface ArtifactDescriptor {
  handle: string;
  sha256: string;
  size: number;
  mediaType: string;
  classification: string;
}

export type JsonSchema = Readonly<Record<string, unknown>>;
export type ContractModel<T> = Readonly<{
  schema: JsonSchema;
  fixture: T;
  is(value: unknown): value is T;
}>;

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const string = (value: unknown): value is string => typeof value === 'string';
const id = (value: unknown): value is string => string(value) && value.length > 0;
const timestamp = (value: unknown): value is string => {
  if (!string(value) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)) {
    return false;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().startsWith(`${value.slice(0, 10)}T`);
};
const requiredStrings = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  keys.every((key) => string(value[key]));

const agentDbIdSchema = { type: 'string', minLength: 1 } as const;
const isoTimestampSchema = {
  type: 'string',
  format: 'date-time',
  pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?Z$',
} as const;

export const contractModels = {
  AgentDbId: {
    schema: agentDbIdSchema,
    fixture: 'id_1',
    is: id,
  } satisfies ContractModel<AgentDbId>,
  IsoTimestamp: {
    schema: isoTimestampSchema,
    fixture: '2026-01-01T00:00:00Z',
    is: timestamp,
  } satisfies ContractModel<IsoTimestamp>,
  RequestIdentity: {
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        tenantId: agentDbIdSchema,
        principalId: agentDbIdSchema,
        requestId: agentDbIdSchema,
        correlationId: agentDbIdSchema,
        attemptId: agentDbIdSchema,
        attemptToken: { type: 'string' },
      },
      required: ['tenantId', 'principalId', 'requestId', 'correlationId'],
    },
    fixture: {
      tenantId: 'tenant_1',
      principalId: 'principal_1',
      requestId: 'request_1',
      correlationId: 'correlation_1',
    },
    is: (value): value is RequestIdentity => {
      if (!object(value)) return false;
      const allowed = new Set([
        'tenantId',
        'principalId',
        'requestId',
        'correlationId',
        'attemptId',
        'attemptToken',
      ]);
      return (
        Object.keys(value).every((key) => allowed.has(key)) &&
        ['tenantId', 'principalId', 'requestId', 'correlationId'].every((key) => id(value[key])) &&
        (value.attemptId === undefined || id(value.attemptId)) &&
        (value.attemptToken === undefined || string(value.attemptToken))
      );
    },
  } satisfies ContractModel<RequestIdentity>,
  AgentDbError: {
    schema: {
      type: 'object',
      additionalProperties: true,
      properties: {
        code: { type: 'string' },
        message: { type: 'string' },
        correlationId: agentDbIdSchema,
      },
      required: ['code', 'message', 'correlationId'],
    },
    fixture: {
      code: 'invalid_request',
      message: 'Invalid request',
      correlationId: 'correlation_1',
    },
    is: (value): value is AgentDbError =>
      object(value) && requiredStrings(value, ['code', 'message']) && id(value.correlationId),
  } satisfies ContractModel<AgentDbError>,
  EventEnvelope: {
    schema: {
      type: 'object',
      additionalProperties: true,
      properties: { eventId: agentDbIdSchema, occurredAt: isoTimestampSchema, payload: {} },
      required: ['eventId', 'occurredAt', 'payload'],
    },
    fixture: { eventId: 'event_1', occurredAt: '2026-01-01T00:00:00Z', payload: {} },
    is: (value): value is EventEnvelope =>
      object(value) && id(value.eventId) && timestamp(value.occurredAt) && 'payload' in value,
  } satisfies ContractModel<EventEnvelope>,
  ArtifactDescriptor: {
    schema: {
      type: 'object',
      additionalProperties: true,
      properties: {
        handle: { type: 'string' },
        sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        size: { type: 'integer', minimum: 0 },
        mediaType: { type: 'string' },
        classification: { type: 'string' },
      },
      required: ['handle', 'sha256', 'size', 'mediaType', 'classification'],
    },
    fixture: {
      handle: 'artifact_1',
      sha256: '0000000000000000000000000000000000000000000000000000000000000000',
      size: 0,
      mediaType: 'application/octet-stream',
      classification: 'internal',
    },
    is: (value): value is ArtifactDescriptor =>
      object(value) &&
      requiredStrings(value, ['handle', 'sha256', 'mediaType', 'classification']) &&
      /^[a-f0-9]{64}$/.test(String(value.sha256)) &&
      Number.isInteger(value.size) &&
      Number(value.size) >= 0,
  } satisfies ContractModel<ArtifactDescriptor>,
} as const;

export type ContractName = keyof typeof contractModels;
