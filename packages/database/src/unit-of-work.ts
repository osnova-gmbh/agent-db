import type { Pool, PoolClient } from 'pg';
import type { ApiRequestScope, ApiRequestUnitOfWorkPort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/application';
import { beginRequest } from './commands/begin-request.js';
import { createCommandPort, createQueryPort } from './commands/dispatch.js';
import { CommandError } from './sql.js';
import { queryOne } from './sql.js';
import { assertOriginalDeadline, type QueueDeadline } from './queue-delivery/transaction.js';

export function createApiRequestUnitOfWork(
  pool: Pool,
  options: { fenceQueueAttempts?: boolean } = {},
): ApiRequestUnitOfWorkPort {
  return {
    capability: 'api-request-unit-of-work',
    async run<T>(
      identity: RequestIdentity,
      work: (scope: ApiRequestScope) => Promise<T>,
    ): Promise<T> {
      const client: PoolClient = await pool.connect();
      try {
        await client.query('BEGIN');
        if (identity.scope === 'tenant' && !identity.tenantId) {
          throw new CommandError('authentication_required', 'tenant context requires tenant');
        }
        await beginRequest(client, identity);
        let queueDeadline: QueueDeadline | undefined;
        if (options.fenceQueueAttempts && identity.scope === 'worker' && identity.attemptId) {
          if (!identity.attemptToken)
            throw new CommandError('authentication_required', 'attempt token');
          const bound = await queryOne<{ target: QueueDeadline }>(
            client,
            'SELECT core.queue_delivery_target($1::uuid,$2::uuid,$3) AS target',
            [identity.attemptId, identity.principalId, identity.attemptToken],
          );
          if (!bound?.target) throw new CommandError('stale_attempt', 'queue delivery');
          queueDeadline = bound.target;
        }
        const failpoint = process.env['AGENTDB_FAILPOINT'];
        if (failpoint) {
          await client.query('SELECT set_config($1, $2, true)', ['agentdb.failpoint', failpoint]);
        }
        const scope: ApiRequestScope = {
          commands: createCommandPort(client),
          queries: createQueryPort(client),
          authorize: async () => undefined,
        };
        const result = await work(scope);
        if (queueDeadline) await assertOriginalDeadline(client, queueDeadline);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          /* keep original error */
        }
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
