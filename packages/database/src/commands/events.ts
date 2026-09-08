import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

export interface EventObjectLinkInput {
  objectId: string;
  roleName: string;
}

export interface EventStreamMembershipInput {
  streamId: string;
  streamKey: string;
}

export interface EventClassificationInput {
  classification: 'public' | 'internal' | 'confidential' | 'restricted';
  classificationRegistryVersion: number;
}

export interface EventRetentionInput {
  retentionRegistryVersion: number;
  retentionProfileVersion: number;
}

export interface EventPayloadArtifactInput {
  artifactId: string;
  sha256: string;
  byteLength: number;
  mediaType?: string;
}

export interface AppendEventAttributedResult {
  eventId: string;
  recordHash: string;
  replayed: boolean;
}

export async function appendEventAttributed(
  client: SqlClient,
  input: {
    tenantId: string;
    eventId?: string;
    typeKey: string;
    typeVersion?: number;
    payload: Record<string, unknown>;
    objectLinks: EventObjectLinkInput[];
    streamMemberships: EventStreamMembershipInput[];
    classification: EventClassificationInput;
    retention: EventRetentionInput;
    payloadArtifact?: EventPayloadArtifactInput | null;
    idempotencyKey?: string | null;
    sourceIdentity?: string | null;
    causationId?: string | null;
    occurredAt?: string | null;
  },
): Promise<AppendEventAttributedResult> {
  const row = await queryOne<{ append_event_attributed: AppendEventAttributedResult }>(
    client,
    `SELECT core.append_event_attributed(
       $1::uuid, $2::uuid, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb,
       $8, $9, $10, $11, $12::jsonb, $13, $14, $15::uuid, $16::timestamptz
     ) AS append_event_attributed`,
    [
      input.tenantId,
      input.eventId ?? randomUUID(),
      input.typeKey,
      input.typeVersion ?? 1,
      JSON.stringify(input.payload),
      JSON.stringify(input.objectLinks),
      JSON.stringify(input.streamMemberships),
      input.classification.classification,
      input.classification.classificationRegistryVersion,
      input.retention.retentionRegistryVersion,
      input.retention.retentionProfileVersion,
      input.payloadArtifact ? JSON.stringify(input.payloadArtifact) : null,
      input.idempotencyKey ?? null,
      input.sourceIdentity ?? null,
      input.causationId ?? null,
      input.occurredAt ?? null,
    ],
  );
  if (!row?.append_event_attributed) {
    throw new Error('append_event_attributed returned no row');
  }
  return row.append_event_attributed;
}
