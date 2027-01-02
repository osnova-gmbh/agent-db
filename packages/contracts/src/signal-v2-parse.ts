import { createHash } from 'node:crypto';
import {
  asRecord,
  optionalUuid,
  requireUtcTimestamp,
  requireUuid,
  requireVersionInt,
  SHA256,
} from './event-parse-primitives.js';
import { rfc8785 } from './events.js';
import { requireExactEnum, requireExactNonBlankString } from './signal-exact-string.js';
import { parseSignalTypeKeyField } from './signal-key.js';
import type { SignalRelatedObjectRef, SignalStatus } from './signal-instance-types.js';
import type { SignalRecoverability, SignalSeverity } from './signal-type-types.js';
import {
  SIGNAL_CLASSIFICATIONS,
  SIGNAL_CONSUMER_PLANES,
  SIGNAL_INSTANCE_SUPPORTED_VERSIONS,
  SIGNAL_INSTANCE_V2_CONTRACT_VERSION,
  SIGNAL_V2_LIMITS,
  SIGNAL_VIEWER_ROLES,
  SIGNAL_VISIBILITY_TIERS,
  type IngestSignalRequest,
  type ListSignalsQuery,
  type SignalClassification,
  type SignalConfigFingerprint,
  type SignalConsumerPlane,
  type SignalContractVersion,
  type SignalNotificationPayload,
  type SignalV2ScopeRefs,
  type SignalViewerRole,
  type SignalVisibilityTier,
} from './signal-v2-types.js';
import { resolveEffectiveVisibilityTier } from './signal-visibility.js';

const CONTRACT_VERSION_SET = new Set<SignalContractVersion>(SIGNAL_INSTANCE_SUPPORTED_VERSIONS);
const SEVERITY_SET = new Set<SignalSeverity>(['low', 'medium', 'high', 'critical']);
const RECOVERABILITY_SET = new Set<SignalRecoverability>([
  'automatic_retry',
  'agent_replan',
  'requires_user_input',
  'requires_operator',
  'nonrecoverable',
]);
const CONSUMER_PLANE_SET = new Set<SignalConsumerPlane>(SIGNAL_CONSUMER_PLANES);
const VISIBILITY_TIER_SET = new Set<SignalVisibilityTier>(SIGNAL_VISIBILITY_TIERS);
const VIEWER_ROLE_SET = new Set<SignalViewerRole>(SIGNAL_VIEWER_ROLES);
const CLASSIFICATION_SET = new Set<SignalClassification>(SIGNAL_CLASSIFICATIONS);
const STATUS_SET = new Set<SignalStatus>(['active', 'resolved', 'superseded']);
const NOTIFY_EVENT_SET = new Set<'inserted' | 'superseded' | 'resolved'>([
  'inserted',
  'superseded',
  'resolved',
]);

const UPPER_CODE_RE = /^[A-Z][A-Z0-9_]{0,127}$/;
const LOWER_CODE_RE = /^[a-z][a-z0-9_]{0,127}$/;
const ROLE_NAME_RE = /^[a-z][a-z0-9_]{0,62}$/;

const FINGERPRINT_KEY_MAP: Readonly<Record<string, keyof SignalConfigFingerprint>> = {
  policy_set_digest: 'policy_set_digest',
  policySetDigest: 'policy_set_digest',
  hook_spec_digest: 'hook_spec_digest',
  hookSpecDigest: 'hook_spec_digest',
  agent_version_id: 'agent_version_id',
  agentVersionId: 'agent_version_id',
  model_id: 'model_id',
  modelId: 'model_id',
  prompt_digest: 'prompt_digest',
  promptDigest: 'prompt_digest',
};

const SCOPE_REF_KEYS = [
  'caseId',
  'taskId',
  'runId',
  'workItemId',
  'attemptId',
  'executionId',
  'actionId',
] as const;

/**
 * Parses a v1 (lowercase) or v2 (uppercase) normalized code and canonicalizes it
 * to uppercase matching PostgreSQL `core.signals.signals_normalized_code_check`.
 */
export function parseAndCanonicalizeSignalCode(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 128) {
    throw new Error('validation_failed');
  }
  if (value !== value.trim()) throw new Error('validation_failed');
  if (UPPER_CODE_RE.test(value)) return value;
  if (LOWER_CODE_RE.test(value)) return value.toUpperCase();
  throw new Error('validation_failed');
}

