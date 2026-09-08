import type {
  EventClassificationCommitment,
  EventRetentionCommitment,
} from './event-envelope-types.js';

export const SIGNAL_TYPE_CONTRACT_VERSION = 'agentdb.signal-type.v1' as const;

export const SIGNAL_TYPE_LIMITS = {
  maxTypeKeyLength: 128,
  maxNormalizerKeyLength: 128,
  maxDisplayNameLength: 128,
} as const;

export type SignalSeverity = 'low' | 'medium' | 'high' | 'critical';

export type SignalRecoverability =
  | 'automatic_retry'
  | 'agent_replan'
  | 'requires_user_input'
  | 'requires_operator'
  | 'nonrecoverable';

export type SignalCompatibilityMode = 'initial' | 'additive' | 'breaking';

export interface SignalSchemaRef {
  schemaKey: string;
  schemaVersion: number;
  schemaSha256: string;
}

export interface SignalTypeCompatibility {
  mode: SignalCompatibilityMode;
  replacesTypeVersion?: number | null;
}

export interface SignalTypeVersionInput {
  contractVersion: typeof SIGNAL_TYPE_CONTRACT_VERSION;
  signalTypeKey: string;
  displayName: string;
  typeVersion: number;
  inputSchema: SignalSchemaRef;
  outputSchema: SignalSchemaRef;
  defaultSeverity: SignalSeverity;
  defaultRecoverability: SignalRecoverability;
  normalizerKey: string;
  normalizerVersion: number;
  compatibility: SignalTypeCompatibility;
  defaultClassification: EventClassificationCommitment;
  defaultRetention: EventRetentionCommitment;
}

/** Normalized signals route feedback; they never grant authority. */
export const SIGNALS_GRANT_AUTHORITY = false as const;

/** Signal projections complement immutable events; they do not replace them. */
export const SIGNALS_REPLACE_EVENTS = false as const;

export function signalRoutingGrantsAuthority(): false {
  return SIGNALS_GRANT_AUTHORITY;
}

export function signalProjectionReplacesEvents(): false {
  return SIGNALS_REPLACE_EVENTS;
}
