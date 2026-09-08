import type {
  SignalProvenanceCommitments,
  SignalSourceEvidenceRef,
} from './signal-instance-types.js';
import { parsePayloadArtifact } from './event-envelope-parse-parts.js';
import { parseSignalTypeKeyField } from './signal-key.js';
import {
  asRecord,
  assertExactKeys,
  requireString,
  requireUuid,
  requireVersionInt,
  SHA256,
} from './event-parse-primitives.js';

const SOURCE_EVIDENCE_KEYS = ['eventId', 'payloadArtifact'] as const;
const PROVENANCE_KEYS = [
  'sourceInputHash',
  'normalizerKey',
  'normalizerVersion',
  'normalizerDigest',
  'configurationDigest',
  'outputHash',
] as const;

function requireSha256(record: Record<string, unknown>, key: string): string {
  const value = requireString(record, key, 64);
  if (!SHA256.test(value)) throw new Error('validation_failed');
  return value.toLowerCase();
}

export function parseSignalSourceEvidenceRef(value: unknown): SignalSourceEvidenceRef {
  const record = asRecord(value);
  assertExactKeys(record, SOURCE_EVIDENCE_KEYS);
  const evidence: SignalSourceEvidenceRef = { eventId: requireUuid(record, 'eventId') };
  if (record['payloadArtifact'] !== undefined) {
    evidence.payloadArtifact = parsePayloadArtifact(record['payloadArtifact']);
  }
  return evidence;
}

export function parseSignalProvenanceCommitments(value: unknown): SignalProvenanceCommitments {
  const record = asRecord(value);
  assertExactKeys(record, PROVENANCE_KEYS);
  return {
    sourceInputHash: requireSha256(record, 'sourceInputHash'),
    normalizerKey: parseSignalTypeKeyField(record, 'normalizerKey'),
    normalizerVersion: requireVersionInt(record, 'normalizerVersion'),
    normalizerDigest: requireSha256(record, 'normalizerDigest'),
    configurationDigest: requireSha256(record, 'configurationDigest'),
    outputHash: requireSha256(record, 'outputHash'),
  };
}
