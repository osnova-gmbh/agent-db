import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { ApiTransactionalQueuePort, QueueSqlExecutor } from '@agentdb/application';
import { CommandError, queryOne } from '../../sql.js';
import { rollbackForReuse } from '../../connection-recovery.js';

export interface CutoverContext {
  readonly client: PoolClient;
  readonly queue: ApiTransactionalQueuePort;
  readonly db: QueueSqlExecutor;
  readonly nonce: string;
}

export async function cutoverTransaction<T>(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
  work: (context: CutoverContext) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    await requireCutoverOperator(client);
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('agentdb.queue.cutover',0))");
    const enabled = await queryOne<{ enabled: boolean }>(
      client,
      'SELECT enabled FROM core.queue_cutover_state WHERE singleton FOR UPDATE',
    );
    if (enabled?.enabled) throw new CommandError('invalid_transition', 'cutover already enabled');
    const nonce = randomUUID();
    await client.query('SELECT set_config($1,$2,true)', ['agentdb.queue_transaction_nonce', nonce]);
    const db: QueueSqlExecutor = {
      executeSql: async (sql, values) => ({ rows: (await client.query(sql, values)).rows }),
    };
    const result = await work({ client, queue, db, nonce });
    await client.query('COMMIT');
    return result;
  } catch (error) {
    discard = !(await rollbackForReuse(client, error));
    throw error;
  } finally {
    client.release(discard);
  }
}

export async function requireCutoverOperator(client: PoolClient): Promise<void> {
  const role = await queryOne<{ allowed: boolean }>(
    client,
    'SELECT rolsuper AS allowed FROM pg_roles WHERE rolname=current_user',
  );
  if (!role?.allowed) throw new CommandError('permission_denied', 'cutover operator');
}

export async function requireNoActiveLegacyAttempts(client: PoolClient): Promise<void> {
  const row = await queryOne<{ worker: number; action: number }>(
    client,
    `SELECT
      (SELECT count(*)::integer FROM core.work_attempts
        WHERE lifecycle='active' AND pgboss_job_id IS NULL) AS worker,
      (SELECT count(*)::integer FROM core.action_attempts
        WHERE lifecycle='active' AND pgboss_job_id IS NULL) AS action`,
  );
  if (!row || row.worker !== 0 || row.action !== 0) {
    throw new CommandError('invalid_transition', 'active legacy deliveries must drain');
  }
}

export async function retireOutbox(
  client: PoolClient,
  tenantId: string,
  destination: string,
  key: string,
  value: string,
): Promise<void> {
  await client.query(
    `UPDATE core.outbox_messages SET lifecycle='dead',updated_at=clock_timestamp(),
       lease_expires_at=NULL,claimed_by=NULL,claim_token_hash=NULL
       WHERE tenant_id=$1::uuid AND destination=$2 AND payload->>$3=$4
         AND lifecycle IN ('pending','publishing')`,
    [tenantId, destination, key, value],
  );
}
