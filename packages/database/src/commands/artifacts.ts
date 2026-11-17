import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

export async function allocateArtifactUpload(
  client: SqlClient,
  input: {
    mediaType: string;
    classification: string;
    sha256?: string;
    byteLength?: number;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_allocate_artifact_upload: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_allocate_artifact_upload($1::uuid, $2, $3, $4, $5, $6, $7)`,
    [
      randomUUID(),
      input.mediaType,
      input.classification,
      input.sha256 ?? null,
      input.byteLength ?? null,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_allocate_artifact_upload ?? {};
}

export async function finalizeArtifactUpload(
  client: SqlClient,
  input: {
    uploadId: string;
    sha256: string;
    byteLength: number;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_finalize_artifact_upload: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_finalize_artifact_upload($1::uuid, $2::uuid, $3, $4, $5, $6)`,
    [
      input.uploadId,
      randomUUID(),
      input.sha256,
      input.byteLength,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_finalize_artifact_upload ?? {};
}

export async function getArtifact(
  client: SqlClient,
  artifactId: string,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_get_artifact: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_get_artifact($1::uuid)`,
    [artifactId],
  );
  return row?.cmd_get_artifact ?? {};
}

export async function getArtifactUpload(
  client: SqlClient,
  uploadId: string,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{
    handle: string;
    sha256: string | null;
    byteLength: string | number | null;
    lifecycle: string;
    expiresAt: Date | string;
    expired: boolean;
  }>(
    client,
    `SELECT handle,
            encode(sha256, 'hex') AS sha256,
            byte_length AS "byteLength",
            lifecycle,
            expires_at AS "expiresAt",
            expires_at <= core.now() AS expired
       FROM core.artifact_uploads
      WHERE upload_id = $1::uuid AND core.notification_upload_allowed(upload_id)`,
    [uploadId],
  );
  if (!row) return {};
  return {
    ...row,
    byteLength: row.byteLength === null ? null : Number(row.byteLength),
    expiresAt: row.expiresAt instanceof Date ? row.expiresAt.toISOString() : row.expiresAt,
  };
}

export async function claimOrphanArtifacts(
  client: SqlClient,
  limit = 20,
): Promise<Record<string, unknown>[]> {
  const row = await queryOne<{ cmd_claim_orphan_artifacts: unknown }>(
    client,
    `SELECT core.cmd_claim_orphan_artifacts($1)`,
    [limit],
  );
  const value = row?.cmd_claim_orphan_artifacts;
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}