export function normalizeSignalConfigFingerprint(value: unknown): SignalConfigFingerprint {
  if (value === undefined || value === null) return {};
  const record = asRecord(value);
  const result: {
    policy_set_digest?: string;
    hook_spec_digest?: string;
    agent_version_id?: string;
    model_id?: string;
    prompt_digest?: string;
  } = {};
  for (const [key, raw] of Object.entries(record)) {
    const canonicalKey = FINGERPRINT_KEY_MAP[key];
    if (!canonicalKey) throw new Error('validation_failed');
    if (raw === undefined || raw === null) continue;
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > 256 || raw !== raw.trim()) {
      throw new Error('validation_failed');
    }
    result[canonicalKey] = raw;
  }
  return result;
}

function parseOptionalBoundedText(
  record: Record<string, unknown>,
  key: string,
  maxLength: number,
): string | null {
  const raw = record[key];
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > maxLength || raw !== raw.trim()) {
    throw new Error('validation_failed');
  }
  return raw;
}

function parseConsumerPlanes(raw: unknown): readonly SignalConsumerPlane[] {
  if (raw === undefined) return ['controller'];
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > SIGNAL_CONSUMER_PLANES.length) {
    throw new Error('validation_failed');
  }
  const seen = new Set<SignalConsumerPlane>();
  const out: SignalConsumerPlane[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string' || !CONSUMER_PLANE_SET.has(entry as SignalConsumerPlane)) {
      throw new Error('validation_failed');
    }
    const plane = entry as SignalConsumerPlane;
    if (!seen.has(plane)) {
      seen.add(plane);
      out.push(plane);
    }
  }
  return out;
}

function parseRelatedObjects(raw: unknown): readonly SignalRelatedObjectRef[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > SIGNAL_V2_LIMITS.maxRelatedObjects) {
    throw new Error('validation_failed');
  }
  const seen = new Set<string>();
  return raw.map((item) => {
    const rec = asRecord(item);
    const roleName = requireExactNonBlankString(rec, 'roleName', 63);
    if (!ROLE_NAME_RE.test(roleName)) throw new Error('validation_failed');
    const objectId = requireUuid(rec, 'objectId');
    const dedup = `${objectId}\0${roleName}`;
    if (seen.has(dedup)) throw new Error('validation_failed');
    seen.add(dedup);
    return { objectId, roleName };
  });
}

function parseScopeRefsV2(raw: unknown): SignalV2ScopeRefs {
  if (raw === undefined || raw === null) return {};
  const rec = asRecord(raw);
  const scope: Record<string, string | null> = {};
  for (const key of Object.keys(rec)) {
    if (!(SCOPE_REF_KEYS as readonly string[]).includes(key)) {
      throw new Error('validation_failed');
    }
    const parsed = optionalUuid(rec, key);
    if (parsed !== undefined) {
      scope[key] = parsed;
    }
  }
  return scope as SignalV2ScopeRefs;
}

function parseClassificationV1OrV2(raw: unknown): SignalClassification {
  if (raw === undefined) return 'internal';
  if (typeof raw === 'string') {
    if (!CLASSIFICATION_SET.has(raw as SignalClassification)) {
      throw new Error('validation_failed');
    }
    return raw as SignalClassification;
  }
  const rec = asRecord(raw);
  return requireExactEnum(rec, 'classification', CLASSIFICATION_SET);
}

function parseBoundedObject(raw: unknown, maxBytes: number): Readonly<Record<string, unknown>> {
  if (raw === undefined || raw === null) return {};
  const rec = asRecord(raw);
  const encoded = JSON.stringify(rec);
  if (Buffer.byteLength(encoded, 'utf8') > maxBytes) {
    throw new Error('validation_failed');
  }
  return rec;
}

