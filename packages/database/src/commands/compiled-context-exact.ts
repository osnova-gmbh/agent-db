import { randomUUID } from 'node:crypto';
import { CommandError, queryOne, type SqlClient } from '../sql.js';

export async function recordCompiledContext(
  client: SqlClient,
  input: {
    manifestId: string;
    snapshotId?: string;
    executionId?: string;
    renderedArtifactId: string;
    renderedSha256: string;
    templateVersion: number;
    compilerVersion: number;
    configurationDigest: string;
    redactionPolicyVersion: number;
    redactionResult: Record<string, unknown>;
    policyBindingVersions: ReadonlyArray<Record<string, unknown>>;
    modelId?: string;
    tokenizerId?: string;
    tokenCount: number;
    itemVersions: ReadonlyArray<Record<string, unknown>>;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_record_compiled_context: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_record_compiled_context(
       $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb,
       $12, $13, $14, $15::jsonb, $16, $17
     )`,
    [
      input.manifestId,
      input.snapshotId ?? randomUUID(),
      input.executionId ?? null,
      input.renderedArtifactId,
      input.renderedSha256,
      input.templateVersion,
      input.compilerVersion,
      input.configurationDigest,
      input.redactionPolicyVersion,
      JSON.stringify(input.redactionResult),
      JSON.stringify(input.policyBindingVersions),
      input.modelId ?? null,
      input.tokenizerId ?? null,
      input.tokenCount,
      JSON.stringify(input.itemVersions),
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  if (!row?.cmd_record_compiled_context) {
    throw new CommandError('not_found', 'cmd_record_compiled_context');
  }
  return row.cmd_record_compiled_context;
}
