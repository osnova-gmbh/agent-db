import type { Pool } from 'pg';
import type { RequestIdentity } from '@agentdb/application';
import { createCommandPort } from '../commands/dispatch.js';
import { CommandError, type SqlClient } from '../sql.js';
import { withQueueTransaction } from './transaction.js';

/** Cancels a run; core.cmd_cancel_run closes its open core.queue rows in the same transaction. */
export async function cancelQueueRun(
  pool: Pool,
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
  return withQueueTransaction(
    pool,
    identity,
    async ({ client }) => {
      await options?.authorize?.(client);
      const result = await createCommandPort(client).execute({
        name: 'runs.cancel',
        input: { runId, expectedVersion, idempotencyKey },
      });
      await options?.record?.(client);
      return result;
    },
    options,
  );
}