export function computeSignalOutputHash(input: {
  readonly contractVersion: SignalContractVersion;
  readonly sourceIdentity: string;
  readonly signalTypeKey: string;
  readonly typeVersion: number;
  readonly severity: SignalSeverity;
  readonly recoverability: SignalRecoverability;
  readonly consumerPlanes: readonly SignalConsumerPlane[];
  readonly normalizedCode: string;
  readonly requestId: string | null;
  readonly ruleId: string | null;
  readonly configFingerprint: SignalConfigFingerprint;
  readonly scopeRefs: SignalV2ScopeRefs;
  readonly relatedObjects: readonly SignalRelatedObjectRef[];
  readonly details: Readonly<Record<string, unknown>>;
}): Buffer {
  const canonical = rfc8785({
    contractVersion: input.contractVersion,
    sourceIdentity: input.sourceIdentity,
    signalTypeKey: input.signalTypeKey,
    typeVersion: input.typeVersion,
    severity: input.severity,
    recoverability: input.recoverability,
    consumerPlanes: input.consumerPlanes,
    normalizedCode: input.normalizedCode,
    requestId: input.requestId,
    ruleId: input.ruleId,
    configFingerprint: input.configFingerprint,
    scopeRefs: input.scopeRefs,
    relatedObjects: input.relatedObjects,
    details: input.details,
  });
  return createHash('sha256')
    .update('agentdb.signal-output.v2\0', 'utf8')
    .update(canonical, 'utf8')
    .digest();
}

export function parseIngestSignalRequest(value: unknown): IngestSignalRequest {
  const record = asRecord(value);
  const contractVersion =
    record['contractVersion'] === undefined
      ? SIGNAL_INSTANCE_V2_CONTRACT_VERSION
      : requireExactEnum(record, 'contractVersion', CONTRACT_VERSION_SET);

  const sourceIdentity = requireExactNonBlankString(
    record,
    'sourceIdentity',
    SIGNAL_V2_LIMITS.maxSourceIdentityLength,
  );
  const signalTypeKey = parseSignalTypeKeyField(record, 'signalTypeKey');
  const typeVersion =
    record['typeVersion'] === undefined ? 1 : requireVersionInt(record, 'typeVersion');
  const severity = requireExactEnum(record, 'severity', SEVERITY_SET);
  const recoverability = requireExactEnum(record, 'recoverability', RECOVERABILITY_SET);
  const consumerPlanes = parseConsumerPlanes(record['consumerPlanes']);
  const normalizedCode = parseAndCanonicalizeSignalCode(record['normalizedCode']);
  const details = parseBoundedObject(record['details'], SIGNAL_V2_LIMITS.maxDetailsUtf8Bytes);
  const provenance = parseBoundedObject(record['provenance'], 16_384);
  const sourceEvidence = parseBoundedObject(record['sourceEvidence'], 16_384);
  const retention = parseBoundedObject(record['retention'], 4_096);
  const relatedObjects = parseRelatedObjects(record['relatedObjects']);
  const scopeRefs = parseScopeRefsV2(record['scopeRefs']);
  const configFingerprint = normalizeSignalConfigFingerprint(
    record['configFingerprint'] ?? record['config_fingerprint'],
  );
  const requestId = parseOptionalBoundedText(
    record,
    'requestId',
    SIGNAL_V2_LIMITS.maxRequestIdLength,
  );
  const ruleId = parseOptionalBoundedText(record, 'ruleId', SIGNAL_V2_LIMITS.maxRuleIdLength);
  const classification = parseClassificationV1OrV2(record['classification']);

  const requestedTier =
    record['visibilityTier'] === undefined
      ? undefined
      : requireExactEnum(record, 'visibilityTier', VISIBILITY_TIER_SET);

  const visibilityTier = resolveEffectiveVisibilityTier({
    signalTypeKey,
    consumerPlanes,
    normalizedCode,
    details,
    ...(requestedTier !== undefined ? { requestedTier } : {}),
  });

  const signalId = record['signalId'] !== undefined ? requireUuid(record, 'signalId') : undefined;
  const supersededSignalId =
    record['supersededSignalId'] === undefined
      ? null
      : (optionalUuid(record, 'supersededSignalId') ?? null);
  if (signalId && supersededSignalId && signalId === supersededSignalId) {
    throw new Error('validation_failed');
  }

  let outputHashHex: string | undefined;
  const rawOutputHash = record['outputHash'] ?? provenance['outputHash'];
  if (rawOutputHash !== undefined && rawOutputHash !== null) {
    if (typeof rawOutputHash !== 'string' || !SHA256.test(rawOutputHash)) {
      throw new Error('validation_failed');
    }
    outputHashHex = rawOutputHash.toLowerCase();
  }

  const occurredAt =
    record['occurredAt'] === undefined
      ? new Date().toISOString()
      : requireUtcTimestamp(record, 'occurredAt');

  return {
    contractVersion,
    ...(signalId !== undefined ? { signalId } : {}),
    sourceIdentity,
    signalTypeKey,
    typeVersion,
    severity,
    recoverability,
    consumerPlanes,
    visibilityTier,
    relatedObjects,
    scopeRefs,
    requestId,
    ruleId,
    configFingerprint,
    sourceEvidence,
    normalizedCode,
    details,
    provenance,
    ...(outputHashHex !== undefined ? { outputHashHex } : {}),
    classification,
    retention,
    supersededSignalId,
    occurredAt,
  };
}

