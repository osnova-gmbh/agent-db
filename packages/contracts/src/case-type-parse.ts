export { parseCaseBoundedStateInput } from './case-bounded-state-parse.js';

import {
  CASE_TYPE_CONTRACT_VERSION,
  CASE_TYPE_LIMITS,
  type CaseClassificationCommitment,
  type CaseCompletionPolicyRef,
  type CaseLifecycle,
  type CaseLifecyclePolicyRef,
  type CaseLinkedObjectsInput,
  type CaseObjectGraphInput,
  type CaseObjectGraphMembershipInput,
  type CaseRelationshipConstraint,
  type CaseRetentionCommitment,
  type CaseTypeVersionInput,
  type ObjectCaseParticipationInput,
} from './case-type-types.js';
import { assertCaseObjectGraphBatchUniqueness } from './graph-batch-validate.js';
import {
  asRecord,
  assertExactKeys,
  requireClassification,
  requireString,
  requireUuid,
  requireVersionInt,
} from './event-parse-primitives.js';
import { parseObjectTypeKeyField, parseObjectTypeKeyList } from './type-key.js';

const CASE_LIFECYCLES = new Set<CaseLifecycle>(['open', 'waiting', 'completed', 'cancelled']);
const LINK_DIRECTIONS = new Set(['case_to_object', 'object_to_case']);

const LIFECYCLE_POLICY_KEYS = ['policyKey', 'policyVersion', 'allowedLifecycles'] as const;
const COMPLETION_POLICY_KEYS = ['policyVersion'] as const;
const CLASSIFICATION_KEYS = ['classification', 'classificationRegistryVersion'] as const;
const RETENTION_KEYS = ['retentionRegistryVersion', 'retentionProfileVersion'] as const;
const RELATIONSHIP_CONSTRAINT_KEYS = [
  'relationshipTypeKey',
  'direction',
  'allowedCounterpartTypeKeys',
  'maxLinksPerCase',
  'maxCasesPerObject',
] as const;
const CASE_TYPE_KEYS = [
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
] as const;
const GRAPH_MEMBERSHIP_KEYS = [
  'caseId',
  'objectId',
  'relationshipTypeKey',
  'relationshipId',
] as const;
const GRAPH_KEYS = ['memberships'] as const;
const OBJECT_CASE_KEYS = ['objectId', 'caseIds'] as const;
const CASE_LINKED_OBJECTS_KEYS = ['caseId', 'objectIds'] as const;

function parseLifecycles(value: unknown): readonly CaseLifecycle[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 4) {
    throw new Error('validation_failed');
  }
  const seen = new Set<string>();
  const lifecycles: CaseLifecycle[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !CASE_LIFECYCLES.has(item as CaseLifecycle)) {
      throw new Error('validation_failed');
    }
    if (seen.has(item)) throw new Error('validation_failed');
    seen.add(item);
    lifecycles.push(item as CaseLifecycle);
  }
  return lifecycles;
}

export function parseCaseLifecyclePolicyRef(value: unknown): CaseLifecyclePolicyRef {
  const record = asRecord(value);
  assertExactKeys(record, LIFECYCLE_POLICY_KEYS);
  return {
    policyKey: requireString(record, 'policyKey', CASE_TYPE_LIMITS.maxPolicyKeyLength),
    policyVersion: requireVersionInt(record, 'policyVersion'),
    allowedLifecycles: parseLifecycles(record['allowedLifecycles']),
  };
}

export function parseCaseCompletionPolicyRef(value: unknown): CaseCompletionPolicyRef {
  const record = asRecord(value);
  assertExactKeys(record, COMPLETION_POLICY_KEYS);
  return { policyVersion: requireVersionInt(record, 'policyVersion') };
}

export function parseCaseClassificationCommitment(value: unknown): CaseClassificationCommitment {
  const record = asRecord(value);
  assertExactKeys(record, CLASSIFICATION_KEYS);
  return {
    classification: requireClassification(record, 'classification'),
    classificationRegistryVersion: requireVersionInt(record, 'classificationRegistryVersion'),
  };
}

export function parseCaseRetentionCommitment(value: unknown): CaseRetentionCommitment {
  const record = asRecord(value);
  assertExactKeys(record, RETENTION_KEYS);
  return {
    retentionRegistryVersion: requireVersionInt(record, 'retentionRegistryVersion'),
    retentionProfileVersion: requireVersionInt(record, 'retentionProfileVersion'),
  };
}

