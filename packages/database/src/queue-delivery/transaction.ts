import type { Pool, PoolClient } from 'pg';
import type { QueueSqlExecutor } from '@agentdb/application';
import {
  buildTransactionContextQuery,
  CommandError,
  pipelineTransactionContext,
  postgresRequestFailure,
  queryOne,
  type TransactionContextIdentity,
} from '../sql.js';
import {
  assertVerifiedAttemptRow,
  buildVerifyAttemptTokenQuery,
  type VerifiedAttemptRow,
} from '../attempt-credential.js';
import { rollbackForReuse } from '../connection-recovery.js';

export interface QueueTransaction {
  readonly client: PoolClient;
  readonly db: QueueSqlExecutor;
  readonly verifiedAttempt?: VerifiedAttemptRow;
}

export interface QueueTransactionOptions {
  readonly timeoutMs?: number;
  readonly extraGucs?: ReadonlyArray<readonly [string, string]>;
  readonly expectedGeneration?: number;
  /** Code for an unknown or expired attempt credential; HTTP mutation routes answer 401. */
  readonly missingAttemptCode?: 'stale_attempt' | 'authentication_required';
}

export async function withQueueTransaction<T>(
  pool: Pool,
  identity: TransactionContextIdentity,
  work: (tx: QueueTransaction) => Promise<T>,
  options?: QueueTransactionOptions,
): Promise<T> {
  if (
    options?.timeoutMs !== undefined &&
    (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1)
  ) {
    throw new CommandError('validation_failed', 'transaction deadline');
  }
  const workerAttemptId = identity.scope === 'worker' ? identity.attemptId : undefined;
  const workerAttemptToken = identity.attemptToken?.trim();
  if (workerAttemptId && !workerAttemptToken) {
    throw new CommandError('authentication_required', 'attempt token');
  }

  const client = await pool.connect();
  let discard = false;
  try {
    let verifiedAttempt: VerifiedAttemptRow | undefined;
    if (workerAttemptId && workerAttemptToken) {
      const bindTenantContext = !identity.tenantId;
      const { beginSql, gucSql, gucValues } = buildTransactionContextQuery(identity, {
        ...(options?.timeoutMs !== undefined ? { statementTimeoutMs: options.timeoutMs } : {}),
        ...(options?.extraGucs ? { extraGucs: options.extraGucs } : {}),
        ...(bindTenantContext ? { scopeOverride: 'platform' } : {}),
      });
      const verifyQuery = buildVerifyAttemptTokenQuery({
        attemptId: workerAttemptId,
        attemptToken: workerAttemptToken,
        workerPrincipalId: identity.principalId,
        ...(options?.expectedGeneration !== undefined
          ? { expectedGeneration: options.expectedGeneration }
          : {}),
        bindTenantContext,
      });
      // Round trip 1: pipeline BEGIN + transaction-local GUC context + single
      // in-transaction SHA-256 attempt-token verification on the same wire flush.
      const results = await Promise.allSettled([
        client.query(beginSql),
        client.query(gucSql, gucValues),
        client.query<VerifiedAttemptRow>(verifyQuery.text, verifyQuery.values),
      ]);
      for (const res of results) {
        if (res.status === 'rejected') {
          throw postgresRequestFailure(res.reason) ?? res.reason;
        }
      }
      const verifyResult = results[2];
      const row =
        verifyResult && verifyResult.status === 'fulfilled'
          ? (verifyResult.value as { rows: VerifiedAttemptRow[] }).rows[0]
          : undefined;
      verifiedAttempt = assertVerifiedAttemptRow(
        row,
        options?.expectedGeneration,
        options?.missingAttemptCode,
      );
    } else {
      await pipelineTransactionContext(client, identity, {
        ...(options?.timeoutMs !== undefined ? { statementTimeoutMs: options.timeoutMs } : {}),
        ...(options?.extraGucs ? { extraGucs: options.extraGucs } : {}),
      });
    }

    const db: QueueSqlExecutor = {
      executeSql: async (sql, values) => ({ rows: (await client.query(sql, values)).rows }),
    };
    const result = await work({
      client,
      db,
      ...(verifiedAttempt ? { verifiedAttempt } : {}),
    });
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

/** Most named statements one connection prepares for the batch path's queue SQL. */
export const PREPARED_QUEUE_STATEMENTS = 64;
const preparedQueueStatements = new WeakMap<PoolClient, Map<string, string>>();
let preparedQueueSequence = 0;

/**
 * The name under which `client` keeps `text` prepared, or undefined once the connection
 * holds PREPARED_QUEUE_STATEMENTS of them. pg-boss sends its SQL with the queue name and
 * batch size written into the text and without a statement name, so PostgreSQL parsed and
 * planned every fetch, insert and completion again; a named statement is parsed once per
 * connection and, after PostgreSQL's first custom plans, reuses a generic plan. The texts
 * vary with caller and batch size, so each connection prepares at most a fixed number and
 * sends the rest unnamed as before; names are never reused for another text.
 */
export function preparedQueueStatement(client: PoolClient, text: string): string | undefined {
  let names = preparedQueueStatements.get(client);
  if (!names) {
    names = new Map();
    preparedQueueStatements.set(client, names);
  }
  const known = names.get(text);
  if (known !== undefined) return known;
  if (names.size >= PREPARED_QUEUE_STATEMENTS) return undefined;
  const name = `agentdb_queue_${(++preparedQueueSequence).toString(36)}`;
  names.set(text, name);
  return name;
}

/**
 * withQueueTransaction with its frame pipelined in one round trip: BEGIN,
 * statement_timeout, and transaction-local GUC context go to PostgreSQL on one
 * wire flush with parameterized bindings.
 */
export async function withBatchTransaction<T>(
  pool: Pool,
  identity: TransactionContextIdentity,
  work: (tx: QueueTransaction) => Promise<T>,
  options: { timeoutMs: number },
): Promise<T> {
  if (
    !Number.isSafeInteger(options.timeoutMs) ||
    options.timeoutMs < 1 ||
    options.timeoutMs > 600_000
  ) {
    throw new CommandError('validation_failed', 'transaction deadline');
  }
  if (identity.scope !== 'tenant' && identity.scope !== 'platform') {
    throw new CommandError('validation_failed', 'request identity');
  }
  const client = await pool.connect();
  let discard = false;
  try {
    await pipelineTransactionContext(client, identity, {
      statementTimeoutMs: options.timeoutMs,
    });
    const db: QueueSqlExecutor = {
      executeSql: async (sql, values) => {
        const name = preparedQueueStatement(client, sql);
        const result = name
          ? await client.query({ name, text: sql, values: values ?? [] })
          : await client.query(sql, values);
        return { rows: result.rows };
      },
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
