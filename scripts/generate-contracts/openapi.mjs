import {
  AGENTDB_ID_SCHEMA,
  extractPathParams,
  isPaginated,
  OPENAPI_SECURITY_SCHEMES,
  operationParameters,
  pathParamSchema,
  securityForAuth,
  tagForAuth,
} from './operation-rules.mjs';

function cloneJson(value) {
  return structuredClone(value);
}

function materializeSchemas(schemaRegistry, catalogSchemaNames) {
  const schemas = { AgentDbId: AGENTDB_ID_SCHEMA };
  for (const name of catalogSchemaNames) {
    schemas[name] = cloneJson(schemaRegistry[name]);
  }
  return schemas;
}

function errorResponse() {
  return {
    description: 'AgentDb error',
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/AgentDbError' },
      },
    },
  };
}

function buildOperation(operation) {
  const method = operation.method.toLowerCase();
  const parameters = operationParameters(operation);
  const item = {
    operationId: operation.operationId,
    tags: [tagForAuth(operation.auth)],
    security: securityForAuth(operation.auth),
    responses: {
      [String(operation.status)]: {
        description: operation.response,
        content: {
          [operation.responseContentType ?? 'application/json']: {
            schema: { $ref: `#/components/schemas/${operation.response}` },
          },
        },
      },
      401: errorResponse(),
      403: errorResponse(),
      404: errorResponse(),
      409: errorResponse(),
      422: errorResponse(),
      500: errorResponse(),
      default: errorResponse(),
    },
  };
  if (operation.emptyStatus) {
    item.responses[String(operation.emptyStatus)] = { description: 'No work available' };
  }
  if (parameters.length > 0) item.parameters = parameters;
  if (operation.requestContentType === 'application/octet-stream') {
    item.requestBody = {
      required: true,
      content: {
        'application/octet-stream': {
          schema: { type: 'string', format: 'binary' },
        },
      },
    };
  } else if (operation.request) {
    item.requestBody = {
      required: true,
      content: {
        'application/json': {
          schema: { $ref: `#/components/schemas/${operation.request}` },
        },
      },
    };
  }
  if (isPaginated(operation)) {
    item.description = 'Keyset-paginated list using limit and opaque after cursor.';
  }
  return { method, item };
}

export function buildOpenApiDocument({ catalog, schemaRegistry, catalogSchemaNames }) {
  const paths = {};
  for (const operation of catalog.operations) {
    const pathItem = paths[operation.path] ?? (paths[operation.path] = {});
    const { method, item } = buildOperation(operation);
    pathItem[method] = item;
    const declared = extractPathParams(operation.path);
    for (const name of declared) {
      const existing = pathItem.parameters ?? [];
      if (!existing.some((param) => param.name === name && param.in === 'path')) {
        pathItem.parameters = [
          ...existing,
          {
            name,
            in: 'path',
            required: true,
            schema: pathParamSchema(name),
          },
        ];
      }
    }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'AgentDb API',
      version: catalog.api,
      description:
        'Generated from @agentdb/contracts CONTRACT_SCHEMA_REGISTRY and HTTP operation catalog.',
    },
    jsonSchemaDialect: 'https://json-schema.org/draft/2020-12/schema',
    paths,
    components: {
      securitySchemes: OPENAPI_SECURITY_SCHEMES,
      schemas: materializeSchemas(schemaRegistry, catalogSchemaNames),
    },
  };
}
