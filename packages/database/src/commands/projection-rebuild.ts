import { createHash } from 'node:crypto';
import type { MaintenanceClaimHandle } from './maintenance-claim.js';
import { queryOne, type SqlClient } from '../sql.js';

export interface ProjectionRebuildInput {
  readonly projectionKey: string;
  readonly tenantId: string;
  readonly scopeId: string;
  readonly claim: Pick<MaintenanceClaimHandle, 'claimId' | 'generation' | 'token'>;
}

function hashClaimToken(token: Buffer): Buffer {
  return createHash('sha256').update(token).digest();
}

export async function rebuildProjection(
  client: SqlClient,
  input: ProjectionRebuildInput,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_rebuild_projection: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_rebuild_projection(
       $1, $2::uuid, $3::uuid, $4::uuid, $5, $6
     )`,
    [
      input.projectionKey,
      input.tenantId,
      input.scopeId,
      input.claim.claimId,
      hashClaimToken(input.claim.token),
      input.claim.generation,
    ],
  );
  return row?.cmd_rebuild_projection ?? {};
}

export async function recordProjectionRebuildFailure(
  client: SqlClient,
  input: ProjectionRebuildInput & { readonly errorCode: string },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{
    cmd_record_projection_rebuild_failure: Record<string, unknown>;
  }>(
    client,
    `SELECT core.cmd_record_projection_rebuild_failure(
       $1, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7
     )`,
    [
      input.projectionKey,
      input.tenantId,
      input.scopeId,
      input.claim.claimId,
      hashClaimToken(input.claim.token),
      input.claim.generation,
      input.errorCode,
    ],
  );
  return row?.cmd_record_projection_rebuild_failure ?? {};
}
