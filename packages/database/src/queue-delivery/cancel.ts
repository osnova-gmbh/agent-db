import type { Pool } from 'pg';
import type { ApiTransactionalQueuePort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/application';
import { createCommandPort } from '../commands/dispatch.js';
import { CommandError, queryOne, type SqlClient } from '../sql.js';
import { field, withQueueTransaction } from './transaction.js';

export async function cancelQueueRun(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
  identity: RequestIdentity,
  runId: string,
  expectedVersion: number,
  idempotencyKey: string,
  options?: {
    timeoutMs: number;
    authorize?(client: SqlClient): Promise<void>;
    record?(client: SqlClient): Promise<void>;
  },
): Promise<unknown> {
  if (identity.scope !== 'tenant' || !idempotencyKey) {
    throw new CommandError('permission_denied', 'run cancellation');
  }
  try {
    return await withQueueTransaction(
      pool,
      identity,
      async ({ client, db }) => {
        await options?.authorize?.(client);
        const row = await queryOne<{ jobs: Array<Record<string, unknown>> }>(
          client,
          'SELECT core.queue_run_cancel_jobs($1::uuid) AS jobs',
          [runId],
        );
        const result = await createCommandPort(client).execute({
          name: 'runs.cancel',
          input: { runId, expectedVersion, idempotencyKey },
        });
        for (const job of row?.jobs ?? []) {
          const affected = await queue.cancel(field(job, 'queueName'), field(job, 'jobId'), db);
          if (affected !== 1) throw new CommandError('stale_attempt', 'queue cancellation');
        }
        await queryOne(client, 'SELECT core.queue_finalize_run_cancel($1::uuid)', [runId]);
        await options?.record?.(client);
        return result;
      },
      options,
    );
  } catch (error) {
    // The dispatch NOWAIT guard rolls this transaction back before any cancel
    // mutation. Its bounded conflict is safe to retry with a fresh key.
    if (
      error instanceof CommandError &&
      error.code === 'version_conflict' &&
      error.detail === 'queue changing'
    ) {
      throw new CommandError('version_conflict', undefined, true);
    }
    throw error;
  }
}