export function parseListSignalsQuery(value: unknown): ListSignalsQuery {
  const record = asRecord(value);
  const role = requireExactEnum(record, 'role', VIEWER_ROLE_SET);
  const status =
    record['status'] === undefined ? undefined : requireExactEnum(record, 'status', STATUS_SET);
  const signalTypeKey =
    record['signalTypeKey'] === undefined
      ? undefined
      : parseSignalTypeKeyField(record, 'signalTypeKey');
  const consumerPlane =
    record['consumerPlane'] === undefined
      ? undefined
      : requireExactEnum(record, 'consumerPlane', CONSUMER_PLANE_SET);
  const caseId = record['caseId'] === undefined ? undefined : requireUuid(record, 'caseId');
  const runId = record['runId'] === undefined ? undefined : requireUuid(record, 'runId');
  const workItemId =
    record['workItemId'] === undefined ? undefined : requireUuid(record, 'workItemId');
  const requestId =
    record['requestId'] === undefined
      ? undefined
      : requireExactNonBlankString(record, 'requestId', SIGNAL_V2_LIMITS.maxRequestIdLength);
  const cursorRecordedAt =
    record['cursorRecordedAt'] === undefined
      ? undefined
      : requireUtcTimestamp(record, 'cursorRecordedAt');
  const cursorSignalId =
    record['cursorSignalId'] === undefined ? undefined : requireUuid(record, 'cursorSignalId');
  // A signal id alone names no position in the (recordedAt, signalId) order.
  if (cursorSignalId !== undefined && cursorRecordedAt === undefined) {
    throw new Error('validation_failed');
  }

  let limit: number = SIGNAL_V2_LIMITS.defaultListLimit;
  if (record['limit'] !== undefined) {
    const rawLimit = record['limit'];
    if (
      typeof rawLimit !== 'number' ||
      !Number.isInteger(rawLimit) ||
      rawLimit < 1 ||
      rawLimit > SIGNAL_V2_LIMITS.maxListLimit
    ) {
      throw new Error('validation_failed');
    }
    limit = rawLimit;
  }

  return {
    role,
    limit,
    ...(status !== undefined ? { status } : {}),
    ...(signalTypeKey !== undefined ? { signalTypeKey } : {}),
    ...(consumerPlane !== undefined ? { consumerPlane } : {}),
    ...(caseId !== undefined ? { caseId } : {}),
    ...(runId !== undefined ? { runId } : {}),
    ...(workItemId !== undefined ? { workItemId } : {}),
    ...(requestId !== undefined ? { requestId } : {}),
    ...(cursorRecordedAt !== undefined ? { cursorRecordedAt } : {}),
    ...(cursorSignalId !== undefined ? { cursorSignalId } : {}),
  };
}

export function parseSignalNotificationPayload(raw: string): SignalNotificationPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('validation_failed');
  }
  const record = asRecord(parsed);
  return {
    event: requireExactEnum(record, 'event', NOTIFY_EVENT_SET),
    tenantId: requireUuid(record, 'tenantId'),
    signalId: requireUuid(record, 'signalId'),
    signalTypeKey: parseSignalTypeKeyField(record, 'signalTypeKey'),
    severity: requireExactEnum(record, 'severity', SEVERITY_SET),
    recoverability: requireExactEnum(record, 'recoverability', RECOVERABILITY_SET),
    status: requireExactEnum(record, 'status', STATUS_SET),
    visibilityTier: requireExactEnum(record, 'visibilityTier', VISIBILITY_TIER_SET),
    consumerPlanes: parseConsumerPlanes(record['consumerPlanes']),
    requestId: parseOptionalBoundedText(record, 'requestId', SIGNAL_V2_LIMITS.maxRequestIdLength),
    ruleId: parseOptionalBoundedText(record, 'ruleId', SIGNAL_V2_LIMITS.maxRuleIdLength),
  };
}
