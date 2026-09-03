import { ERROR_CODES } from '../errors.js';
import {
  API_VERSION,
  PRODUCT_VERSION,
  QUEUE_SURFACE,
  SCHEMA_SURFACE,
  SDK_SURFACE,
} from '../catalog.js';
import { NON_EMPTY_STRING, BOUNDED_ERROR_DETAILS } from './primitives.js';
import type { ContractSchemaRegistry } from './types.js';
import { responseObject } from './types.js';

export const INFRA_SCHEMAS: ContractSchemaRegistry = {
  AgentDbError: responseObject(
    {
      code: { type: 'string', enum: [...ERROR_CODES] },
      message: NON_EMPTY_STRING(512),
      correlationId: { type: 'string', format: 'uuid', minLength: 36, maxLength: 36 },
      retryable: { type: 'boolean' },
      details: BOUNDED_ERROR_DETAILS,
    },
    ['code', 'message', 'correlationId', 'retryable', 'details'],
  ),
  HealthResponse: responseObject(
    {
      status: { type: 'string', enum: ['alive'] },
      service: { type: 'string', enum: ['api', 'coordinator'] },
    },
    ['status', 'service'],
  ),
  ReadyResponse: responseObject(
    {
      status: { type: 'string', enum: ['ready', 'unavailable'] },
      dispatchFrozen: { type: 'boolean' },
    },
    ['status', 'dispatchFrozen'],
  ),
  VersionResponse: responseObject(
    {
      product: { type: 'string', const: PRODUCT_VERSION },
      schema: { type: 'string', const: SCHEMA_SURFACE },
      api: { type: 'string', const: API_VERSION },
      queue: { type: 'string', const: QUEUE_SURFACE },
      openapi: { type: 'string', minLength: 64, maxLength: 64, pattern: '^[0-9a-f]{64}$' },
      sdk: { type: 'string', const: SDK_SURFACE },
    },
    ['product', 'schema', 'api', 'queue', 'openapi', 'sdk'],
  ),
};
