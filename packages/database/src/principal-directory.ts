import type { Pool } from 'pg';
import type { TelemetryPort } from '@agentdb/application';
import { checkoutTimed } from './request-timing.js';
import { queryRows, throwIfPostgres, type SqlClient } from './sql.js';
import { hasUnknownQueryOutcome } from './connection-recovery.js';

export interface DirectoryPrincipal extends Record<string, unknown> {
  readonly principalId: string;
  readonly kind: string;
  readonly status: string;
}

export interface DirectoryMembership extends Record<string, unknown> {
  readonly tenantId: string;
}

export interface PrincipalMembershipDirectoryAdapter {
  lookupIdentity(issuer: string, subject: string): Promise<DirectoryPrincipal | undefined>;
  listActiveMemberships(principalId: string): Promise<readonly DirectoryMembership[]>;
  /** The identity's principal and active memberships: one checkout, one statement, uncached. */
  resolvePrincipal(
    issuer: string,
    subject: string,
  ): Promise<{ identity?: DirectoryPrincipal; memberships: readonly DirectoryMembership[] }>;
}

async function lookupIdentity(
  client: SqlClient,
  issuer: string,
  subject: string,
): Promise<DirectoryPrincipal | undefined> {
  return (
    await queryRows<DirectoryPrincipal>(
      client,
      `SELECT principal_id AS "principalId", kind, status
         FROM core.lookup_identity($1, $2)`,
      [issuer, subject],
    )
  )[0];
}

async function listActiveMemberships(
  client: SqlClient,
  principalId: string,
): Promise<readonly DirectoryMembership[]> {
  return queryRows<DirectoryMembership>(
    client,
    `SELECT tenant_id AS "tenantId"
       FROM core.list_active_memberships($1::uuid)`,
    [principalId],
  );
}

/**
 * core.resolve_request_principal (migration 292): one row per active membership, one row
 * with a NULL tenant for a principal without any, none for an unknown or revoked identity.
 * Against a schema from before migration 292, which an API of this release meets while its
 * migrations have not run yet, the same answer comes from the two older functions on the
 * same connection.
 */
async function resolvePrincipal(
  client: SqlClient,
  issuer: string,
  subject: string,
): Promise<{ identity?: DirectoryPrincipal; memberships: readonly DirectoryMembership[] }> {
  let rows: (DirectoryPrincipal & { tenantId: string | null })[];
  try {
    rows = (
      await client.query<DirectoryPrincipal & { tenantId: string | null }>(
        `SELECT principal_id AS "principalId", kind, status, tenant_id AS "tenantId"
           FROM core.resolve_request_principal($1, $2)`,
        [issuer, subject],
      )
    ).rows;
  } catch (error) {
    if ((error as { code?: unknown }).code !== UNDEFINED_FUNCTION) throwIfPostgres(error);
    const identity = await lookupIdentity(client, issuer, subject);
    if (!identity) return { memberships: [] };
    return { identity, memberships: await listActiveMemberships(client, identity.principalId) };
  }
  const first = rows[0];
  if (!first) return { memberships: [] };
  return {
    identity: { principalId: first.principalId, kind: first.kind, status: first.status },
    memberships: rows.flatMap((row) => (row.tenantId ? [{ tenantId: row.tenantId }] : [])),
  };
}

const UNDEFINED_FUNCTION = '42883';

/** Database-backed principal and membership directory for authentication adapters. */
export function createPrincipalMembershipDirectory(
  pool: Pool,
  telemetry?: TelemetryPort,
): PrincipalMembershipDirectoryAdapter {
  return {
    lookupIdentity(issuer, subject) {
      return checkoutTimed(pool, telemetry, 'identity').then(async (client) => {
        let discard = false;
        try {
          return await lookupIdentity(client, issuer, subject);
        } catch (error) {
          discard = hasUnknownQueryOutcome(error);
          throw error;
        } finally {
          client.release(discard);
        }
      });
    },
    resolvePrincipal(issuer, subject) {
      return checkoutTimed(pool, telemetry, 'identity').then(async (client) => {
        let discard = false;
        try {
          return await resolvePrincipal(client, issuer, subject);
        } catch (error) {
          discard = hasUnknownQueryOutcome(error);
          throw error;
        } finally {
          client.release(discard);
        }
      });
    },
    listActiveMemberships(principalId) {
      return checkoutTimed(pool, telemetry, 'memberships').then(async (client) => {
        let discard = false;
        try {
          return await listActiveMemberships(client, principalId);
        } catch (error) {
          discard = hasUnknownQueryOutcome(error);
          throw error;
        } finally {
          client.release(discard);
        }
      });
    },
  };
}

export async function lookupPrincipalMemberships(
  pool: Pool,
  issuer: string,
  subject: string,
): Promise<{ identity?: DirectoryPrincipal; memberships: readonly DirectoryMembership[] }> {
  const client = await pool.connect();
  let discard = false;
  try {
    const identity = await lookupIdentity(client, issuer, subject);
    if (!identity) {
      return { memberships: [] };
    }
    const memberships = await listActiveMemberships(client, identity.principalId);
    return { identity, memberships };
  } catch (error) {
    discard = hasUnknownQueryOutcome(error);
    throw error;
  } finally {
    client.release(discard);
  }
}
