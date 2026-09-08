import { createHash } from 'node:crypto';
import type {
  ClaimArtifactCommitment,
  ClaimAuthorizedFetchRef,
  ClaimClassification,
  ClaimDeliverableContent,
  ClaimExactCommitment,
} from './claim-resource-types.js';
import {
  CLAIM_FETCH_AUTHORIZATION,
  CLAIM_FETCH_OPERATION_ID,
  CLAIM_FETCH_PATH_TEMPLATE,
  CLAIM_RESOURCE_LIMITS,
} from './claim-resource-types.js';
import {
  asRecord,
  assertExactKeys,
  requireNonNegativeInt,
  requireString,
  requireUuid,
  requireVersionInt,
  SHA256,
} from './event-parse-primitives.js';
import { requireExactEnum } from './signal-exact-string.js';

const CLASSIFICATIONS = new Set<ClaimClassification>([
  'public',
  'internal',
  'confidential',
  'restricted',
]);

const FORBIDDEN_STORAGE_KEYS = ['handle', 'storageHandle', 'uploadUrl', 'downloadUrl'] as const;

function requireSha256(record: Record<string, unknown>, key: string): string {
  const value = requireString(record, key, 64);
  if (!SHA256.test(value)) throw new Error('validation_failed');
  return value.toLowerCase();
}

function requireClassification(record: Record<string, unknown>, key: string): ClaimClassification {
  return requireExactEnum(record, key, CLASSIFICATIONS);
}

function rejectForbiddenStorage(record: Record<string, unknown>): void {
  for (const key of FORBIDDEN_STORAGE_KEYS) {
    if (key in record) throw new Error('validation_failed');
  }
}

export function parseClaimArtifactCommitment(value: unknown): ClaimArtifactCommitment {
  const record = asRecord(value);
  assertExactKeys(record, [
    'artifactId',
    'sha256',
    'byteLength',
    'mediaType',
    'classification',
    'classificationRegistryVersion',
  ]);
  rejectForbiddenStorage(record);
  return {
    artifactId: requireUuid(record, 'artifactId'),
    sha256: requireSha256(record, 'sha256'),
    byteLength: requireNonNegativeInt(record, 'byteLength'),
    mediaType: requireString(record, 'mediaType', CLAIM_RESOURCE_LIMITS.maxMediaTypeLength),
    classification: requireClassification(record, 'classification'),
    classificationRegistryVersion: requireVersionInt(record, 'classificationRegistryVersion'),
  };
}

function assertCommitmentFieldsMatch(
  expected: ClaimArtifactCommitment,
  actual: ClaimArtifactCommitment,
): void {
  if (
    expected.artifactId !== actual.artifactId ||
    expected.sha256 !== actual.sha256 ||
    expected.byteLength !== actual.byteLength ||
    expected.mediaType !== actual.mediaType ||
    expected.classification !== actual.classification ||
    expected.classificationRegistryVersion !== actual.classificationRegistryVersion
  ) {
    throw new Error('validation_failed');
  }
}

function requireInlineUtf8(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string') throw new Error('validation_failed');
  const byteLength = Buffer.byteLength(value, 'utf8');
  if (byteLength > CLAIM_RESOURCE_LIMITS.maxInlineUtf8Bytes) {
    throw new Error('validation_failed');
  }
  return value;
}

function assertInlineMatchesCommitment(
  inlineUtf8: string,
  commitment: ClaimArtifactCommitment,
): void {
  const bytes = Buffer.from(inlineUtf8, 'utf8');
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (digest !== commitment.sha256 || bytes.length !== commitment.byteLength) {
    throw new Error('validation_failed');
  }
}

export function parseClaimAuthorizedFetchRef(
  value: unknown,
  commitment?: ClaimArtifactCommitment,
): ClaimAuthorizedFetchRef {
  const record = asRecord(value);
  assertExactKeys(record, [
    'artifactId',
    'sha256',
    'byteLength',
    'mediaType',
    'classification',
    'classificationRegistryVersion',
    'operationId',
    'authorization',
    'pathTemplate',
  ]);
  rejectForbiddenStorage(record);
  if (record['operationId'] !== CLAIM_FETCH_OPERATION_ID) throw new Error('validation_failed');
  if (record['authorization'] !== CLAIM_FETCH_AUTHORIZATION) throw new Error('validation_failed');
  if (record['pathTemplate'] !== CLAIM_FETCH_PATH_TEMPLATE) throw new Error('validation_failed');
  const parsed: ClaimAuthorizedFetchRef = {
    artifactId: requireUuid(record, 'artifactId'),
    sha256: requireSha256(record, 'sha256'),
    byteLength: requireNonNegativeInt(record, 'byteLength'),
    mediaType: requireString(record, 'mediaType', CLAIM_RESOURCE_LIMITS.maxMediaTypeLength),
    classification: requireClassification(record, 'classification'),
    classificationRegistryVersion: requireVersionInt(record, 'classificationRegistryVersion'),
    operationId: CLAIM_FETCH_OPERATION_ID,
    authorization: CLAIM_FETCH_AUTHORIZATION,
    pathTemplate: CLAIM_FETCH_PATH_TEMPLATE,
  };
  if (commitment) assertCommitmentFieldsMatch(commitment, parsed);
  return parsed;
}

export function parseClaimDeliverableContent(
  value: unknown,
  commitment?: ClaimArtifactCommitment,
): ClaimDeliverableContent {
  const record = asRecord(value);
  rejectForbiddenStorage(record);
  const hasInline = 'inlineUtf8' in record;
  const hasFetch = 'fetch' in record;
  if (hasInline === hasFetch) throw new Error('validation_failed');
  if (hasInline) {
    assertExactKeys(record, ['inlineUtf8']);
    const inlineUtf8 = requireInlineUtf8(record, 'inlineUtf8');
    if (commitment) assertInlineMatchesCommitment(inlineUtf8, commitment);
    return { inlineUtf8 };
  }
  assertExactKeys(record, ['fetch']);
  return { fetch: parseClaimAuthorizedFetchRef(record['fetch'], commitment) };
}

export function parseClaimExactCommitment(value: unknown): ClaimExactCommitment {
  const record = asRecord(value);
  assertExactKeys(record, [
    'artifactId',
    'sha256',
    'byteLength',
    'mediaType',
    'classification',
    'classificationRegistryVersion',
    'delivery',
  ]);
  rejectForbiddenStorage(record);
  const commitment = parseClaimArtifactCommitment({
    artifactId: record['artifactId'],
    sha256: record['sha256'],
    byteLength: record['byteLength'],
    mediaType: record['mediaType'],
    classification: record['classification'],
    classificationRegistryVersion: record['classificationRegistryVersion'],
  });
  const delivery = parseClaimDeliverableContent(record['delivery'], commitment);
  return { ...commitment, delivery };
}
