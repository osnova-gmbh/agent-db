import {
  asRecord,
  optionalUuid,
  requireUtcTimestamp,
  requireUuid,
  UUID,
} from './event-parse-primitives.js';
import { requireExactEnum, requireExactNonBlankString } from './signal-exact-string.js';
import { normalizeSignalConfigFingerprint } from './signal-v2-parse.js';
import {
  EVOLUTION_LIMITS,
  EXPERIMENT_KINDS,
  EXPERIMENT_STATUSES,
  IMMUTABLE_EVOLUTION_WALL_SURFACES,
  LEARNING_STATUSES,
  type CreateExperimentRequest,
  type CreateLearningRequest,
  type ExperimentKind,
  type ExperimentStatus,
  type LearningStatus,
  type LearningTier,
  type ListExperimentsQuery,
  type ListLearningsQuery,
} from './evolution-types.js';

const LEARNING_STATUS_SET = new Set<LearningStatus>(LEARNING_STATUSES);
const EXPERIMENT_KIND_SET = new Set<ExperimentKind>(EXPERIMENT_KINDS);
const EXPERIMENT_STATUS_SET = new Set<ExperimentStatus>(EXPERIMENT_STATUSES);

export function isImmutableEvolutionWall(input: {
  readonly isWall?: boolean;
  readonly tier?: number;
  readonly targetSurface?: string;
}): boolean {
  if (input.isWall === true) return true;
  if (input.tier === 3) return true;
  if (
    typeof input.targetSurface === 'string' &&
    IMMUTABLE_EVOLUTION_WALL_SURFACES.has(input.targetSurface.trim().toLowerCase())
  ) {
    return true;
  }
  return false;
}

export function assertEvolutionWallMutable(input: {
  readonly isWall?: boolean;
  readonly tier?: number;
  readonly targetSurface?: string;
}): void {
  if (isImmutableEvolutionWall(input)) {
    throw new Error('policy_denied');
  }
}

function parseOptionalObject(raw: unknown): Readonly<Record<string, unknown>> {
  if (raw === undefined || raw === null) return {};
  return asRecord(raw);
}

function parseNullableObject(raw: unknown): Readonly<Record<string, unknown>> | null {
  if (raw === undefined || raw === null) return null;
  return asRecord(raw);
}

function parseUuidArray(raw: unknown, maxLen: number): readonly string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > maxLen) throw new Error('validation_failed');
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !UUID.test(item)) throw new Error('validation_failed');
    out.push(item);
  }
  return out;
}

function parseLimit(raw: unknown): number {
  if (raw === undefined) return EVOLUTION_LIMITS.defaultListLimit;
  if (
    typeof raw !== 'number' ||
    !Number.isInteger(raw) ||
    raw < 1 ||
    raw > EVOLUTION_LIMITS.maxListLimit
  ) {
    throw new Error('validation_failed');
  }
  return raw;
}

export function parseCreateLearningRequest(value: unknown): CreateLearningRequest {
  const record = asRecord(value);
  const proposalKey = requireExactNonBlankString(
    record,
    'proposalKey',
    EVOLUTION_LIMITS.maxProposalKeyLength,
  );
  const targetSurface = requireExactNonBlankString(
    record,
    'targetSurface',
    EVOLUTION_LIMITS.maxTargetSurfaceLength,
  );
  const rationale = requireExactNonBlankString(
    record,
    'rationale',
    EVOLUTION_LIMITS.maxRationaleLength,
  );

  const rawTier = record['tier'];
  if (rawTier !== 1 && rawTier !== 2 && rawTier !== 3) {
    throw new Error('validation_failed');
  }
  const tier: LearningTier = rawTier;

  const rawIsWall = record['isWall'];
  if (rawIsWall !== undefined && typeof rawIsWall !== 'boolean') {
    throw new Error('validation_failed');
  }
  const isWall = rawIsWall ?? false;

  assertEvolutionWallMutable({ isWall, tier, targetSurface });

  const status =
    record['status'] === undefined
      ? 'proposed'
      : requireExactEnum(record, 'status', LEARNING_STATUS_SET);

  const ruleIdRaw = record['ruleId'];
  let ruleId: string | null = null;
  if (ruleIdRaw !== undefined && ruleIdRaw !== null) {
    ruleId = requireExactNonBlankString(record, 'ruleId', EVOLUTION_LIMITS.maxRuleIdLength);
  }

  const learningId =
    record['learningId'] === undefined ? undefined : requireUuid(record, 'learningId');
  const proposedByPrincipalId =
    record['proposedByPrincipalId'] === undefined
      ? null
      : (optionalUuid(record, 'proposedByPrincipalId') ?? null);

  return {
    ...(learningId !== undefined ? { learningId } : {}),
    proposalKey,
    targetSurface,
    ruleId,
    isWall,
    tier,
    status,
    configFingerprint: normalizeSignalConfigFingerprint(
      record['configFingerprint'] ?? record['config_fingerprint'],
    ),
    evidenceSignalIds: parseUuidArray(
      record['evidenceSignalIds'],
      EVOLUTION_LIMITS.maxEvidenceSignalIds,
    ),
    replayEvidence: parseOptionalObject(record['replayEvidence']),
    predictionInterval: parseNullableObject(record['predictionInterval']),
    proposedDiff: parseOptionalObject(record['proposedDiff']),
    rationale,
    proposedByPrincipalId,
  };
}

