import type { Pool, PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import type { ApiTransactionalQueuePort } from '@agentdb/application';
import type { ApiRequestScope, ApiRequestUnitOfWorkPort } from '@agentdb/application';
import type { RequestIdentity, TelemetryPort } from '@agentdb/application';
import { checkoutTimed } from './request-timing.js';
import { beginRequest } from './commands/begin-request.js';
import { readRecoveryMode } from './commands/recovery.js';
import { createCommandPort, createQueryPort } from './commands/dispatch.js';
import { CommandError, postgresRequestFailure } from './sql.js';
import { queryOne } from './sql.js';
import { assertOriginalDeadline, type QueueDeadline } from './queue-delivery/transaction.js';
import { bindNewQueueDispatches } from './queue-delivery/bind-new.js';

export function createApiRequestUnitOfWork(
  pool: Pool,
  options: {
    fenceQueueAttempts?: boolean;
    queue?: ApiTransactionalQueuePort;
    telemetry?: TelemetryPort;
  } = {},
): ApiRequestUnitOfWorkPort {
  return {
    capability: 'api-request-unit-of-work',
    async readRecoveryStatus() {
      const mode = await readRecoveryMode(pool);
      return { mode, dispatchFrozen: mode === 'freeze' };
    },
    async run<T>(
      identity: RequestIdentity,
      work: (scope: ApiRequestScope) => Promise<T>,
    ): Promise<T> {
      const client: PoolClient = await checkoutTimed(pool, options.telemetry, 'request');
      try {
        await client.query('BEGIN');
        if (identity.scope === 'tenant' && !identity.tenantId) {
          throw new CommandError('authentication_required', 'tenant context requires tenant');
        }
        await beginRequest(client, identity);
        if (options.queue) {
          await client.query('SELECT set_config($1,$2,true)', [
            'agentdb.queue_transaction_nonce',
            randomUUID(),
          ]);
        }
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
          await queryOne(client, 'SELECT core.bind_module_attempt_token($1::uuid,$2)', [
            identity.attemptId,
            identity.attemptToken,
          ]);
          queueDeadline = bound.target;
        }
        const failpoint = process.env['AGENTDB_FAILPOINT'];
        if (failpoint) {
          await client.query('SELECT set_config($1, $2, true)', ['agentdb.failpoint', failpoint]);
        }
        let mutationIssued = false;
        const commandPort = createCommandPort(client);
        const queryPort = createQueryPort(client);
        const scope: ApiRequestScope = {
          commands: {
            capability: commandPort.capability,
            execute: async (command) => {
              mutationIssued = true;
              return commandPort.execute(command);
            },
          },
          queries: {
            capability: queryPort.capability,
            execute: async (query) => {
              // Provider consumption is exposed through the query port for its
              // response shape, but it commits authority for an external write.
              if (query.name === 'provider.dispatch.consume') mutationIssued = true;
              return queryPort.execute(query);
            },
          },
          authorize: async () => undefined,
        };
        const result = await work(scope);
        if (queueDeadline) await assertOriginalDeadline(client, queueDeadline);
        if (options.queue && mutationIssued) {
          await bindNewQueueDispatches(client, options.queue, 'agentdb_queue_api');
          if (queueDeadline) await assertOriginalDeadline(client, queueDeadline);
        }
        await client.query('COMMIT');
        return result;
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          /* keep original error */
        }
        throw postgresRequestFailure(error) ?? error;
      } finally {
        client.release();
      }
    },
  };
}
