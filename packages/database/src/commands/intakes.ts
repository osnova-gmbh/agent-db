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

export async function admitCaseIntakeTriage(
  client: SqlClient,
  input: CommandIdentity & {
    intakeId: string;
    installationId?: string;
    inputAttachments?: unknown[];
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_admit_case_intake_triage: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_admit_case_intake_triage(
       $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, $7, $8, $9::jsonb
     )`,
    [
      input.intakeId,
      randomUUID(),
      randomUUID(),
      randomUUID(),
      randomUUID(),
      input.installationId ?? null,
      input.idempotencyKey,
      input.requestHash,
      JSON.stringify(input.inputAttachments ?? []),
    ],
  );
  return row?.cmd_admit_case_intake_triage ?? {};
}

export async function recordResolutionCandidate(
  client: SqlClient,
  input: CommandIdentity & {
    intakeId: string;
    expectedVersion: number;
    candidateCaseId?: string;
    disposition: string;
    resolverVersion: string;
    confidence?: number;
    evidenceRefs: string[];
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{
    cmd_record_case_resolution_candidate: Record<string, unknown>;
  }>(
    client,
    `SELECT core.cmd_record_case_resolution_candidate(
       $1::uuid, $2::uuid, $3, $4::uuid, $5, $6, $7, $8::jsonb, $9, $10
     )`,
    [
      randomUUID(),
      input.intakeId,
      input.expectedVersion,
      input.candidateCaseId ?? null,
      input.disposition,
      input.resolverVersion,
      input.confidence ?? null,
      JSON.stringify(input.evidenceRefs),
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_record_case_resolution_candidate ?? {};
}

export async function createCaseStartTemplate(
  client: SqlClient,
  input: CommandIdentity & {
    templateKey: string;
    templateVersion: number;
    installationId?: string;
    tasks: Array<{ title: string; required?: boolean }>;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_case_start_template: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_case_start_template($1, $2, $3::uuid, $4::jsonb, $5, $6)`,
    [
      input.templateKey,
      input.templateVersion,
      input.installationId ?? null,
      JSON.stringify(input.tasks),
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_create_case_start_template ?? {};
}

export async function resolveCaseIntake(
  client: SqlClient,
  input: CommandIdentity & {
    intakeId: string;
    expectedVersion: number;
    candidateId: string;
    disposition: 'attach' | 'create' | 'reject' | 'unresolved';
    caseId?: string;
    caseTitle?: string;
    startTemplateKey?: string;
    startTemplateVersion?: number;
  },
): Promise<Record<string, unknown>> {
  const caseId = input.disposition === 'create' ? randomUUID() : input.caseId;
  const row = await queryOne<{ cmd_resolve_case_intake: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_resolve_case_intake(
       $1::uuid, $2::uuid, $3, $4::uuid, $5, $6::uuid, $7, $8, $9, $10, $11
     )`,
    [
      randomUUID(),
      input.intakeId,
      input.expectedVersion,
      input.candidateId,
      input.disposition,
      caseId ?? null,
      input.caseTitle ?? null,
      input.startTemplateKey ?? null,
      input.startTemplateVersion ?? null,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_resolve_case_intake ?? {};
}
