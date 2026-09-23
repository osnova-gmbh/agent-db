import { createHash } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

export async function executionArtifactCommand(
  client: SqlClient,
  phase: 'allocate' | 'finalize',
  input: Record<string, unknown>,
): Promise<unknown> {
  const { attemptToken, ...semanticInput } = input;
  const hash = createHash('sha256')
    .update(JSON.stringify({ phase, input: semanticInput }))
    .digest();
  const values = [
    input['executionId'],
    input['generation'],
    phase === 'allocate' ? input['mediaType'] : input['uploadId'],
    input['sha256'],
    input['byteLength'],
    input['idempotencyKey'],
    hash,
    attemptToken,
  ];
  const sql =
    phase === 'allocate'
      ? 'SELECT core.cmd_allocate_execution_artifact($1::uuid, $2, $3, $4, $5, $6, $7, $8) AS result'
      : 'SELECT core.cmd_finalize_execution_artifact($1::uuid, $2, $3::uuid, $4, $5, $6, $7, $8) AS result';
  return (await queryOne<{ result: unknown }>(client, sql, values))?.result;
}

export async function getExecutionArtifactUpload(
  client: SqlClient,
  input: Record<string, unknown>,
): Promise<unknown> {
  return (
    await queryOne<{ result: unknown }>(
      client,
      'SELECT core.cmd_get_execution_artifact_upload($1::uuid, $2::uuid, $3) AS result',
      [input['executionId'], input['uploadId'], input['attemptToken']],
    )
  )?.result;
}

export async function getClaimArtifact(
  client: SqlClient,
  input: Record<string, unknown>,
): Promise<unknown> {
  return (
    await queryOne<{ result: unknown }>(
      client,
      'SELECT core.cmd_get_claim_artifact($1::uuid, $2::uuid, $3) AS result',
      [input['attemptId'], input['artifactId'], input['attemptToken']],
    )
  )?.result;
}
