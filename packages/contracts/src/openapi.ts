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
const operation = (okSchema: JsonSchema, extra: Record<string, unknown> = {}) => ({
  responses: {
    '200': response(okSchema, 'Successful probe'),
    '405': methodNotAllowed,
    ...extra,
  },
});

export function createOpenApiDocument(): Record<string, unknown> {
  const health = statusSchema('alive');
  health.properties.service = { type: 'string', enum: ['api', 'coordinator'] };
  health.required.push('service');
  const ready = statusSchema('ready');
  const version = { type: 'object', additionalProperties: true };
  return {
    openapi: '3.1.0',
    info: { title: 'AgentDb probe API', version: OPENAPI_VERSION },
    paths: {
      '/health': { get: operation(health), head: operation(health) },
      '/ready': {
        get: operation(ready, { '503': response(statusSchema('unavailable'), 'Not ready') }),
        head: operation(ready, { '503': response(statusSchema('unavailable'), 'Not ready') }),
      },
      '/version': { get: operation(version), head: operation(version) },
    },
    components: {
      schemas: Object.fromEntries(
        Object.entries(contractModels).map(([name, model]) => [name, model.schema]),
      ),
      responses: {
        NotFound: response(statusSchema('not_found'), 'Unknown path'),
        MethodNotAllowed: methodNotAllowed,
      },
    },
  };
}
