import {
  CASE_LIFECYCLE,
  CASE_OBJECT_LINK_DIRECTION,
  NON_EMPTY_STRING,
  OBJECT_TYPE_KEY_SCHEMA,
  RELATIONSHIP_TYPE_KEY,
  VERSION_INT,
} from './primitives.js';
import { RFC3339_UTC_TIMESTAMP } from './event-schemas.js';
import {
  CASE_BOUNDED_STATE_PROPERTY_NAMES,
  CASE_BOUNDED_STATE_VALUE,
} from './case-bounded-state-schemas.js';
import type { ContractSchemaRegistry } from './types.js';
import { strictRequest } from './types.js';
import { CASE_TYPE_CONTRACT_VERSION, CASE_TYPE_LIMITS } from '../case-type-types.js';

export { CASE_TYPE_CONTRACT_VERSION, CASE_TYPE_LIMITS };
export {
  CASE_BOUNDED_STATE_PROPERTY_NAMES,
  CASE_BOUNDED_STATE_VALUE,
} from './case-bounded-state-schemas.js';

export const CASE_TYPE_SCHEMAS: ContractSchemaRegistry = {
  CaseBoundedStateValue: CASE_BOUNDED_STATE_VALUE,
  CaseLifecyclePolicyRefInput: strictRequest(
    {
      policyKey: NON_EMPTY_STRING(CASE_TYPE_LIMITS.maxPolicyKeyLength),
      policyVersion: VERSION_INT,
      allowedLifecycles: {
        type: 'array',
        items: CASE_LIFECYCLE,
        minItems: 1,
        maxItems: 4,
        uniqueItems: true,
      },
    },
    ['policyKey', 'policyVersion', 'allowedLifecycles'],
  ),
  CaseCompletionPolicyRefInput: strictRequest({ policyVersion: VERSION_INT }, ['policyVersion']),
  CaseRelationshipConstraintInput: strictRequest(
    {
      relationshipTypeKey: RELATIONSHIP_TYPE_KEY,
      direction: CASE_OBJECT_LINK_DIRECTION,
      allowedCounterpartTypeKeys: {
        type: 'array',
        items: OBJECT_TYPE_KEY_SCHEMA,
        minItems: 1,
        maxItems: CASE_TYPE_LIMITS.maxAllowedObjectTypeKeys,
        uniqueItems: true,
      },
      maxLinksPerCase: VERSION_INT,
      maxCasesPerObject: VERSION_INT,
    },
    ['relationshipTypeKey', 'direction', 'allowedCounterpartTypeKeys'],
  ),
  CaseBoundedStateInput: strictRequest(
    {
      stateVersion: VERSION_INT,
      values: {
        type: 'object',
        propertyNames: CASE_BOUNDED_STATE_PROPERTY_NAMES,
        additionalProperties: { $ref: '#/components/schemas/CaseBoundedStateValue' },
        maxProperties: CASE_TYPE_LIMITS.maxStateProperties,
      },
      updatedAt: RFC3339_UTC_TIMESTAMP,
    },
    ['stateVersion', 'values'],
  ),
  CaseTypeVersionInput: strictRequest(
    {
      contractVersion: { type: 'string', const: CASE_TYPE_CONTRACT_VERSION },
      caseTypeKey: OBJECT_TYPE_KEY_SCHEMA,
      typeVersion: VERSION_INT,
      objectTypeKey: OBJECT_TYPE_KEY_SCHEMA,
      objectTypeVersion: VERSION_INT,
      lifecyclePolicy: { $ref: '#/components/schemas/CaseLifecyclePolicyRefInput' },
      completionPolicy: { $ref: '#/components/schemas/CaseCompletionPolicyRefInput' },
      defaultClassification: { $ref: '#/components/schemas/EventClassificationCommitment' },
      defaultRetention: { $ref: '#/components/schemas/EventRetentionCommitment' },
      stateSchemaVersion: VERSION_INT,
      relationshipConstraints: {
        type: 'array',
        items: { $ref: '#/components/schemas/CaseRelationshipConstraintInput' },
        maxItems: CASE_TYPE_LIMITS.maxRelationshipConstraints,
      },
    },
    [
      'contractVersion',
      'caseTypeKey',
      'typeVersion',
      'objectTypeKey',
      'objectTypeVersion',
      'lifecyclePolicy',
      'completionPolicy',
      'defaultClassification',
      'defaultRetention',
      'stateSchemaVersion',
      'relationshipConstraints',
    ],
  ),
  CaseObjectGraphMembershipInput: strictRequest(
    {
      caseId: { type: 'string', format: 'uuid', minLength: 36, maxLength: 36 },
      objectId: { type: 'string', format: 'uuid', minLength: 36, maxLength: 36 },
      relationshipTypeKey: RELATIONSHIP_TYPE_KEY,
      relationshipId: { type: 'string', format: 'uuid', minLength: 36, maxLength: 36 },
    },
    ['caseId', 'objectId', 'relationshipTypeKey', 'relationshipId'],
  ),
  CaseObjectGraphInput: strictRequest(
    {
      memberships: {
        type: 'array',
        items: { $ref: '#/components/schemas/CaseObjectGraphMembershipInput' },
        minItems: 1,
        maxItems: CASE_TYPE_LIMITS.maxGraphMemberships,
      },
    },
    ['memberships'],
  ),
  ObjectCaseParticipationInput: strictRequest(
    {
      objectId: { type: 'string', format: 'uuid', minLength: 36, maxLength: 36 },
      caseIds: {
        type: 'array',
        items: { type: 'string', format: 'uuid', minLength: 36, maxLength: 36 },
        minItems: 1,
        maxItems: CASE_TYPE_LIMITS.maxGraphMemberships,
        uniqueItems: true,
      },
    },
    ['objectId', 'caseIds'],
  ),
  CaseLinkedObjectsInput: strictRequest(
    {
      caseId: { type: 'string', format: 'uuid', minLength: 36, maxLength: 36 },
      objectIds: {
        type: 'array',
        items: { type: 'string', format: 'uuid', minLength: 36, maxLength: 36 },
        minItems: 1,
        maxItems: CASE_TYPE_LIMITS.maxGraphMemberships,
        uniqueItems: true,
      },
    },
    ['caseId', 'objectIds'],
  ),
};
