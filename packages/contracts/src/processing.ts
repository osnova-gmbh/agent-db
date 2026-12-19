import { parseInputAttachments } from './binary-artifacts.js';
import { assertExactKeys } from './event-parse-primitives.js';
import { parseAcceptCaseIntakeRequest } from './intakes.js';
import {
  asRecord,
  requireInteger,
  requireNonNegativeInteger,
  requireString,
  SHA256,
} from './parse.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const PROCESSING_OUTCOMES = ['completed', 'retry', 'review_required', 'paused'] as const;

function bounded(record: Record<string, unknown>, key: string, maximum = 128): string {
  const value = requireString(record, key);
  if (value.length > maximum || value !== record[key]) throw new Error('validation_failed');
  return value;
}

function uuid(record: Record<string, unknown>, key: string): string {
  const value = bounded(record, key, 36);
  if (!UUID.test(value)) throw new Error('validation_failed');
  return value;
}

export function parseAdmitProcessingIntakeRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, [
    'namespace',
    'sourceArtifactId',
    'contentSha256',
    'configurationSha256',
    'governanceSnapshotId',
    'intake',
    'installationId',
    'inputAttachments',
    'maxAttempts',
    'retryDelaySeconds',
  ]);
  const contentSha256 = bounded(record, 'contentSha256', 64);
  const configurationSha256 = bounded(record, 'configurationSha256', 64);
  if (!SHA256.test(contentSha256) || !SHA256.test(configurationSha256))
    throw new Error('validation_failed');
  const maxAttempts =
    record['maxAttempts'] === undefined ? 3 : requireInteger(record, 'maxAttempts');
  const retryDelaySeconds =
    record['retryDelaySeconds'] === undefined ? 60 : requireInteger(record, 'retryDelaySeconds');
  if (maxAttempts > 10 || retryDelaySeconds > 86400) throw new Error('validation_failed');
  const inputAttachments = parseInputAttachments(record['inputAttachments']);
  const sourceArtifactId = uuid(record, 'sourceArtifactId');
  if (
    !inputAttachments.some(
      (item) => item.artifactId === sourceArtifactId && item.sha256 === contentSha256,
    )
  )
    throw new Error('validation_failed');
  return {
    namespace: bounded(record, 'namespace'),
    sourceArtifactId,
    contentSha256,
    configurationSha256,
    ...(record['governanceSnapshotId'] === undefined
      ? {}
      : { governanceSnapshotId: uuid(record, 'governanceSnapshotId') }),
    intake: parseAcceptCaseIntakeRequest(record['intake']),
    inputAttachments,
    maxAttempts,
    retryDelaySeconds,
    ...(record['installationId'] === undefined
      ? {}
      : { installationId: uuid(record, 'installationId') }),
  };
}

export function parseSettleProcessingAttemptRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, [
    'generation',
    'outcome',
    'reasonCode',
    'resultArtifactId',
    'awaitedActionId',
    'checkpointId',
  ]);
  const outcome = bounded(record, 'outcome');
  if (!(PROCESSING_OUTCOMES as readonly string[]).includes(outcome))
    throw new Error('validation_failed');
  if (record['checkpointId'] !== undefined && outcome !== 'paused')
    throw new Error('validation_failed');
  return {
    generation: requireInteger(record, 'generation'),
    outcome,
    reasonCode: bounded(record, 'reasonCode'),
    resultArtifactId: uuid(record, 'resultArtifactId'),
    ...(record['awaitedActionId'] === undefined
      ? {}
      : { awaitedActionId: uuid(record, 'awaitedActionId') }),
    ...(record['checkpointId'] === undefined ? {} : { checkpointId: uuid(record, 'checkpointId') }),
  };
}

export function parseRequeueProcessingItemRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, ['expectedVersion', 'reasonCode']);
  return {
    expectedVersion: requireInteger(record, 'expectedVersion'),
    reasonCode: bounded(record, 'reasonCode'),
  };
}

export function parseHoldProcessingItemRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, ['reason']);
  return { reason: bounded(record, 'reason', 512) };
}

export function parseLookupCaseIntakeRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, ['source', 'externalEventId']);
  return {
    source: bounded(record, 'source'),
    externalEventId: bounded(record, 'externalEventId', 256),
  };
}

export function parseLookupProcessingItemRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, ['namespace', 'contentSha256']);
  const contentSha256 = bounded(record, 'contentSha256', 64);
  if (!SHA256.test(contentSha256)) throw new Error('validation_failed');
  return { namespace: bounded(record, 'namespace'), contentSha256 };
}

export function parseLookupDiscoveryCheckpointRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, ['namespace', 'key']);
  return { namespace: bounded(record, 'namespace'), key: bounded(record, 'key', 256) };
}

export function parsePutDiscoveryCheckpointRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, ['namespace', 'key', 'expectedVersion', 'state']);
  const state = asRecord(record['state']);
  if (Object.keys(state).length > 256) throw new Error('validation_failed');
  if (new TextEncoder().encode(JSON.stringify(state)).length > 65536)
    throw new Error('validation_failed');
  return {
    namespace: bounded(record, 'namespace'),
    key: bounded(record, 'key', 256),
    expectedVersion: requireNonNegativeInteger(record, 'expectedVersion'),
    state,
  };
}

export function parseImportProcessingItemRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, [
    'admission',
    'state',
    'reasonCode',
    'resultArtifactId',
    'attempts',
    'legacyId',
  ]);
  const state = bounded(record, 'state');
  if (!['completed', 'review_required'].includes(state)) throw new Error('validation_failed');
  const attempts = requireNonNegativeInteger(record, 'attempts');
  if (attempts > 10) throw new Error('validation_failed');
  return {
    admission: parseAdmitProcessingIntakeRequest(record['admission']),
    state,
    attempts,
    reasonCode: bounded(record, 'reasonCode'),
    resultArtifactId: uuid(record, 'resultArtifactId'),
    legacyId: bounded(record, 'legacyId', 256),
  };
}
