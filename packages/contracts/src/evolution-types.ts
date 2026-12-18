import type { AgentDbId, IsoTimestamp } from './ids.js';
import type { SignalConfigFingerprint } from './signal-v2-types.js';

export const LEARNING_TIERS = [1, 2, 3] as const;
export type LearningTier = (typeof LEARNING_TIERS)[number];

export const LEARNING_STATUSES = [
  'proposed',
  'replayed',
  'trial',
  'adopted',
  'rejected',
  'retired',
] as const;
export type LearningStatus = (typeof LEARNING_STATUSES)[number];

export const EXPERIMENT_KINDS = ['aa', 'paired_ablation', 'shadow_trial', 'budget_pacing'] as const;
export type ExperimentKind = (typeof EXPERIMENT_KINDS)[number];

export const EXPERIMENT_STATUSES = ['planned', 'running', 'completed', 'aborted'] as const;
export type ExperimentStatus = (typeof EXPERIMENT_STATUSES)[number];

/**
 * Immutable Tier-3 / wall surfaces that automated learning proposals and
 * experiments may never mutate.
 */
export const IMMUTABLE_EVOLUTION_WALL_SURFACES: ReadonlySet<string> = new Set([
  'pq_auth',
  'pq_transport',
  'tenant_rls',
  'rls_policy',
  'measurement_code',
  'audit_sampler',
  'financial_wall',
  'wall_guard',
]);

export const EVOLUTION_LIMITS = {
  maxProposalKeyLength: 256,
  maxTargetSurfaceLength: 256,
  maxRuleIdLength: 128,
  maxRationaleLength: 2048,
  maxEvidenceSignalIds: 256,
  maxListLimit: 200,
  defaultListLimit: 50,
} as const;

export interface CreateLearningRequest {
  readonly learningId?: AgentDbId;
  readonly proposalKey: string;
  readonly targetSurface: string;
  readonly ruleId: string | null;
  readonly isWall: boolean;
  readonly tier: LearningTier;
  readonly status: LearningStatus;
  readonly configFingerprint: SignalConfigFingerprint;
  readonly evidenceSignalIds: readonly AgentDbId[];
  readonly replayEvidence: Readonly<Record<string, unknown>>;
  readonly predictionInterval: Readonly<Record<string, unknown>> | null;
  readonly proposedDiff: Readonly<Record<string, unknown>>;
  readonly rationale: string;
  readonly proposedByPrincipalId: AgentDbId | null;
}

export interface LearningRecord {
  readonly tenantId: AgentDbId;
  readonly learningId: AgentDbId;
  readonly proposalKey: string;
  readonly targetSurface: string;
  readonly ruleId: string | null;
  readonly isWall: boolean;
  readonly tier: LearningTier;
  readonly status: LearningStatus;
  readonly configFingerprint: SignalConfigFingerprint;
  readonly evidenceSignalIds: readonly AgentDbId[];
  readonly replayEvidence: Readonly<Record<string, unknown>>;
  readonly predictionInterval: Readonly<Record<string, unknown>> | null;
  readonly proposedDiff: Readonly<Record<string, unknown>>;
  readonly rationale: string;
  readonly proposedByPrincipalId: AgentDbId | null;
  readonly ratifiedByPrincipalId: AgentDbId | null;
  readonly createdAt: IsoTimestamp;
  readonly updatedAt: IsoTimestamp;
  readonly ratifiedAt: IsoTimestamp | null;
}

export interface ListLearningsQuery {
  readonly status?: LearningStatus;
  readonly targetSurface?: string;
  readonly limit: number;
}

export interface CreateExperimentRequest {
  readonly experimentId?: AgentDbId;
  readonly learningId: AgentDbId | null;
  readonly experimentKind: ExperimentKind;
  readonly isWall: boolean;
  readonly status: ExperimentStatus;
  readonly controlFingerprint: SignalConfigFingerprint;
  readonly treatmentFingerprint: SignalConfigFingerprint;
  readonly metrics: Readonly<Record<string, unknown>>;
  readonly predictionInterval: Readonly<Record<string, unknown>> | null;
  readonly startedAt: IsoTimestamp | null;
  readonly finishedAt: IsoTimestamp | null;
}

export interface ExperimentRecord {
  readonly tenantId: AgentDbId;
  readonly experimentId: AgentDbId;
  readonly learningId: AgentDbId | null;
  readonly experimentKind: ExperimentKind;
  readonly isWall: boolean;
  readonly status: ExperimentStatus;
  readonly controlFingerprint: SignalConfigFingerprint;
  readonly treatmentFingerprint: SignalConfigFingerprint;
  readonly metrics: Readonly<Record<string, unknown>>;
  readonly predictionInterval: Readonly<Record<string, unknown>> | null;
  readonly startedAt: IsoTimestamp | null;
  readonly finishedAt: IsoTimestamp | null;
  readonly createdAt: IsoTimestamp;
}

export interface ListExperimentsQuery {
  readonly status?: ExperimentStatus;
  readonly experimentKind?: ExperimentKind;
  readonly learningId?: AgentDbId;
  readonly limit: number;
}
