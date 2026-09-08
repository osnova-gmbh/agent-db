import {
  NON_EMPTY_STRING,
  OBJECT_TYPE_KEY_SCHEMA,
  RELATIONSHIP_AUTHORITY_CLASS,
  RELATIONSHIP_CARDINALITY,
  RELATIONSHIP_DIRECTION,
  RELATIONSHIP_TEMPORAL_BEHAVIOR,
  RELATIONSHIP_TYPE_KEY,
  VERSION_INT,
} from './primitives.js';
import { RFC3339_UTC_TIMESTAMP } from './event-schemas.js';
import type { ContractSchemaRegistry, JsonSchema } from './types.js';
import { strictRequest } from './types.js';
import {
  RELATIONSHIP_TYPE_CONTRACT_VERSION,
  RELATIONSHIP_TYPE_LIMITS,
} from '../relationship-types.js';

export { RELATIONSHIP_TYPE_CONTRACT_VERSION, RELATIONSHIP_TYPE_LIMITS };

const NULL_SCHEMA: JsonSchema = { enum: [null] };

export const RELATIONSHIP_SCHEMAS: ContractSchemaRegistry = {
  ObjectRelationshipTypeVersionInput: strictRequest(
    {
      contractVersion: { type: 'string', const: RELATIONSHIP_TYPE_CONTRACT_VERSION },
      relationshipTypeKey: RELATIONSHIP_TYPE_KEY,
      typeVersion: VERSION_INT,
      direction: RELATIONSHIP_DIRECTION,
      inverseLabel: NON_EMPTY_STRING(RELATIONSHIP_TYPE_LIMITS.maxInverseLabelLength),
      authorityClass: RELATIONSHIP_AUTHORITY_CLASS,
      grantsDerivedAuthority: { type: 'boolean' },
      allowedSourceTypeKeys: {
        type: 'array',
        items: OBJECT_TYPE_KEY_SCHEMA,
        minItems: 1,
        maxItems: RELATIONSHIP_TYPE_LIMITS.maxAllowedTypeKeys,
        uniqueItems: true,
      },
      allowedTargetTypeKeys: {
        type: 'array',
        items: OBJECT_TYPE_KEY_SCHEMA,
        minItems: 1,
        maxItems: RELATIONSHIP_TYPE_LIMITS.maxAllowedTypeKeys,
        uniqueItems: true,
      },
      cardinality: RELATIONSHIP_CARDINALITY,
      temporalBehavior: RELATIONSHIP_TEMPORAL_BEHAVIOR,
    },
    [
      'contractVersion',
      'relationshipTypeKey',
      'typeVersion',
      'direction',
      'authorityClass',
      'grantsDerivedAuthority',
      'allowedSourceTypeKeys',
      'allowedTargetTypeKeys',
      'cardinality',
      'temporalBehavior',
    ],
  ),
  ObjectRelationshipLinkInput: strictRequest(
    {
      relationshipId: { type: 'string', format: 'uuid', minLength: 36, maxLength: 36 },
      fromObjectId: { type: 'string', format: 'uuid', minLength: 36, maxLength: 36 },
      toObjectId: { type: 'string', format: 'uuid', minLength: 36, maxLength: 36 },
      relationshipTypeKey: RELATIONSHIP_TYPE_KEY,
      validFrom: RFC3339_UTC_TIMESTAMP,
      validUntil: {
        oneOf: [RFC3339_UTC_TIMESTAMP, NULL_SCHEMA],
      },
    },
    ['relationshipId', 'fromObjectId', 'toObjectId', 'relationshipTypeKey'],
  ),
  ObjectRelationshipGraphInput: strictRequest(
    {
      links: {
        type: 'array',
        items: { $ref: '#/components/schemas/ObjectRelationshipLinkInput' },
        minItems: 1,
        maxItems: RELATIONSHIP_TYPE_LIMITS.maxGraphLinks,
      },
    },
    ['links'],
  ),
};
