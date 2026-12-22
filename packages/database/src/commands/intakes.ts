import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

export interface CommandIdentity {
  idempotencyKey: string;
  requestHash: Buffer;
}

export async function acceptCaseIntake(
  client: SqlClient,
  input: CommandIdentity & {
    source: string;
    externalEventId: string;
    artifactId: string;
    artifactSha256: string;
    artifactByteLength: number;
    artifactMediaType: string;
    artifactClassification: string;
    sourceType: string;
    sourceMetadata: Record<string, unknown>;
    fingerprint?: string;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_accept_case_intake: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_accept_case_intake(
       $1::uuid, $2, $3, $4::uuid, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13
     )`,
    [
      randomUUID(),
      input.source,
      input.externalEventId,
      input.artifactId,
      input.artifactSha256,
      input.artifactByteLength,
      input.artifactMediaType,
      input.artifactClassification,
      input.sourceType,
      input.sourceMetadata,
      input.fingerprint ?? null,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_accept_case_intake ?? {};
}
