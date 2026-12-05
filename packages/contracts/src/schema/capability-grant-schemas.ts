import type { ContractSchemaRegistry, JsonSchema } from './types.js';

const uuid = { type: 'string', format: 'uuid' };
const timestamp = { type: 'string', format: 'date-time' };
const moduleScope: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: { moduleKey: { type: 'string', pattern: '^[a-z][a-z0-9._-]{1,95}$' } },
};
const objectScope: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['objectId'],
  properties: {
    objectId: uuid,
    purpose: { type: 'string', pattern: '^[a-z][a-z0-9._:-]{0,127}$' },
    maxClassification: {
      type: 'string',
      enum: ['public', 'internal', 'confidential', 'restricted'],
    },
    validFrom: timestamp,
    validUntil: timestamp,
  },
};
const installationScope: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['installationId'],
  properties: { installationId: uuid },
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
const recipientScope: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['recipientId'],
  properties: { recipientId: { type: 'string', minLength: 1, maxLength: 256 } },
};
const variants = [
  {
    capability: { type: 'string', enum: ['messages.send', 'messages.read', 'messages.cancel'] },
    scope: recipientScope,
  },
  { capability: properties.capability, scope: moduleScope },
  {
    capability: { type: 'string', enum: ['object.read', 'object.events.read'] },
    scope: objectScope,
  },
  {
    capability: { type: 'string', enum: ['agent.settings.read', 'agent.settings.write'] },
    scope: installationScope,
  },
] satisfies Array<{ capability: JsonSchema; scope: JsonSchema }>;

export const CAPABILITY_GRANT_SCHEMAS: ContractSchemaRegistry = {
  GrantCapabilityRequest: {
    type: 'object',
    additionalProperties: false,
    properties: {
      principalId: uuid,
      installationId: uuid,
      capability: properties.capability,
      scope: { oneOf: [moduleScope, objectScope, installationScope, recipientScope] },
    },
    required: ['capability', 'scope'],
    oneOf: ['principalId', 'installationId'].flatMap((target) =>
      variants.map((variant) => ({
        type: 'object',
        additionalProperties: false,
        properties: { [target]: uuid, ...variant },
        required: [target, 'capability', 'scope'],
      })),
    ),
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
