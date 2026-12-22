import { queryOne, type SqlClient } from '../sql.js';

/** Counts of the calling delivery principal's obligations, for the host metrics endpoint. */
export interface MessageObligationSnapshot {
  outcomes: Record<string, number>;
  oldestPendingAgeSeconds: number;
}

/**
 * One bounded, read-only query over pending obligations only, through the partial index
 * on pending obligations from migration 229 (the explicit owner predicate lets Postgres
 * use it; row-level security still applies). Settled outcomes are not counted here:
 * they accumulate for the whole retention window, so counting them scanned every
 * retained row on each poll. Settled totals come from the delivery attempt counters.
 */
export async function readMessageObligations(
  db: SqlClient,
  owner: { tenantId?: string | undefined; principalId: string },
): Promise<MessageObligationSnapshot> {
  const pending = await queryOne<{ count: string; age: string | null }>(
    db,
    "SELECT count(*)::text AS count, extract(epoch FROM clock_timestamp()-min(created_at))::text AS age FROM core.message_outbound WHERE tenant_id=$1::uuid AND principal_id=$2::uuid AND outcome='pending'",
    [owner.tenantId ?? null, owner.principalId],
  );
  return {
    outcomes: { pending: Number(pending?.count ?? 0) },
    oldestPendingAgeSeconds: pending?.age ? Math.max(0, Number(pending.age)) : 0,
  };
}
