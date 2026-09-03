import { createHash, randomBytes } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

export interface MaintenanceClaimHandle {
  readonly claimId: string;
  readonly generation: number;
  readonly token: Buffer;
  readonly renewed: boolean;
}

function hashClaimToken(token: Buffer): Buffer {
  return createHash('sha256').update(token).digest();
}

export async function claimMaintenance(
  client: SqlClient,
  input: {
    jobKind: string;
    resourceType: string;
    resourceId: string;
    claimedBy: string;
    leaseSeconds?: number;
  },
): Promise<MaintenanceClaimHandle> {
  const token = randomBytes(32);
  const row = await queryOne<{ cmd_claim_maintenance: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_claim_maintenance($1, $2, $3::uuid, $4, $5, $6)`,
    [
      input.jobKind,
      input.resourceType,
      input.resourceId,
      input.claimedBy,
      hashClaimToken(token),
      input.leaseSeconds ?? 30,
    ],
  );
  const body = row?.cmd_claim_maintenance ?? {};
  return {
    claimId: String(body['claimId']),
    generation: Number(body['generation']),
    token,
    renewed: body['renewed'] === true,
  };
}

export async function finishMaintenance(
  client: SqlClient,
  claim: Pick<MaintenanceClaimHandle, 'claimId' | 'generation' | 'token'>,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_finish_maintenance: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_finish_maintenance($1::uuid, $2, $3)`,
    [claim.claimId, hashClaimToken(claim.token), claim.generation],
  );
  return row?.cmd_finish_maintenance ?? {};
}

export async function failMaintenance(
  client: SqlClient,
  claim: Pick<MaintenanceClaimHandle, 'claimId' | 'generation' | 'token'>,
  error: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_fail_maintenance: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_fail_maintenance($1::uuid, $2, $3, $4::jsonb)`,
    [claim.claimId, hashClaimToken(claim.token), claim.generation, JSON.stringify(error)],
  );
  return row?.cmd_fail_maintenance ?? {};
}

export async function claimQueueOutbox(
  client: SqlClient,
  input: { limit?: number; claimedBy: string; leaseSeconds?: number },
): Promise<Array<Record<string, unknown>>> {
  const token = randomBytes(32);
  const row = await queryOne<{ cmd_claim_queue_outbox: unknown }>(
    client,
    `SELECT core.cmd_claim_queue_outbox($1, $2, $3, $4)`,
    [
      input.limit ?? 20,
      input.claimedBy,
      hashClaimToken(token),
      input.leaseSeconds ?? 30,
    ],
  );
  const value = row?.cmd_claim_queue_outbox;
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}
