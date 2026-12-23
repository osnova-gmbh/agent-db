const OIDC_AUTH = new Set(['platformAdmin', 'tenantAdmin', 'client', 'clientOrAttempt']);
const PAGINATED_RESPONSES = new Set(['CaseGraphPage', 'EventPage', 'CapabilityGrantPage']);

export function isCapabilityGrantPage(operation) {
  return operation.response === 'CapabilityGrantPage';
}

export function extractPathParams(path) {
  const params = [];
  for (const match of path.matchAll(/\{([a-zA-Z]+)\}/g)) {
    params.push(match[1]);
  }
  return params;
}

export function requiresIdempotencyKey(operation) {
  return operation.method === 'POST' && OIDC_AUTH.has(operation.auth);
}

export function isPaginated(operation) {
  return operation.method === 'GET' && PAGINATED_RESPONSES.has(operation.response);
}

export function isCaseGraph(operation) {
  return operation.method === 'GET' && operation.response === 'CaseGraphPage';
}

export function isModuleReadiness(operation) {
  return operation.operationId === 'getWorkerModuleReadiness';
}

export function isMessageRead(operation) {
  return (
    operation.method === 'GET' && ['getMessage', 'listMessages'].includes(operation.operationId)
  );
}

export function securityForAuth(auth) {
  switch (auth) {
    case 'public':
      return [];
    case 'platformAdmin':
    case 'tenantAdmin':
    case 'client':
      return [{ oidcBearer: [] }];
    case 'clientOrAttempt':
      return [{ oidcBearer: [] }, { attemptAuth: [] }];
    case 'poolWorker':
      return [{ poolWorkerCredential: [] }];
    case 'attempt':
      return [{ attemptAuth: [] }];
    case 'providerDispatch':
      return [{ providerDispatchCredential: [] }];
    case 'providerCallback':
      return [{ providerCallbackSignature: [] }];
    default:
      throw new Error(`unknown auth class ${auth}`);
  }
}

/** The OpenAPI tag; a client route that also admits attempt auth stays in the client API. */
export function tagForAuth(auth) {
  return auth === 'clientOrAttempt' ? 'client' : auth;
}

export function operationParameters(operation) {
  const parameters = extractPathParams(operation.path).map((name) => ({
    name,
    in: 'path',
    required: true,
    schema: pathParamSchema(name),
  }));
  if (requiresIdempotencyKey(operation)) {
    parameters.push({
      name: 'Idempotency-Key',
      in: 'header',
      required: true,
      schema: {
        type: 'string',
        minLength: 1,
        maxLength: 256,
      },
    });
  }
  if (operation.auth === 'attempt') {
    parameters.push(
      {
        name: 'X-AgentDb-Attempt-Token',
        in: 'header',
        required: true,
        schema: { type: 'string', pattern: '^[0-9a-f]{64}$', minLength: 64, maxLength: 64 },
      },
      {
        name: 'X-AgentDb-Worker-Request-Id',
        in: 'header',
        required: false,
        schema: { $ref: '#/components/schemas/AgentDbId' },
      },
    );
  }
  if (operation.auth === 'clientOrAttempt') {
    // Present only with the pool-worker bearer: the edge then authenticates the attempt the
    // token names instead of an OIDC client.
    parameters.push({
      name: 'X-AgentDb-Attempt-Token',
      in: 'header',
      required: false,
      schema: { type: 'string', pattern: '^[0-9a-f]{64}$', minLength: 64, maxLength: 64 },
    });
  }
  if (operation.auth === 'providerCallback') {
    parameters.push({
      name: 'X-AgentDb-Timestamp',
      in: 'header',
      required: true,
      schema: { type: 'string', pattern: '^[0-9]+$', minLength: 1, maxLength: 16 },
    });
  }
  if (isPaginated(operation)) {
    parameters.push(
      {
        name: 'limit',
        in: 'query',
        required: false,
        schema: {
          type: 'integer',
          minimum: 1,
          maximum: isCapabilityGrantPage(operation) ? 100 : 4096,
        },
      },
      {
        name: 'after',
        in: 'query',
        required: false,
        schema: isCapabilityGrantPage(operation)
          ? { type: 'string', format: 'uuid' }
          : { type: 'string', minLength: 1, maxLength: 512 },
      },
      ...(!isCapabilityGrantPage(operation)
        ? [
            {
              name: 'purpose',
              in: 'query',
              required: false,
              schema: {
                type: 'string',
                pattern: '^[a-z][a-z0-9._:-]{0,127}$',
                minLength: 1,
                maxLength: 128,
              },
            },
          ]
        : []),
    );
  }
  if (isCaseGraph(operation)) {
    parameters.push(
      {
        name: 'edgeLimit',
        in: 'query',
        required: false,
        schema: { type: 'integer', minimum: 1, maximum: 4096 },
      },
      {
        name: 'edgeAfter',
        in: 'query',
        required: false,
        schema: { type: 'string', minLength: 1, maxLength: 512 },
      },
    );
  }
  if (isModuleReadiness(operation)) {
    parameters.push({
      name: 'installationId',
      in: 'query',
      required: true,
      schema: { $ref: '#/components/schemas/AgentDbId' },
    });
  }
  if (isMessageRead(operation)) {
    parameters.push({
      name: 'recipientId',
      in: 'query',
      required: true,
      schema: {
        type: 'string',
        minLength: 1,
        maxLength: 256,
        pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]*$',
      },
    });
    if (operation.operationId === 'listMessages')
      parameters.push(
        {
          name: 'limit',
          in: 'query',
          required: false,
          schema: { type: 'integer', minimum: 1, maximum: 100 },
        },
        {
          name: 'after',
          in: 'query',
          required: false,
          schema: { $ref: '#/components/schemas/AgentDbId' },
        },
      );
  }
  return parameters;
}

export const OPENAPI_SECURITY_SCHEMES = {
  oidcBearer: {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description: 'OIDC bearer token for platform, tenant-admin, or client callers.',
  },
  poolWorkerCredential: {
    type: 'http',
    scheme: 'bearer',
    description: 'Configured pool-worker service credential.',
  },
  attemptAuth: {
    type: 'http',
    scheme: 'bearer',
    description: 'Pool-worker credential plus current attempt bearer token.',
  },
  providerDispatchCredential: {
    type: 'http',
    scheme: 'bearer',
    description: 'Opaque credential restricted to one current provider action attempt.',
  },
  providerCallbackSignature: {
    type: 'apiKey',
    in: 'header',
    name: 'X-AgentDb-Signature',
    description: 'HMAC-SHA256 signature over the timestamp and exact callback body bytes.',
  },
};

export const AGENTDB_ID_SCHEMA = {
  type: 'string',
  format: 'uuid',
  minLength: 36,
  maxLength: 36,
};

export const PROVIDER_SLUG_SCHEMA = {
  type: 'string',
  pattern: '^[a-z][a-z0-9-]{1,62}$',
  minLength: 2,
  maxLength: 63,
};

export function pathParamSchema(name) {
  if (name === 'provider') return PROVIDER_SLUG_SCHEMA;
  if (['moduleKey', 'resourceKey', 'commandKey', 'queryKey', 'actionKey'].includes(name))
    return { type: 'string', pattern: '^[a-z][a-z0-9._-]{1,95}$', minLength: 2, maxLength: 96 };
  return { $ref: '#/components/schemas/AgentDbId' };
}
