import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

export async function resolvePrincipal(
  client: SqlClient,
  input: {
    issuer: string;
    subject: string;
    kind: 'user' | 'agent' | 'service';
    displayName: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_resolve_principal: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_resolve_principal($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8)`,
    [
      randomUUID(),
      randomUUID(),
      input.issuer,
      input.subject,
      input.kind,
      input.displayName,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_resolve_principal ?? {};
}

export async function createMembership(
  client: SqlClient,
  input: {
    tenantId?: string;
    principalId: string;
    role: string;
    workspaceId?: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_membership: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_membership($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7)`,
    [
      input.tenantId ?? null,
      randomUUID(),
      input.principalId,
      input.workspaceId ?? null,
      input.role,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_create_membership ?? {};
}
