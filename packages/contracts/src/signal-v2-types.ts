import type { AgentDbId, IsoTimestamp } from './ids.js';
import type { SignalRecoverability, SignalSeverity } from './signal-type-types.js';
import type { SignalRelatedObjectRef, SignalStatus } from './signal-instance-types.js';

export const SIGNAL_INSTANCE_V2_CONTRACT_VERSION = 'agentdb.signal-instance.v2' as const;

export const SIGNAL_INSTANCE_SUPPORTED_VERSIONS = [
  'agentdb.signal-instance.v1',
  'agentdb.signal-instance.v2',
] as const;

export type SignalContractVersion = (typeof SIGNAL_INSTANCE_SUPPORTED_VERSIONS)[number];

export const SIGNAL_CONSUMER_PLANES = [
  'controller',
  'coding_agent',
  'policy_audit',
  'performance',
  'learning',
] as const;

export type SignalConsumerPlane = (typeof SIGNAL_CONSUMER_PLANES)[number];

export const SIGNAL_VISIBILITY_TIERS = ['worker', 'orchestrator', 'owner_audit'] as const;

export type SignalVisibilityTier = (typeof SIGNAL_VISIBILITY_TIERS)[number];

export const SIGNAL_VIEWER_ROLES = ['worker', 'orchestrator', 'owner', 'auditor'] as const;

export type SignalViewerRole = (typeof SIGNAL_VIEWER_ROLES)[number];

export const SIGNAL_CLASSIFICATIONS = ['public', 'internal', 'confidential', 'restricted'] as const;

export type SignalClassification = (typeof SIGNAL_CLASSIFICATIONS)[number];

export const SIGNAL_NOTIFY_CHANNEL = 'agentdb_signals' as const;

export const SIGNAL_V2_LIMITS = {
  maxSourceIdentityLength: 256,
  maxNormalizedCodeLength: 128,
  maxRequestIdLength: 128,
  maxRuleIdLength: 128,
  maxRelatedObjects: 32,
  maxDetailsUtf8Bytes: 65_536,
  maxListLimit: 200,
  defaultListLimit: 50,
} as const;

/** Immutable execution configuration fingerprint stamped onto signals and events. */
export interface SignalConfigFingerprint {
  readonly policy_set_digest?: string;
  readonly hook_spec_digest?: string;
  readonly agent_version_id?: string;
  readonly model_id?: string;
  readonly prompt_digest?: string;
}

export interface SignalV2ScopeRefs {
  readonly caseId?: AgentDbId | null;
  readonly taskId?: AgentDbId | null;
  readonly runId?: AgentDbId | null;
  readonly workItemId?: AgentDbId | null;
  readonly attemptId?: AgentDbId | null;
  readonly executionId?: AgentDbId | null;
  readonly actionId?: AgentDbId | null;
}

export interface IngestSignalRequest {
  readonly contractVersion: SignalContractVersion;
  readonly signalId?: AgentDbId;
  readonly sourceIdentity: string;
  readonly signalTypeKey: string;
  readonly typeVersion: number;
  readonly severity: SignalSeverity;
  readonly recoverability: SignalRecoverability;
  readonly consumerPlanes: readonly SignalConsumerPlane[];
  readonly visibilityTier: SignalVisibilityTier;
  readonly relatedObjects: readonly SignalRelatedObjectRef[];
  readonly scopeRefs: SignalV2ScopeRefs;
  readonly requestId: string | null;
  readonly ruleId: string | null;
  readonly configFingerprint: SignalConfigFingerprint;
  readonly sourceEvidence: Readonly<Record<string, unknown>>;
  readonly normalizedCode: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly provenance: Readonly<Record<string, unknown>>;
  readonly outputHashHex?: string;
  readonly classification: SignalClassification;
  readonly retention: Readonly<Record<string, unknown>>;
  readonly supersededSignalId: AgentDbId | null;
  readonly occurredAt: IsoTimestamp;
}

