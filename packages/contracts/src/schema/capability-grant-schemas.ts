import type { ContractSchemaRegistry } from './types.js';

const uuid = { type: 'string', format: 'uuid' };
const timestamp = { type: 'string', format: 'date-time' };
const scope = {
  type: 'object',
  additionalProperties: false,
  properties: { moduleKey: { type: 'string', pattern: '^[a-z][a-z0-9._-]{1,95}$' } },
};
const properties = {
  tenantId: uuid,
  grantId: uuid,
  principalId: uuid,
  capability: { type: 'string', maxLength: 128, pattern: '^[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)+$' },
  scope: { type: 'object', additionalProperties: true, maxProperties: 4096 },
  version: { type: 'integer', minimum: 1 },
  createdAt: timestamp,
  updatedAt: timestamp,
  revokedAt: { oneOf: [timestamp, { type: 'null' }] },
};

export const CAPABILITY_GRANT_SCHEMAS: ContractSchemaRegistry = {
  GrantCapabilityRequest: {
    type: 'object',
    additionalProperties: false,
    properties: {
      principalId: uuid,
      installationId: uuid,
      capability: properties.capability,
      scope,
    },
    required: ['capability', 'scope'],
    oneOf: ['principalId', 'installationId'].map((target) => ({
      type: 'object',
      additionalProperties: false,
      properties: { [target]: uuid, capability: properties.capability, scope },
      required: [target, 'capability', 'scope'],
    })),
  },
  RevokeCapabilityRequest: {
    type: 'object',
    additionalProperties: false,
    properties: { expectedVersion: properties.version },
    required: ['expectedVersion'],
  },
  CapabilityGrantResource: {
    type: 'object',
    additionalProperties: true,
    properties,
    required: Object.keys(properties),
  },
  CapabilityGrantPage: {
    type: 'object',
    additionalProperties: true,
    properties: {
      items: {
        type: 'array',
        maxItems: 100,
        items: { $ref: '#/components/schemas/CapabilityGrantResource' },
      },
      nextCursor: { oneOf: [uuid, { type: 'null' }] },
    },
    required: ['items', 'nextCursor'],
  },
};
