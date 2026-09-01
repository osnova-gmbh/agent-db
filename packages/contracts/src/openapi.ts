import { contractModels, OPENAPI_VERSION, type JsonSchema } from './models.js';

const response = (schema: JsonSchema, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
const statusSchema = (
  status: string,
): {
  type: string;
  additionalProperties: boolean;
  properties: Record<string, unknown>;
  required: string[];
} => ({
  type: 'object',
  additionalProperties: true,
  properties: { status: { const: status } },
  required: ['status'],
});
const methodNotAllowed = {
  ...response(statusSchema('method_not_allowed'), 'Method not allowed'),
  headers: {
    Allow: { required: true, schema: { type: 'string', const: 'GET, HEAD' } },
  },
};
const notFound = response(statusSchema('not_found'), 'Unknown path');
const operation = (okSchema: JsonSchema, extra: Record<string, unknown> = {}) => ({
  responses: {
    '200': response(okSchema, 'Successful probe'),
    '404': notFound,
    '405': methodNotAllowed,
    ...extra,
  },
});

const versionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['core', 'api', 'postgres', 'pgboss'],
  properties: {
    core: {
      type: 'object',
      additionalProperties: false,
      required: ['schema', 'migrations'],
      properties: {
        schema: { type: 'string', const: 'core' },
        migrations: { type: 'array', items: { type: 'string' } },
      },
    },
    api: {
      type: 'object',
      additionalProperties: false,
      required: ['package', 'version'],
      properties: {
        package: { type: 'string', const: '@agentdb/api' },
        version: { type: 'string' },
      },
    },
    postgres: {
      type: 'object',
      additionalProperties: true,
      required: ['major'],
      properties: { major: { type: 'integer', const: 17 } },
    },
    pgboss: {
      type: 'object',
      additionalProperties: false,
      required: ['package', 'schema'],
      properties: {
        package: { type: 'string' },
        schema: { type: 'integer' },
      },
    },
    contracts: {
      type: 'object',
      additionalProperties: false,
      required: ['version', 'artifacts'],
      properties: {
        version: { type: 'string' },
        artifacts: { type: 'object', additionalProperties: { type: 'string' } },
      },
    },
    openapi: {
      type: 'object',
      additionalProperties: false,
      required: ['version', 'artifact'],
      properties: {
        version: { type: 'string' },
        artifact: { type: 'string' },
      },
    },
  },
} as const;

export function createOpenApiDocument(): Record<string, unknown> {
  const health = statusSchema('alive');
  health.properties.service = { type: 'string', enum: ['api', 'coordinator'] };
  health.required.push('service');
  const ready = statusSchema('ready');
  return {
    openapi: '3.1.0',
    info: { title: 'AgentDb probe API', version: OPENAPI_VERSION },
    paths: {
      '/health': { get: operation(health), head: operation(health) },
      '/ready': {
        get: operation(ready, { '503': response(statusSchema('unavailable'), 'Not ready') }),
        head: operation(ready, { '503': response(statusSchema('unavailable'), 'Not ready') }),
      },
      '/version': { get: operation(versionSchema), head: operation(versionSchema) },
      '/{unknown}': {
        parameters: [
          {
            name: 'unknown',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        get: { responses: { '404': notFound, '405': methodNotAllowed } },
        head: { responses: { '404': notFound, '405': methodNotAllowed } },
      },
    },
    components: {
      schemas: Object.fromEntries(
        Object.entries(contractModels).map(([name, model]) => [name, model.schema]),
      ),
      responses: {
        NotFound: notFound,
        MethodNotAllowed: methodNotAllowed,
      },
    },
  };
}