export interface SignalRecord {
  readonly tenantId: AgentDbId;
  readonly signalId: AgentDbId;
  readonly contractVersion: SignalContractVersion;
  readonly sourceIdentity: string;
  readonly signalTypeKey: string;
  readonly typeVersion: number;
  readonly severity: SignalSeverity;
  readonly recoverability: SignalRecoverability;
  readonly consumerPlanes: readonly SignalConsumerPlane[];
  readonly visibilityTier: SignalVisibilityTier;
  readonly relatedObjects: readonly SignalRelatedObjectRef[];
  readonly scopeRefs: SignalV2ScopeRefs;
  readonly requestId: string | null;
  readonly ruleId: string | null;
  readonly configFingerprint: SignalConfigFingerprint;
  readonly sourceEvidence: Readonly<Record<string, unknown>>;
  readonly normalizedCode: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly provenance: Readonly<Record<string, unknown>>;
  readonly outputHashHex: string;
  readonly classification: SignalClassification;
  readonly retention: Readonly<Record<string, unknown>>;
  readonly status: SignalStatus;
  readonly resolutionEventId: AgentDbId | null;
  readonly supersededSignalId: AgentDbId | null;
  readonly supersededBySignalId: AgentDbId | null;
  readonly occurredAt: IsoTimestamp;
  readonly recordedAt: IsoTimestamp;
}

export interface IngestSignalResponse {
  readonly signal: SignalRecord;
  readonly deduplicated: boolean;
  readonly supersededSignalId: AgentDbId | null;
  readonly eventId: AgentDbId | null;
}

export interface ListSignalsQuery {
  readonly role: SignalViewerRole;
  readonly status?: SignalStatus;
  readonly signalTypeKey?: string;
  readonly consumerPlane?: SignalConsumerPlane;
  readonly caseId?: AgentDbId;
  readonly runId?: AgentDbId;
  readonly workItemId?: AgentDbId;
  readonly requestId?: string;
  readonly limit: number;
  /** Resume after this position: `recordedAt` (microsecond precision) of the last row seen. */
  readonly cursorRecordedAt?: IsoTimestamp;
  /** Tie-breaker with `cursorRecordedAt`: the last row's `signalId`. Needs `cursorRecordedAt`. */
  readonly cursorSignalId?: AgentDbId;
}

export interface WorkerSignalView {
  readonly viewRole: 'worker';
  readonly signalId: AgentDbId;
  readonly contractVersion: SignalContractVersion;
  readonly signalTypeKey: string;
  readonly typeVersion: number;
  readonly severity: SignalSeverity;
  readonly recoverability: SignalRecoverability;
  readonly normalizedCode: string;
  readonly status: SignalStatus;
  readonly relatedObjects: readonly SignalRelatedObjectRef[];
  readonly scopeRefs: SignalV2ScopeRefs;
  readonly details: Readonly<Record<string, unknown>>;
  readonly occurredAt: IsoTimestamp;
  readonly recordedAt: IsoTimestamp;
}

export interface OrchestratorSignalView {
  readonly viewRole: 'orchestrator';
  readonly signalId: AgentDbId;
  readonly contractVersion: SignalContractVersion;
  readonly sourceIdentity: string;
  readonly signalTypeKey: string;
  readonly typeVersion: number;
  readonly severity: SignalSeverity;
  readonly recoverability: SignalRecoverability;
  readonly consumerPlanes: readonly SignalConsumerPlane[];
  readonly visibilityTier: Exclude<SignalVisibilityTier, 'owner_audit'>;
  readonly normalizedCode: string;
  readonly status: SignalStatus;
  readonly relatedObjects: readonly SignalRelatedObjectRef[];
  readonly scopeRefs: SignalV2ScopeRefs;
  readonly requestId: string | null;
  readonly configFingerprint: SignalConfigFingerprint;
  readonly details: Readonly<Record<string, unknown>>;
  readonly resolutionEventId: AgentDbId | null;
  readonly supersededSignalId: AgentDbId | null;
  readonly supersededBySignalId: AgentDbId | null;
  readonly occurredAt: IsoTimestamp;
  readonly recordedAt: IsoTimestamp;
}

export interface OwnerAuditSignalView extends SignalRecord {
  readonly viewRole: 'owner' | 'auditor';
}

export type ProjectedSignalView = WorkerSignalView | OrchestratorSignalView | OwnerAuditSignalView;

export interface SignalNotificationPayload {
  readonly event: 'inserted' | 'superseded' | 'resolved';
  readonly tenantId: AgentDbId;
  readonly signalId: AgentDbId;
  readonly signalTypeKey: string;
  readonly severity: SignalSeverity;
  readonly recoverability: SignalRecoverability;
  readonly status: SignalStatus;
  readonly visibilityTier: SignalVisibilityTier;
  readonly consumerPlanes: readonly SignalConsumerPlane[];
  readonly requestId: string | null;
  readonly ruleId: string | null;
}
