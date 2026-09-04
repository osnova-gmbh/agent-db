import type { AgentDbId, IsoTimestamp } from './ids.js';
import type { EVENT_ENVELOPE_VERSION } from './schema/event-schemas.js';

export interface EventObjectLink {
  objectId: AgentDbId;
  roleName: string;
}

export interface EventStreamMembership {
  streamId: AgentDbId;
  streamKey: string;
}

export interface EventPayloadArtifactRef {
  artifactId: AgentDbId;
  sha256: string;
  byteLength: number;
  mediaType?: string;
}

export interface EventClassificationCommitment {
  classification: 'public' | 'internal' | 'confidential' | 'restricted';
  classificationRegistryVersion: number;
}

export interface EventRetentionCommitment {
  retentionRegistryVersion: number;
  retentionProfileVersion: number;
}

export interface EventEnvelopeInput {
  envelopeVersion: typeof EVENT_ENVELOPE_VERSION;
  eventId: AgentDbId;
  tenantId: AgentDbId | null;
  typeKey: string;
  typeVersion: number;
  actorPrincipalId: AgentDbId;
  effectivePrincipalId: AgentDbId;
  occurredAt: IsoTimestamp;
  correlationId: AgentDbId;
  causationId: AgentDbId | null;
  sourceIdentity: string | null;
  idempotencyKey: string | null;
  classification: EventClassificationCommitment;
  retention: EventRetentionCommitment;
  payload: Readonly<Record<string, unknown>>;
  payloadArtifact?: EventPayloadArtifactRef;
  objectLinks: EventObjectLink[];
  streamMemberships: EventStreamMembership[];
}
