import type { Pool, PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import type {
  ApiCoreQueryPort,
  ApiRequestScope,
  ApiRequestUnitOfWorkPort,
  ApiTransactionalQueuePort,
  TelemetryPort,
} from '@agentdb/application';
import { readCompletionReceipt } from './queue-delivery/completion-receipt.js';
import { readParkReceipt } from './queue-delivery/park-receipt.js';
import { checkoutTimed } from './request-timing.js';
import { createCommandPort, createQueryPort } from './commands/dispatch.js';
import type { Wave2CommandOptions } from './commands/wave2-http.js';
import {
  buildTransactionContextQuery,
  CommandError,
  pipelineTransactionContext,
  postgresRequestFailure,
  type SqlClient,
  type TransactionContextIdentity,
} from './sql.js';
import {
  assertVerifiedAttemptRow,
  buildVerifyAttemptTokenQuery,
  type VerifiedAttemptRow,
} from './attempt-credential.js';
import {
  bindNewQueueDispatchesIfNeeded,
  countCreatedDispatches,
} from './queue-delivery/bind-new.js';
import { rollbackForReuse } from './connection-recovery.js';

export interface ReadOnlyRequestScope {
  readonly client: SqlClient;
  readonly queries: ApiCoreQueryPort;
  authorize(permission: string): Promise<void>;
}

export interface ReadOnlyUnitOfWorkOptions {
  readonly telemetry?: TelemetryPort;
  readonly statementTimeoutMs?: number;
}

export interface ReadOnlyUnitOfWorkPort {
  readonly capability: 'api-read-only-unit-of-work';
  run<T>(
    identity: TransactionContextIdentity,
    work: (scope: ReadOnlyRequestScope) => Promise<T>,
  ): Promise<T>;
}

export interface ApiRequestUnitOfWork extends ApiRequestUnitOfWorkPort {
  run<T>(
    identity: TransactionContextIdentity,
    work: (scope: ApiRequestScope) => Promise<T>,
  ): Promise<T>;
  runReadOnly<T>(
    identity: TransactionContextIdentity,
    work: (scope: ReadOnlyRequestScope) => Promise<T>,
  ): Promise<T>;
}

/**
 * Zero-WAL, zero-XID read-only unit of work for GET queries.
 * Pipelines BEGIN TRANSACTION READ ONLY with transaction-local GUC context
 * without touching core.request_contexts or allocating a write transaction ID.
 */
export async function readOnlyUnitOfWork<T>(
  pool: Pool,
  identity: TransactionContextIdentity,
  work: (scope: ReadOnlyRequestScope) => Promise<T>,
  options: ReadOnlyUnitOfWorkOptions = {},
): Promise<T> {
  if (identity.scope === 'tenant' && !identity.tenantId) {
    throw new CommandError('authentication_required', 'tenant context requires tenant');
  }
  const client: PoolClient = await checkoutTimed(pool, options.telemetry, 'request');
  let discard = false;
  try {
    const failpoint = process.env['AGENTDB_FAILPOINT'];
    await pipelineTransactionContext(client, identity, {
      readOnly: true,
      ...(options.statementTimeoutMs !== undefined
        ? { statementTimeoutMs: options.statementTimeoutMs }
        : {}),
      ...(failpoint ? { extraGucs: [['agentdb.failpoint', failpoint]] as const } : {}),
    });
    const queryPort = createQueryPort(client);
    const scope: ReadOnlyRequestScope = {
      client,
      queries: {
        capability: queryPort.capability,
        execute: async (query) => {
          if (query.name === 'provider.dispatch.consume') {
            throw new CommandError('permission_denied', 'read-only transaction');
          }
          return queryPort.execute(query);
        },
      },
      authorize: async () => undefined,
    };
    const result = await work(scope);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    discard = !(await rollbackForReuse(client, error));
    throw postgresRequestFailure(error) ?? error;
  } finally {
    client.release(discard);
  }
}

export function createReadOnlyUnitOfWork(
  pool: Pool,
  options: ReadOnlyUnitOfWorkOptions = {},
): ReadOnlyUnitOfWorkPort {
  return {
    capability: 'api-read-only-unit-of-work',
    run<T>(
      identity: TransactionContextIdentity,
      work: (scope: ReadOnlyRequestScope) => Promise<T>,
    ): Promise<T> {
      return readOnlyUnitOfWork(pool, identity, work, options);
    },
  };
}

export function createApiRequestUnitOfWork(
  pool: Pool,
  options: {
    fenceQueueAttempts?: boolean;
    queue?: ApiTransactionalQueuePort;
    telemetry?: TelemetryPort;
    statementTimeoutMs?: number;
    moduleControl?: Wave2CommandOptions['moduleControl'];
  } = {},
): ApiRequestUnitOfWork {
  return {
    capability: 'api-request-unit-of-work',
    readCompletionReceipt(identity, attemptId, input, key) {
      return readOnlyUnitOfWork(
        pool,
        identity,
        ({ client }) => readCompletionReceipt(client, identity, attemptId, input, key),
        options,
      );
    },
    readParkReceipt(identity, attemptId, input, key) {
      return readOnlyUnitOfWork(
        pool,
        identity,
        ({ client }) => readParkReceipt(client, identity, attemptId, input, key),
        options,
      );
    },
    runReadOnly<T>(
      identity: TransactionContextIdentity,
      work: (scope: ReadOnlyRequestScope) => Promise<T>,
    ): Promise<T> {
      return readOnlyUnitOfWork(pool, identity, work, {
        ...(options.telemetry ? { telemetry: options.telemetry } : {}),
        ...(options.statementTimeoutMs !== undefined
          ? { statementTimeoutMs: options.statementTimeoutMs }
          : {}),
      });
    },
    async run<T>(
      identity: TransactionContextIdentity,
      work: (scope: ApiRequestScope) => Promise<T>,
    ): Promise<T> {
      if (identity.scope === 'tenant' && !identity.tenantId) {
        throw new CommandError('authentication_required', 'tenant context requires tenant');
      }
      const workerAttemptId = identity.scope === 'worker' ? identity.attemptId : undefined;
      const workerAttemptToken = identity.attemptToken?.trim();
      if (workerAttemptId && !workerAttemptToken) {
        throw new CommandError('authentication_required', 'attempt token');
      }

      const client: PoolClient = await checkoutTimed(pool, options.telemetry, 'request');
      let discard = false;
      try {
        const extraGucs: Array<readonly [string, string]> = [];
        if (options.queue) {
          extraGucs.push(['agentdb.queue_transaction_nonce', randomUUID()]);
        }
        const failpoint = process.env['AGENTDB_FAILPOINT'];
        if (failpoint) {
          extraGucs.push(['agentdb.failpoint', failpoint]);
        }

        if (workerAttemptId && workerAttemptToken) {
          const bindTenantContext = !identity.tenantId;
          const { beginSql, gucSql, gucValues } = buildTransactionContextQuery(identity, {
            ...(options.statementTimeoutMs !== undefined
              ? { statementTimeoutMs: options.statementTimeoutMs }
              : {}),
            ...(extraGucs.length > 0 ? { extraGucs } : {}),
            ...(bindTenantContext ? { scopeOverride: 'platform' } : {}),
          });
          const verifyQuery = buildVerifyAttemptTokenQuery({
            attemptId: workerAttemptId,
            attemptToken: workerAttemptToken,
            workerPrincipalId: identity.principalId,
            bindTenantContext,
          });
          // Pipeline BEGIN + GUC context + single in-transaction attempt verification
          // on one wire flush (zero to_regprocedure, zero duplicate verification queries).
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
          assertVerifiedAttemptRow(row);
        } else {
          await pipelineTransactionContext(client, identity, {
            ...(options.statementTimeoutMs !== undefined
              ? { statementTimeoutMs: options.statementTimeoutMs }
              : {}),
            ...(extraGucs.length > 0 ? { extraGucs } : {}),
          });
        }

        let dispatchesCreated = 0;
        const commandPort = createCommandPort(client, {
          ...(options.moduleControl ? { moduleControl: options.moduleControl } : {}),
        });
        const queryPort = createQueryPort(client);
        const scope: ApiRequestScope = {
          commands: {
            capability: commandPort.capability,
            execute: async (command) => {
              const commandResult = await commandPort.execute(command);
              dispatchesCreated += countCreatedDispatches(commandResult);
              // An action transition records its pg-boss job (or retires a review job)
              // in this transaction; bind it before commit.
              if (command.name.startsWith('actions.')) dispatchesCreated += 1;
              return commandResult;
            },
          },
          queries: {
            capability: queryPort.capability,
            execute: async (query) => {
              const queryResult = await queryPort.execute(query);
              if (query.name === 'provider.dispatch.consume') {
                dispatchesCreated += Math.max(1, countCreatedDispatches(queryResult));
              }
              return queryResult;
            },
          },
          authorize: async () => undefined,
        };
        const result = await work(scope);
        if (options.queue && dispatchesCreated > 0) {
          await bindNewQueueDispatchesIfNeeded(
            client,
            options.queue,
            'agentdb_queue_api',
            dispatchesCreated,
          );
        }
        await client.query('COMMIT');
        return result;
      } catch (error) {
        discard = !(await rollbackForReuse(client, error));
        throw postgresRequestFailure(error) ?? error;
      } finally {
        client.release(discard);
      }
    },
  };
}
