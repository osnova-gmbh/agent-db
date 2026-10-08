import { assertExactKeys } from './event-parse-primitives.js';
import { asRecord, requireInteger, requireString } from './parse.js';

export const RUNTIME_AUDIT_PHASES = {
  lifecycle: ['started', 'completed', 'failed', 'parked'],
  model: ['requested', 'succeeded', 'failed', 'uncertain'],
  tool: ['requested', 'succeeded', 'failed', 'uncertain'],
  decision: ['requested', 'observed', 'expired'],
} as const;

export type RuntimeAuditKind = keyof typeof RUNTIME_AUDIT_PHASES;
export interface RecordRuntimeAuditRequest {
  generation: number;
  eventKey: string;
  kind: RuntimeAuditKind;
  phase: string;
  details: Record<string, string | number>;
  payloadArtifact?: { artifactId: string; sha256: string; byteLength: number; mediaType: string };
}

const code = /^[a-z][a-z0-9._-]{0,127}$/;
const identity = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$/;
const sha256 = /^[0-9a-f]{64}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function details(value: unknown): Record<string, string | number> {
  const fields = value === undefined ? {} : asRecord(value);
  assertExactKeys(fields, [
    'operation',
    'model',
    'provider',
    'tool',
    'decisionId',
    'requestSha256',
    'resultSha256',
    'inputTokens',
    'outputTokens',
    'reasonCode',
    'elapsedMs',
  ]);
  for (const [key, field] of Object.entries(fields)) {
    if (['operation', 'tool', 'reasonCode'].includes(key)) {
      if (typeof field !== 'string' || !code.test(field)) throw new Error('validation_failed');
    } else if (['model', 'provider'].includes(key)) {
      if (typeof field !== 'string' || !identity.test(field)) throw new Error('validation_failed');
    } else if (key === 'decisionId') {
      if (typeof field !== 'string' || !uuid.test(field)) throw new Error('validation_failed');
    } else if (['requestSha256', 'resultSha256'].includes(key)) {
      if (typeof field !== 'string' || !sha256.test(field)) throw new Error('validation_failed');
    } else if (
      typeof field !== 'number' ||
      !Number.isSafeInteger(field) ||
      field < 0 ||
      field > (key === 'elapsedMs' ? 86_400_000 : 1_000_000_000)
    ) {
      throw new Error('validation_failed');
    }
  }
  return fields as Record<string, string | number>;
}

export function parseRecordRuntimeAuditRequest(value: unknown): RecordRuntimeAuditRequest {
  const record = asRecord(value);
  assertExactKeys(record, [
    'generation',
    'eventKey',
    'kind',
    'phase',
    'details',
    'payloadArtifact',
  ]);
  const generation = requireInteger(record, 'generation');
  const eventKey = requireString(record, 'eventKey');
  const kind = requireString(record, 'kind') as RuntimeAuditKind;
  const phase = requireString(record, 'phase');
  if (
    generation < 1 ||
    !code.test(eventKey) ||
    !Object.hasOwn(RUNTIME_AUDIT_PHASES, kind) ||
    !(RUNTIME_AUDIT_PHASES[kind] as readonly string[]).includes(phase)
  ) {
    throw new Error('validation_failed');
  }
  let payloadArtifact: RecordRuntimeAuditRequest['payloadArtifact'];
  if (record['payloadArtifact'] !== undefined) {
    const artifact = asRecord(record['payloadArtifact']);
    assertExactKeys(artifact, ['artifactId', 'sha256', 'byteLength', 'mediaType']);
    const artifactId = requireString(artifact, 'artifactId');
    const digest = requireString(artifact, 'sha256');
    const byteLength = requireInteger(artifact, 'byteLength');
    const mediaType = requireString(artifact, 'mediaType');
    if (
      !uuid.test(artifactId) ||
      !sha256.test(digest) ||
      byteLength < 1 ||
      byteLength > 5_000_000 ||
      mediaType.length > 128 ||
      !/^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/.test(mediaType)
    ) {
      throw new Error('validation_failed');
    }
    payloadArtifact = { artifactId, sha256: digest, byteLength, mediaType };
  }
  return {
    generation,
    eventKey,
    kind,
    phase,
    details: details(record['details']),
    ...(payloadArtifact === undefined ? {} : { payloadArtifact }),
  };
}
