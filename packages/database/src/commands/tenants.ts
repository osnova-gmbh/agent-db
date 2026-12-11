import { randomUUID } from 'node:crypto';
import { CommandError, queryOne, type SqlClient } from '../sql.js';

export async function createTenant(
  client: SqlClient,
  input: {
    slug: string;
    displayName: string;
    idempotencyKey: string;
    requestHash: Buffer;
    tenantId?: string;
    workspaceId?: string;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_tenant: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_tenant($1::uuid, $2::uuid, $3, $4, $5, $6)`,
    [
      input.tenantId ?? randomUUID(),
      input.workspaceId ?? randomUUID(),
      input.slug,
      input.displayName,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_create_tenant ?? {};
}

export async function transitionTenant(
  client: SqlClient,
  input: {
    tenantId: string;
    expectedVersion: number;
    lifecycle: 'active' | 'suspended';
    eventType: 'tenant.activated' | 'tenant.suspended';
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_transition_tenant: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_transition_tenant($1::uuid, $2, $3, $4, $5, $6)`,
    [
      input.tenantId,
      input.expectedVersion,
      input.lifecycle,
      input.eventType,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_transition_tenant ?? {};
}

/** Platform-scope purge request: suspended → deleting; replays like a tenant transition. */
export async function purgeTenant(
  client: SqlClient,
  input: {
    tenantId: string;
    expectedVersion: number;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_purge_tenant: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_purge_tenant($1::uuid, $2, $3, $4)`,
    [input.tenantId, input.expectedVersion, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_purge_tenant ?? {};
}

/** Platform-scope purge status (phase, counts, receipt once done); not_found when none. */
export async function getTenantPurgeStatus(
  client: SqlClient,
  tenantId: string,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ status: Record<string, unknown> | null }>(
    client,
    `SELECT core.tenant_purge_status($1::uuid) AS status`,
    [tenantId],
  );
  if (!row?.status) throw new CommandError('not_found');
  return row.status;
}
