import {
  SIGNAL_INSTANCE_CONTRACT_VERSION,
  SIGNAL_INSTANCE_LIMITS,
  type NormalizedSignalInstanceInput,
  type SignalRelatedObjectRef,
  type SignalScopeRefs,
} from './signal-instance-types.js';
import type { SignalRecoverability, SignalSeverity } from './signal-type-types.js';
import {
  parseCaseClassificationCommitment,
  parseCaseRetentionCommitment,
} from './case-type-parse.js';
import { parseNormalizedCodeField } from './normalized-code.js';
import { parseSignalDetailsRecord } from './signal-details-parse.js';
import {
  parseSignalProvenanceCommitments,
  parseSignalSourceEvidenceRef,
} from './signal-instance-provenance-parse.js';
import { assertSignalStatusCoupling, SIGNAL_STATUSES } from './signal-instance-status-parse.js';
import { parseSignalTypeKeyField } from './signal-key.js';
import { requireExactEnum, requireExactNonBlankString } from './signal-exact-string.js';
import {
  asRecord,
  assertExactKeys,
  optionalUuid,
  requireUtcTimestamp,
  requireUuid,
  requireVersionInt,
} from './event-parse-primitives.js';

const RELATED_OBJECT_KEYS = ['objectId', 'roleName'] as const;
const SCOPE_REF_KEYS = ['caseId', 'taskId', 'attemptId', 'executionId', 'actionId'] as const;
const SIGNAL_INSTANCE_KEYS = [
  'contractVersion',
  'signalId',
  'tenantId',
  'sourceIdentity',
  'signalTypeKey',
  'typeVersion',
  'severity',
  'recoverability',
  'relatedObjects',
  'scopeRefs',
  'sourceEvidence',
  'normalizedCode',
  'details',
  'provenance',
  'classification',
  'retention',
  'status',
  'resolutionEventId',
  'supersededSignalId',
  'supersededBySignalId',
  'occurredAt',
  'recordedAt',
] as const;

const SEVERITIES = new Set<SignalSeverity>(['low', 'medium', 'high', 'critical']);
const RECOVERABILITIES = new Set<SignalRecoverability>([
  'automatic_retry',
  'agent_replan',
  'requires_user_input',
  'requires_operator',
  'nonrecoverable',
]);
const ROLE_NAME = /^[a-z][a-z0-9_]{0,62}$/;

function parseRelatedObjectRef(value: unknown): SignalRelatedObjectRef {
  const record = asRecord(value);
  assertExactKeys(record, RELATED_OBJECT_KEYS);
  const roleName = requireExactNonBlankString(
    record,
    'roleName',
    SIGNAL_INSTANCE_LIMITS.maxRelatedObjectRoleLength,
  );
  if (!ROLE_NAME.test(roleName)) throw new Error('validation_failed');
  return { objectId: requireUuid(record, 'objectId'), roleName };
}

function assertUniqueRelatedObjects(objects: readonly SignalRelatedObjectRef[]): void {
  const seen = new Set<string>();
  for (const item of objects) {
    const key = `${item.objectId}\0${item.roleName}`;
    if (seen.has(key)) throw new Error('validation_failed');
    seen.add(key);
  }
}

function parseScopeRefs(value: unknown): SignalScopeRefs {
  const record = asRecord(value);
  assertExactKeys(record, SCOPE_REF_KEYS);
  const scope: SignalScopeRefs = {};
  for (const key of SCOPE_REF_KEYS) {
    if (record[key] !== undefined) {
      scope[key as keyof SignalScopeRefs] = optionalUuid(record, key);
    }
  }
  return scope;
}

function assertSupersessionIdentity(signalId: string, input: NormalizedSignalInstanceInput): void {
  if (input.supersededSignalId === signalId || input.supersededBySignalId === signalId) {
    throw new Error('validation_failed');
  }
  if (
    input.supersededSignalId != null &&
    input.supersededBySignalId != null &&
    input.supersededSignalId === input.supersededBySignalId
  ) {
    throw new Error('validation_failed');
  }
}

export function parseNormalizedSignalInstanceInput(value: unknown): NormalizedSignalInstanceInput {
  const record = asRecord(value);
  assertExactKeys(record, SIGNAL_INSTANCE_KEYS);
  if (record['contractVersion'] !== SIGNAL_INSTANCE_CONTRACT_VERSION) {
    throw new Error('validation_failed');
  }
  const severity = requireExactEnum(record, 'severity', SEVERITIES);
  const recoverability = requireExactEnum(record, 'recoverability', RECOVERABILITIES);
  const status = requireExactEnum(record, 'status', SIGNAL_STATUSES);

  const relatedRaw = record['relatedObjects'];
  if (
    !Array.isArray(relatedRaw) ||
    relatedRaw.length < 1 ||
    relatedRaw.length > SIGNAL_INSTANCE_LIMITS.maxRelatedObjects
  ) {
    throw new Error('validation_failed');
  }
  const relatedObjects = relatedRaw.map(parseRelatedObjectRef);
  assertUniqueRelatedObjects(relatedObjects);

  const signalId = requireUuid(record, 'signalId');
  const instance: NormalizedSignalInstanceInput = {
    contractVersion: SIGNAL_INSTANCE_CONTRACT_VERSION,
    signalId,
    tenantId: requireUuid(record, 'tenantId'),
    sourceIdentity: requireExactNonBlankString(
      record,
      'sourceIdentity',
      SIGNAL_INSTANCE_LIMITS.maxSourceIdentityLength,
    ),
    signalTypeKey: parseSignalTypeKeyField(record, 'signalTypeKey'),
    typeVersion: requireVersionInt(record, 'typeVersion'),
    severity,
    recoverability,
    relatedObjects,
    scopeRefs: parseScopeRefs(record['scopeRefs']),
    sourceEvidence: parseSignalSourceEvidenceRef(record['sourceEvidence']),
    normalizedCode: parseNormalizedCodeField(record, 'normalizedCode'),
    details: parseSignalDetailsRecord(record['details']),
    provenance: parseSignalProvenanceCommitments(record['provenance']),
    classification: parseCaseClassificationCommitment(record['classification']),
    retention: parseCaseRetentionCommitment(record['retention']),
    status,
    occurredAt: requireUtcTimestamp(record, 'occurredAt'),
    recordedAt: requireUtcTimestamp(record, 'recordedAt'),
  };

  if (record['resolutionEventId'] !== undefined) {
    instance.resolutionEventId = optionalUuid(record, 'resolutionEventId');
  }
  if (record['supersededSignalId'] !== undefined) {
    instance.supersededSignalId = optionalUuid(record, 'supersededSignalId');
  }
  if (record['supersededBySignalId'] !== undefined) {
    instance.supersededBySignalId = optionalUuid(record, 'supersededBySignalId');
  }

  assertSupersessionIdentity(signalId, instance);
  assertSignalStatusCoupling(instance);
  return instance;
}

export { parseSignalSourceEvidenceRef } from './signal-instance-provenance-parse.js';
