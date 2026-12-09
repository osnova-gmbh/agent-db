import { queryOne, type SqlClient } from '../sql.js';

/** Counts of the calling delivery principal's obligations, for the host metrics endpoint. */
export interface MessageObligationSnapshot {
  outcomes: Record<string, number>;
  oldestPendingAgeSeconds: number;
}

/**
 * One bounded, read-only query pair. Row-level security limits both to the calling
 * delivery principal's own obligations; the pending age uses the partial index on
 * pending obligations from migration 229.
 */
export async function readMessageObligations(db: SqlClient): Promise<MessageObligationSnapshot> {
  const rows = await db.query<{ outcome: string; count: string }>(
    'SELECT outcome, count(*)::text AS count FROM core.message_outbound GROUP BY outcome',
  );
  const oldest = await queryOne<{ age: string | null }>(
    db,
    "SELECT extract(epoch FROM clock_timestamp()-min(created_at))::text AS age FROM core.message_outbound WHERE outcome='pending'",
  );
  return {
    outcomes: Object.fromEntries(rows.rows.map((row) => [row.outcome, Number(row.count)])),
    oldestPendingAgeSeconds: oldest?.age ? Math.max(0, Number(oldest.age)) : 0,
  };
}

/** Budget use and spend totals of one tenant, for the cost-control series (P11). */
export interface MessageSpendSnapshot {
  budgets: { tenantId: string; principalId: string; period: string; usedRatio: number }[];
  totals: { currency: string; reserved: number; settled: number }[];
  suspendedCallers: number;
  suspensions: number;
}

/** Read-only, bounded to 1,000 budgets; row-level security limits it to the delivery principal's tenant. */
export async function readMessageSpend(db: SqlClient): Promise<MessageSpendSnapshot> {
  const budgets = await db.query<{
    tenant_id: string;
    principal_id: string;
    period: string;
    amount: string;
    used: string;
  }>(
    `SELECT b.tenant_id::text, COALESCE(b.principal_id::text,'tenant') AS principal_id, b.period,
            b.amount::text AS amount,
            (SELECT COALESCE(sum(COALESCE(r.settled, r.reserved)), 0)::text
               FROM core.message_spend_reservations r
              WHERE r.tenant_id = b.tenant_id
                AND (b.principal_id IS NULL OR r.principal_id = b.principal_id)
                AND r.created_at >= date_trunc(b.period, clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS used
       FROM core.message_spend_budgets b
      ORDER BY b.budget_id LIMIT 1000`,
  );
  const totals = await db.query<{ currency: string | null; reserved: string; settled: string }>(
    'SELECT currency, sum(reserved)::text AS reserved, COALESCE(sum(settled), 0)::text AS settled FROM core.message_spend_reservations GROUP BY currency',
  );
  const suspensions = await queryOne<{ total: string; active: string }>(
    db,
    'SELECT count(*)::text AS total, count(*) FILTER (WHERE lifted_at IS NULL)::text AS active FROM core.message_spend_suspensions',
  );
  return {
    budgets: budgets.rows.map((row) => ({
      tenantId: row.tenant_id,
      principalId: row.principal_id,
      period: row.period,
      usedRatio:
        Number(row.amount) > 0
          ? Number(row.used) / Number(row.amount)
          : Number(row.used) > 0
            ? 1
            : 0,
    })),
    totals: totals.rows.map((row) => ({
      currency: row.currency ?? 'none',
      reserved: Number(row.reserved),
      settled: Number(row.settled),
    })),
    suspendedCallers: Number(suspensions?.active ?? 0),
    suspensions: Number(suspensions?.total ?? 0),
  };
}
