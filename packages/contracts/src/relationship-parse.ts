import {
  RELATIONSHIP_TYPE_CONTRACT_VERSION,
  RELATIONSHIP_TYPE_LIMITS,
  validateRelationshipAuthoritySemantics,
  type ObjectRelationshipGraphInput,
  type ObjectRelationshipLinkInput,
  type ObjectRelationshipTypeVersionInput,
  type RelationshipAuthorityClass,
  type RelationshipCardinality,
  type RelationshipTemporalBehavior,
} from './relationship-types.js';
import {
  assertDistinctGraphEndpoints,
  assertObjectRelationshipGraphBatchUniqueness,
} from './graph-batch-validate.js';
import {
  asRecord,
  assertExactKeys,
  optionalString,
  optionalUtcTimestamp,
  requireString,
  requireUtcTimestamp,
  requireUuid,
  requireVersionInt,
} from './event-parse-primitives.js';
import { assertUtcTimestampAfter } from './event-timestamp-validate.js';
import { parseObjectTypeKeyField, parseObjectTypeKeyList } from './type-key.js';

const RELATIONSHIP_TYPE_KEYS = [
  'contractVersion',
  'relationshipTypeKey',
  'typeVersion',
  'direction',
  'inverseLabel',
  'authorityClass',
  'grantsDerivedAuthority',
  'allowedSourceTypeKeys',
  'allowedTargetTypeKeys',
  'cardinality',
  'temporalBehavior',
] as const;
const LINK_KEYS = [
  'relationshipId',
  'fromObjectId',
  'toObjectId',
  'relationshipTypeKey',
  'validFrom',
  'validUntil',
] as const;
const GRAPH_KEYS = ['links'] as const;

const AUTHORITY_CLASSES = new Set<RelationshipAuthorityClass>([
  'structural',
  'observed',
  'inferred',
  'proposed',
]);
const CARDINALITIES = new Set<RelationshipCardinality>([
  'one_to_one',
  'one_to_many',
  'many_to_one',
  'many_to_many',
]);
const TEMPORAL_BEHAVIORS = new Set<RelationshipTemporalBehavior>(['append_only', 'single_active']);
const DIRECTIONS = new Set(['directed', 'bidirectional']);

export function parseObjectRelationshipTypeVersionInput(
  value: unknown,
): ObjectRelationshipTypeVersionInput {
  const record = asRecord(value);
  assertExactKeys(record, RELATIONSHIP_TYPE_KEYS);
  if (record['contractVersion'] !== RELATIONSHIP_TYPE_CONTRACT_VERSION) {
    throw new Error('validation_failed');
  }
  const direction = requireString(record, 'direction', 32);
  if (!DIRECTIONS.has(direction)) throw new Error('validation_failed');
  const authorityClass = requireString(record, 'authorityClass', 32);
  if (!AUTHORITY_CLASSES.has(authorityClass as RelationshipAuthorityClass)) {
    throw new Error('validation_failed');
  }
  const cardinality = requireString(record, 'cardinality', 32);
  if (!CARDINALITIES.has(cardinality as RelationshipCardinality))
    throw new Error('validation_failed');
  const temporalBehavior = requireString(record, 'temporalBehavior', 32);
  if (!TEMPORAL_BEHAVIORS.has(temporalBehavior as RelationshipTemporalBehavior)) {
    throw new Error('validation_failed');
  }
  if (typeof record['grantsDerivedAuthority'] !== 'boolean') throw new Error('validation_failed');
  validateRelationshipAuthoritySemantics(
    authorityClass as RelationshipAuthorityClass,
    record['grantsDerivedAuthority'],
  );
  const contract: ObjectRelationshipTypeVersionInput = {
    contractVersion: RELATIONSHIP_TYPE_CONTRACT_VERSION,
    relationshipTypeKey: parseObjectTypeKeyField(record, 'relationshipTypeKey'),
    typeVersion: requireVersionInt(record, 'typeVersion'),
    direction: direction as ObjectRelationshipTypeVersionInput['direction'],
    authorityClass: authorityClass as RelationshipAuthorityClass,
    grantsDerivedAuthority: record['grantsDerivedAuthority'],
    allowedSourceTypeKeys: parseObjectTypeKeyList(
      record['allowedSourceTypeKeys'],
      RELATIONSHIP_TYPE_LIMITS.maxAllowedTypeKeys,
    ),
    allowedTargetTypeKeys: parseObjectTypeKeyList(
      record['allowedTargetTypeKeys'],
      RELATIONSHIP_TYPE_LIMITS.maxAllowedTypeKeys,
    ),
    cardinality: cardinality as RelationshipCardinality,
    temporalBehavior: temporalBehavior as RelationshipTemporalBehavior,
  };
  const inverseLabel = optionalString(
    record,
    'inverseLabel',
    RELATIONSHIP_TYPE_LIMITS.maxInverseLabelLength,
  );
  if (inverseLabel !== undefined) contract.inverseLabel = inverseLabel;
  return contract;
}

export function parseObjectRelationshipLinkInput(value: unknown): ObjectRelationshipLinkInput {
  const record = asRecord(value);
  assertExactKeys(record, LINK_KEYS);
  const fromObjectId = requireUuid(record, 'fromObjectId');
  const toObjectId = requireUuid(record, 'toObjectId');
  assertDistinctGraphEndpoints(fromObjectId, toObjectId);
  const link: ObjectRelationshipLinkInput = {
    relationshipId: requireUuid(record, 'relationshipId'),
    fromObjectId,
    toObjectId,
    relationshipTypeKey: parseObjectTypeKeyField(record, 'relationshipTypeKey'),
  };
  const validFrom = optionalUtcTimestamp(record, 'validFrom');
  if (validFrom !== undefined) link.validFrom = validFrom;
  if (record['validUntil'] !== undefined) {
    if (record['validUntil'] === null) {
      link.validUntil = null;
    } else {
      link.validUntil = requireUtcTimestamp(record, 'validUntil');
    }
  }
  if (link.validFrom !== undefined && link.validUntil != null) {
    assertUtcTimestampAfter(link.validUntil, link.validFrom);
  }
  return link;
}

export function parseObjectRelationshipGraphInput(value: unknown): ObjectRelationshipGraphInput {
  const record = asRecord(value);
  assertExactKeys(record, GRAPH_KEYS);
  const links = record['links'];
  if (
    !Array.isArray(links) ||
    links.length === 0 ||
    links.length > RELATIONSHIP_TYPE_LIMITS.maxGraphLinks
  ) {
    throw new Error('validation_failed');
  }
  const parsed = links.map(parseObjectRelationshipLinkInput);
  assertObjectRelationshipGraphBatchUniqueness(parsed);
  return { links: parsed };
}

export { assertRelationshipGraphHasNoSelfLoops } from './graph-batch-validate.js';
