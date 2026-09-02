type JsonSchema = Readonly<Record<string, unknown>>;

const string = { type: 'string' } as const;
const id = { type: 'string', minLength: 1 } as const;

function object(
  properties: Readonly<Record<string, JsonSchema>>,
  required: readonly string[],
): JsonSchema {
  return { type: 'object', additionalProperties: false, properties, required };
}

/** Runtime authority for the currently public AgentDb wire primitives. */
export const runtimeSchemas = {
  RequestIdentity: object(
    {
      tenantId: id,
      principalId: id,
      requestId: id,
      correlationId: id,
      attemptId: id,
      attemptToken: string,
    },
    ['tenantId', 'principalId', 'requestId', 'correlationId'],
  ),
  AgentDbError: object({ code: string, message: string, correlationId: id }, [
    'code',
    'message',
    'correlationId',
  ]),
  EventEnvelope: object(
    {
      eventId: id,
      occurredAt: { type: 'string', format: 'date-time' },
      payload: {},
    },
    ['eventId', 'occurredAt', 'payload'],
  ),
  ArtifactDescriptor: object(
    {
      handle: string,
      sha256: { type: 'string', pattern: '^[0-9a-f]{64}$' },
      size: { type: 'integer', minimum: 0 },
      mediaType: string,
      classification: string,
    },
    ['handle', 'sha256', 'size', 'mediaType', 'classification'],
  ),
} as const;

/** The same value emitted byte-for-byte to generated/json-schema.json. */
export const contractJsonSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://agentdb.dev/contracts/agentdb-wire-v1.schema.json',
  title: 'AgentDb wire contracts',
  $defs: runtimeSchemas,
} as const;
