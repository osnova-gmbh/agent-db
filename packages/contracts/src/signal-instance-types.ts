import type { AgentDbId, IsoTimestamp } from './ids.js';
import type {
  EventClassificationCommitment,
  EventPayloadArtifactRef,
  EventRetentionCommitment,
} from './event-envelope-types.js';
import type { SignalRecoverability, SignalSeverity } from './signal-type-types.js';

export const SIGNAL_INSTANCE_CONTRACT_VERSION = 'agentdb.signal-instance.v1' as const;

export const SIGNAL_INSTANCE_LIMITS = {
  maxRelatedObjects: 32,
  maxRelatedObjectRoleLength: 63,
  maxNormalizedCodeLength: 128,
  maxSourceIdentityLength: 256,
  maxDetailsProperties: 32,
  maxDetailsStringLength: 1024,
  maxDetailsDepth: 4,
  maxDetailsArrayItems: 16,
  maxInlineDetailsUtf8Bytes: 65_536,
} as const;

export type SignalStatus = 'active' | 'resolved' | 'superseded';

export interface SignalRelatedObjectRef {
  objectId: AgentDbId;
  roleName: string;
}

export interface SignalScopeRefs {
  caseId?: AgentDbId | null;
  taskId?: AgentDbId | null;
  attemptId?: AgentDbId | null;
  executionId?: AgentDbId | null;
  actionId?: AgentDbId | null;
}

/** Immutable observation that sourced the normalized signal; complements, never replaces, events. */
export interface SignalSourceEvidenceRef {
  eventId: AgentDbId;
  payloadArtifact?: EventPayloadArtifactRef;
}

export interface SignalProvenanceCommitments {
  sourceInputHash: string;
  normalizerKey: string;
  normalizerVersion: number;
  normalizerDigest: string;
  configurationDigest: string;
  outputHash: string;
}

/**
 * Internal canonical commitment for a normalized signal projection after server
 * normalization (WS4-T02). Not the future public ingestion request shape.
 * `tenantId`, `signalId`, `recordedAt`, and `status` are server-derived at ingest.
 */
export interface NormalizedSignalInstanceInput {
  contractVersion: typeof SIGNAL_INSTANCE_CONTRACT_VERSION;
  signalId: AgentDbId;
  tenantId: AgentDbId;
  sourceIdentity: string;
  signalTypeKey: string;
  typeVersion: number;
  severity: SignalSeverity;
  recoverability: SignalRecoverability;
  relatedObjects: readonly SignalRelatedObjectRef[];
  scopeRefs: SignalScopeRefs;
  sourceEvidence: SignalSourceEvidenceRef;
  normalizedCode: string;
  details: Readonly<Record<string, unknown>>;
  provenance: SignalProvenanceCommitments;
  classification: EventClassificationCommitment;
  retention: EventRetentionCommitment;
  status: SignalStatus;
  resolutionEventId?: AgentDbId | null;
  supersededSignalId?: AgentDbId | null;
  supersededBySignalId?: AgentDbId | null;
  occurredAt: IsoTimestamp;
  recordedAt: IsoTimestamp;
}

export type SignalBoundedDetailsValue =
  | null
  | boolean
  | number
  | string
  | SignalBoundedDetailsValue[]
  | { readonly [key: string]: SignalBoundedDetailsValue };