export function parseListLearningsQuery(value: unknown): ListLearningsQuery {
  const record = asRecord(value);
  const status =
    record['status'] === undefined
      ? undefined
      : requireExactEnum(record, 'status', LEARNING_STATUS_SET);
  const targetSurface =
    record['targetSurface'] === undefined
      ? undefined
      : requireExactNonBlankString(
          record,
          'targetSurface',
          EVOLUTION_LIMITS.maxTargetSurfaceLength,
        );
  return {
    limit: parseLimit(record['limit']),
    ...(status !== undefined ? { status } : {}),
    ...(targetSurface !== undefined ? { targetSurface } : {}),
  };
}

export function parseCreateExperimentRequest(value: unknown): CreateExperimentRequest {
  const record = asRecord(value);
  const experimentKind = requireExactEnum(record, 'experimentKind', EXPERIMENT_KIND_SET);

  const rawIsWall = record['isWall'];
  if (rawIsWall !== undefined && typeof rawIsWall !== 'boolean') {
    throw new Error('validation_failed');
  }
  const isWall = rawIsWall ?? false;
  assertEvolutionWallMutable({ isWall });

  const status =
    record['status'] === undefined
      ? 'planned'
      : requireExactEnum(record, 'status', EXPERIMENT_STATUS_SET);

  const experimentId =
    record['experimentId'] === undefined ? undefined : requireUuid(record, 'experimentId');
  const learningId =
    record['learningId'] === undefined ? null : (optionalUuid(record, 'learningId') ?? null);
  const startedAt =
    record['startedAt'] === undefined || record['startedAt'] === null
      ? null
      : requireUtcTimestamp(record, 'startedAt');
  const finishedAt =
    record['finishedAt'] === undefined || record['finishedAt'] === null
      ? null
      : requireUtcTimestamp(record, 'finishedAt');

  return {
    ...(experimentId !== undefined ? { experimentId } : {}),
    learningId,
    experimentKind,
    isWall,
    status,
    controlFingerprint: normalizeSignalConfigFingerprint(
      record['controlFingerprint'] ?? record['control_fingerprint'],
    ),
    treatmentFingerprint: normalizeSignalConfigFingerprint(
      record['treatmentFingerprint'] ?? record['treatment_fingerprint'],
    ),
    metrics: parseOptionalObject(record['metrics']),
    predictionInterval: parseNullableObject(record['predictionInterval']),
    startedAt,
    finishedAt,
  };
}

export function parseListExperimentsQuery(value: unknown): ListExperimentsQuery {
  const record = asRecord(value);
  const status =
    record['status'] === undefined
      ? undefined
      : requireExactEnum(record, 'status', EXPERIMENT_STATUS_SET);
  const experimentKind =
    record['experimentKind'] === undefined
      ? undefined
      : requireExactEnum(record, 'experimentKind', EXPERIMENT_KIND_SET);
  const learningId =
    record['learningId'] === undefined ? undefined : requireUuid(record, 'learningId');
  return {
    limit: parseLimit(record['limit']),
    ...(status !== undefined ? { status } : {}),
    ...(experimentKind !== undefined ? { experimentKind } : {}),
    ...(learningId !== undefined ? { learningId } : {}),
  };
}