export function parseCaseRelationshipConstraint(value: unknown): CaseRelationshipConstraint {
  const record = asRecord(value);
  assertExactKeys(record, RELATIONSHIP_CONSTRAINT_KEYS);
  const direction = requireString(record, 'direction', 32);
  if (!LINK_DIRECTIONS.has(direction)) throw new Error('validation_failed');
  const constraint: CaseRelationshipConstraint = {
    relationshipTypeKey: parseObjectTypeKeyField(record, 'relationshipTypeKey'),
    direction: direction as CaseRelationshipConstraint['direction'],
    allowedCounterpartTypeKeys: parseObjectTypeKeyList(
      record['allowedCounterpartTypeKeys'],
      CASE_TYPE_LIMITS.maxAllowedObjectTypeKeys,
    ),
  };
  if (record['maxLinksPerCase'] !== undefined) {
    constraint.maxLinksPerCase = requireVersionInt(record, 'maxLinksPerCase');
  }
  if (record['maxCasesPerObject'] !== undefined) {
    constraint.maxCasesPerObject = requireVersionInt(record, 'maxCasesPerObject');
  }
  return constraint;
}

function parseRelationshipConstraints(value: unknown): readonly CaseRelationshipConstraint[] {
  if (!Array.isArray(value) || value.length > CASE_TYPE_LIMITS.maxRelationshipConstraints) {
    throw new Error('validation_failed');
  }
  return value.map(parseCaseRelationshipConstraint);
}

export function parseCaseTypeVersionInput(value: unknown): CaseTypeVersionInput {
  const record = asRecord(value);
  assertExactKeys(record, CASE_TYPE_KEYS);
  if (record['contractVersion'] !== CASE_TYPE_CONTRACT_VERSION)
    throw new Error('validation_failed');
  return {
    contractVersion: CASE_TYPE_CONTRACT_VERSION,
    caseTypeKey: parseObjectTypeKeyField(record, 'caseTypeKey'),
    typeVersion: requireVersionInt(record, 'typeVersion'),
    objectTypeKey: parseObjectTypeKeyField(record, 'objectTypeKey'),
    objectTypeVersion: requireVersionInt(record, 'objectTypeVersion'),
    lifecyclePolicy: parseCaseLifecyclePolicyRef(record['lifecyclePolicy']),
    completionPolicy: parseCaseCompletionPolicyRef(record['completionPolicy']),
    defaultClassification: parseCaseClassificationCommitment(record['defaultClassification']),
    defaultRetention: parseCaseRetentionCommitment(record['defaultRetention']),
    stateSchemaVersion: requireVersionInt(record, 'stateSchemaVersion'),
    relationshipConstraints: parseRelationshipConstraints(record['relationshipConstraints']),
  };
}

export function parseCaseObjectGraphMembershipInput(
  value: unknown,
): CaseObjectGraphMembershipInput {
  const record = asRecord(value);
  assertExactKeys(record, GRAPH_MEMBERSHIP_KEYS);
  return {
    caseId: requireUuid(record, 'caseId'),
    objectId: requireUuid(record, 'objectId'),
    relationshipTypeKey: parseObjectTypeKeyField(record, 'relationshipTypeKey'),
    relationshipId: requireUuid(record, 'relationshipId'),
  };
}

export function parseCaseObjectGraphInput(value: unknown): CaseObjectGraphInput {
  const record = asRecord(value);
  assertExactKeys(record, GRAPH_KEYS);
  const memberships = record['memberships'];
  if (
    !Array.isArray(memberships) ||
    memberships.length === 0 ||
    memberships.length > CASE_TYPE_LIMITS.maxGraphMemberships
  ) {
    throw new Error('validation_failed');
  }
  const parsed = memberships.map(parseCaseObjectGraphMembershipInput);
  assertCaseObjectGraphBatchUniqueness(parsed);
  return { memberships: parsed };
}

function parseUniqueUuids(value: unknown, maxItems: number): readonly string[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > maxItems) {
    throw new Error('validation_failed');
  }
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const item of value) {
    const record = { id: item };
    const id = requireUuid(record, 'id');
    if (seen.has(id)) throw new Error('validation_failed');
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function parseObjectCaseParticipationInput(value: unknown): ObjectCaseParticipationInput {
  const record = asRecord(value);
  assertExactKeys(record, OBJECT_CASE_KEYS);
  return {
    objectId: requireUuid(record, 'objectId'),
    caseIds: parseUniqueUuids(record['caseIds'], CASE_TYPE_LIMITS.maxGraphMemberships),
  };
}

export function parseCaseLinkedObjectsInput(value: unknown): CaseLinkedObjectsInput {
  const record = asRecord(value);
  assertExactKeys(record, CASE_LINKED_OBJECTS_KEYS);
  return {
    caseId: requireUuid(record, 'caseId'),
    objectIds: parseUniqueUuids(record['objectIds'], CASE_TYPE_LIMITS.maxGraphMemberships),
  };
}

export { assertDistinctGraphEndpoints } from './graph-batch-validate.js';
