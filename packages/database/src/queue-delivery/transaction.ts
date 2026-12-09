import type { Pool, PoolClient } from 'pg';
import type { QueueSqlExecutor } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/application';
import { beginRequest } from '../commands/begin-request.js';
import { CommandError, postgresRequestFailure, queryOne, throwIfPostgres } from '../sql.js';
import { rollbackForReuse } from '../connection-recovery.js';

export interface QueueTransaction {
  readonly client: PoolClient;
  readonly db: QueueSqlExecutor;
}

export async function withQueueTransaction<T>(
  pool: Pool,
  identity: RequestIdentity,
  work: (tx: QueueTransaction) => Promise<T>,
  options?: { timeoutMs: number },
): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    if (options) {
      if (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1)
        throw new CommandError('validation_failed', 'transaction deadline');
      await client.query("SELECT set_config('statement_timeout',$1,true)", [
        String(options.timeoutMs),
      ]);
    }
    await beginRequest(client, identity);
    // Hold a shared lock on recovery_state until commit. Freeze takes the
    // conflicting update lock, so no queue mutation can straddle the switch.
    await client.query('SELECT core.queue_require_recovery_active()');
    const db: QueueSqlExecutor = {
      executeSql: async (sql, values) => ({ rows: (await client.query(sql, values)).rows }),
    };
    const result = await work({ client, db });
    await client.query('COMMIT');
    return result;
  } catch (error) {
    discard = !(await rollbackForReuse(client, error));
    // pg-boss uses the raw executor, bypassing queryOne's error translation.
    // Client deadlines remain nonretryable; their connection cannot be reused.
    throw postgresRequestFailure(error) ?? error;
  } finally {
    client.release(discard);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuidLiteral(value: string | undefined | null): string {
  if (value === undefined || value === null) return 'NULL';
  if (!UUID.test(value)) throw new CommandError('validation_failed', 'request identity');
  return `'${value.toLowerCase()}'::uuid`;
}

/**
 * withQueueTransaction with its frame in one round trip: BEGIN, the statement deadline,
 * the request context and the shared recovery lock go to PostgreSQL as one simple-query
 * message. Every interpolated value is validated first (scope from a closed set, UUIDs by
 * pattern, the deadline as a bounded integer); nothing else is interpolated.
 */
export async function withBatchTransaction<T>(
  pool: Pool,
  identity: RequestIdentity,
  work: (tx: QueueTransaction) => Promise<T>,
  options: { timeoutMs: number },
): Promise<T> {
  if (
    !Number.isSafeInteger(options.timeoutMs) ||
    options.timeoutMs < 1 ||
    options.timeoutMs > 600_000
  )
    throw new CommandError('validation_failed', 'transaction deadline');
  if (identity.scope !== 'tenant' && identity.scope !== 'platform')
    throw new CommandError('validation_failed', 'request identity');
  const frame =
    `BEGIN; SET LOCAL statement_timeout = ${options.timeoutMs}; ` +
    `SELECT core.begin_request('${identity.scope}', ${uuidLiteral(identity.tenantId)}, ` +
    `${uuidLiteral(identity.principalId)}, ${uuidLiteral(identity.requestId)}, ` +
    `${uuidLiteral(identity.correlationId)}, ${uuidLiteral(identity.attemptId)}); ` +
    'SELECT core.queue_require_recovery_active()';
  const client = await pool.connect();
  let discard = false;
  try {
    try {
      await client.query(frame);
    } catch (error) {
      throwIfPostgres(error);
    }
    const db: QueueSqlExecutor = {
      executeSql: async (sql, values) => ({ rows: (await client.query(sql, values)).rows }),
    };
    const result = await work({ client, db });
    await client.query('COMMIT');
    return result;
  } catch (error) {
    discard = !(await rollbackForReuse(client, error));
    throw postgresRequestFailure(error) ?? error;
  } finally {
    client.release(discard);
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
