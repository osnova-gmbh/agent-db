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
