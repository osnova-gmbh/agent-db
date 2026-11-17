import type { Pool, PoolClient } from 'pg';
import type { QueueSqlExecutor } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/application';
import { beginRequest } from '../commands/begin-request.js';
import { CommandError, postgresRequestFailure, queryOne } from '../sql.js';

export interface QueueTransaction {
  readonly client: PoolClient;
  readonly db: QueueSqlExecutor;
}

export async function withQueueTransaction<T>(
  pool: Pool,
  identity: RequestIdentity,
  work: (tx: QueueTransaction) => Promise<T>,
  options: { rollbackWhenEmpty?: boolean } = {},
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await beginRequest(client, identity);
    // Hold a shared lock on recovery_state until commit. Freeze takes the
    // conflicting update lock, so no queue mutation can straddle the switch.
    await queryOne(client, 'SELECT core.queue_require_recovery_active()');
    const db: QueueSqlExecutor = {
      executeSql: async (sql, values) => ({ rows: (await client.query(sql, values)).rows }),
    };
    const result = await work({ client, db });
    // Opt in only when an undefined result has no durable business mutations.
    await client.query(options.rollbackWhenEmpty && result === undefined ? 'ROLLBACK' : 'COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* retain the original error */
    }
    // pg-boss uses the raw executor, bypassing queryOne's error translation.
    // Client deadlines remain nonretryable even after a best-effort rollback.
    throw postgresRequestFailure(error) ?? error;
  } finally {
    client.release();
  }
}

export function field(record: Record<string, unknown>, name: string): string {
  const value = record[name];
  if (typeof value !== 'string' || !value) throw new CommandError('validation_failed', name);
  return value;
}

export function integer(record: Record<string, unknown>, name: string): number {
  const value = record[name];
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new CommandError('validation_failed', name);
  }
  return value;
}

export interface QueueDeadline extends Record<string, unknown> {
  readonly expirationDeadline: string | Date;
  readonly heartbeatDeadline: string | Date | null;
}

export async function assertOriginalDeadline(
  client: PoolClient,
  deadline: QueueDeadline,
): Promise<void> {
  const row = await queryOne<{ live: boolean }>(
    client,
    `SELECT clock_timestamp() < $1::timestamptz
      AND ($2::timestamptz IS NULL OR clock_timestamp() < $2::timestamptz) AS live`,
    [deadline.expirationDeadline, deadline.heartbeatDeadline],
  );
  if (!row?.live) throw new CommandError('stale_attempt', 'queue deadline crossed');
}

export async function lockedQueueDeadline(
  client: PoolClient,
  queue: string,
  jobId: string,
  retryCount: number,
): Promise<QueueDeadline> {
  const row = await queryOne<QueueDeadline & { live: boolean }>(
    client,
    `SELECT started_on+expire_seconds*interval '1 second' AS "expirationDeadline",
       CASE WHEN heartbeat_seconds IS NULL THEN NULL ELSE
         heartbeat_on+heartbeat_seconds*interval '1 second' END AS "heartbeatDeadline",
       clock_timestamp()<started_on+expire_seconds*interval '1 second'
         AND (heartbeat_seconds IS NULL OR
           clock_timestamp()<heartbeat_on+heartbeat_seconds*interval '1 second') AS live
       FROM pgboss.job WHERE name=$1 AND id=$2::uuid AND state='active'
         AND retry_count=$3 FOR UPDATE`,
    [queue, jobId, retryCount],
  );
  if (!row?.live) throw new CommandError('stale_attempt', 'queue delivery');
  return row;
}
