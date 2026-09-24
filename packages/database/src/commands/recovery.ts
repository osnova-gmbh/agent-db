import { randomUUID } from 'node:crypto';
import { CommandError, queryOne, type SqlClient } from '../sql.js';

export async function readRecoveryMode(client: SqlClient): Promise<string> {
  const row = await queryOne<{ recovery_mode: string }>(client, `SELECT core.recovery_mode()`);
  return row?.recovery_mode ?? 'active';
}

export async function assertRecoveryActive(client: SqlClient): Promise<void> {
  const mode = await readRecoveryMode(client);
  if (mode === 'freeze') {
    throw new CommandError('permission_denied', 'recovery freeze');
  }
}

export async function enterRecoveryFreeze(client: SqlClient): Promise<Record<string, unknown>> {
  const row = await queryOne<{ enter_recovery_freeze: Record<string, unknown> }>(
    client,
    `SELECT core.enter_recovery_freeze()`,
  );
  return row?.enter_recovery_freeze ?? { mode: 'freeze' };
}

export async function observeDispatchJobs(
  client: SqlClient,
  dispatchId: string,
  liveJobCount: number,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_observe_dispatch_jobs: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_observe_dispatch_jobs($1::uuid, $2)`,
    [dispatchId, liveJobCount],
  );
  return row?.cmd_observe_dispatch_jobs ?? {};
}

export async function recordActionDisposition(
  client: SqlClient,
  actionId: string,
  disposition: string,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_record_action_disposition: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_record_action_disposition($1::uuid, $2)`,
    [actionId, disposition],
  );
  return row?.cmd_record_action_disposition ?? {};
}

export async function replaceDispatch(
  client: SqlClient,
  oldDispatchId: string,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_replace_dispatch: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_replace_dispatch($1::uuid, $2::uuid)`,
    [oldDispatchId, randomUUID()],
  );
  return row?.cmd_replace_dispatch ?? {};
}

export async function listPendingDispatches(
  client: SqlClient,
): Promise<Array<{ dispatchId: string; jobId: string; lifecycle: string }>> {
  const result = await client.query<{ dispatchId: string; jobId: string; lifecycle: string }>(
    `SELECT dispatch_id AS "dispatchId", job_id AS "jobId", lifecycle
       FROM core.queue_dispatches
      WHERE lifecycle IN ('pending', 'published') AND pgboss_job_id IS NULL
      ORDER BY created_at`,
  );
  return result.rows;
}
