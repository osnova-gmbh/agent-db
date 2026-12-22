import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

export interface CommandIdentity {
  idempotencyKey: string;
  requestHash: Buffer;
}

export async function acceptCaseIntake(
  client: SqlClient,
  input: CommandIdentity & {
    inboxId?: string;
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
       $1::uuid, $2::uuid, $3, $4, $5::uuid, $6, $7, $8, $9, $10, $11::jsonb,
       $12, $13, $14
     )`,
    [
      randomUUID(),
      input.inboxId ?? null,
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

async function transitionIntake(
  client: SqlClient,
  command: 'cmd_reject_case_intake' | 'cmd_quarantine_case_intake',
  input: CommandIdentity & {
    intakeId: string;
    expectedVersion: number;
    reasonCode?: string;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<Record<string, Record<string, unknown>>>(
    client,
    `SELECT core.${command}($1::uuid, $2, $3, $4, $5)`,
    [
      input.intakeId,
      input.expectedVersion,
      input.reasonCode ?? null,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.[command] ?? {};
}

export async function rejectCaseIntake(
  client: SqlClient,
  input: CommandIdentity & {
    intakeId: string;
    expectedVersion: number;
    reasonCode?: string;
  },
): Promise<Record<string, unknown>> {
  return transitionIntake(client, 'cmd_reject_case_intake', input);
}

export async function quarantineCaseIntake(
  client: SqlClient,
  input: CommandIdentity & {
    intakeId: string;
    expectedVersion: number;
    reasonCode: string;
  },
): Promise<Record<string, unknown>> {
  return transitionIntake(client, 'cmd_quarantine_case_intake', input);
}
