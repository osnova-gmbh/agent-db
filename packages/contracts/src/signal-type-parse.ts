import {
  SIGNAL_TYPE_CONTRACT_VERSION,
  SIGNAL_TYPE_LIMITS,
  type SignalRecoverability,
  type SignalSchemaRef,
  type SignalSeverity,
  type SignalTypeCompatibility,
  type SignalTypeVersionInput,
} from './signal-type-types.js';
import {
  parseCaseClassificationCommitment,
  parseCaseRetentionCommitment,
} from './case-type-parse.js';
import { assertSignalTypeCompatibility, COMPATIBILITY_MODES } from './signal-type-compat.js';
import { parseSignalTypeKeyField } from './signal-key.js';
import { requireExactEnum, requireExactNonBlankString } from './signal-exact-string.js';
import {
  asRecord,
  assertExactKeys,
  requireString,
  requireVersionInt,
  SHA256,
} from './event-parse-primitives.js';

const SCHEMA_REF_KEYS = ['schemaKey', 'schemaVersion', 'schemaSha256'] as const;
const COMPATIBILITY_KEYS = ['mode', 'replacesTypeVersion'] as const;
const SIGNAL_TYPE_KEYS = [
  'contractVersion',
  'signalTypeKey',
  'displayName',
  'typeVersion',
  'inputSchema',
  'outputSchema',
  'defaultSeverity',
  'defaultRecoverability',
  'normalizerKey',
  'normalizerVersion',
  'compatibility',
  'defaultClassification',
  'defaultRetention',
] as const;

const SEVERITIES = new Set<SignalSeverity>(['low', 'medium', 'high', 'critical']);
const RECOVERABILITIES = new Set<SignalRecoverability>([
  'automatic_retry',
  'agent_replan',
  'requires_user_input',
  'requires_operator',
  'nonrecoverable',
]);

export { parseSignalTypeKey, parseSignalTypeKeyField } from './signal-key.js';

function requireSha256(record: Record<string, unknown>, key: string): string {
  const value = requireString(record, key, 64);
  if (!SHA256.test(value)) throw new Error('validation_failed');
  return value.toLowerCase();
}

function parseSchemaRef(value: unknown): SignalSchemaRef {
  const record = asRecord(value);
  assertExactKeys(record, SCHEMA_REF_KEYS);
  return {
    schemaKey: parseSignalTypeKeyField(record, 'schemaKey'),
    schemaVersion: requireVersionInt(record, 'schemaVersion'),
    schemaSha256: requireSha256(record, 'schemaSha256'),
  };
}

function parseCompatibility(value: unknown): SignalTypeCompatibility {
  const record = asRecord(value);
  assertExactKeys(record, COMPATIBILITY_KEYS);
  const mode = requireExactEnum(record, 'mode', COMPATIBILITY_MODES);
  const compatibility: SignalTypeCompatibility = { mode };
  if (record['replacesTypeVersion'] !== undefined) {
    compatibility.replacesTypeVersion =
      record['replacesTypeVersion'] === null
        ? null
        : requireVersionInt(record, 'replacesTypeVersion');
  }
  if (mode === 'initial') {
    if (compatibility.replacesTypeVersion != null) throw new Error('validation_failed');
  } else if (compatibility.replacesTypeVersion == null) {
    throw new Error('validation_failed');
  }
  return compatibility;
}

export function parseSignalTypeVersionInput(value: unknown): SignalTypeVersionInput {
  const record = asRecord(value);
  assertExactKeys(record, SIGNAL_TYPE_KEYS);
  if (record['contractVersion'] !== SIGNAL_TYPE_CONTRACT_VERSION) {
    throw new Error('validation_failed');
  }
  const defaultSeverity = requireExactEnum(record, 'defaultSeverity', SEVERITIES);
  const defaultRecoverability = requireExactEnum(record, 'defaultRecoverability', RECOVERABILITIES);
  const typeVersion = requireVersionInt(record, 'typeVersion');
  const normalizerKey = parseSignalTypeKeyField(record, 'normalizerKey');
  const compatibility = parseCompatibility(record['compatibility']);
  assertSignalTypeCompatibility(typeVersion, compatibility);
  return {
    contractVersion: SIGNAL_TYPE_CONTRACT_VERSION,
    signalTypeKey: parseSignalTypeKeyField(record, 'signalTypeKey'),
    displayName: requireExactNonBlankString(
      record,
      'displayName',
      SIGNAL_TYPE_LIMITS.maxDisplayNameLength,
    ),
    typeVersion,
    inputSchema: parseSchemaRef(record['inputSchema']),
    outputSchema: parseSchemaRef(record['outputSchema']),
    defaultSeverity,
    defaultRecoverability,
    normalizerKey,
    normalizerVersion: requireVersionInt(record, 'normalizerVersion'),
    compatibility,
    defaultClassification: parseCaseClassificationCommitment(record['defaultClassification']),
    defaultRetention: parseCaseRetentionCommitment(record['defaultRetention']),
  };
}
