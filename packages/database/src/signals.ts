import pg, { type ClientConfig, type Pool, type PoolClient } from 'pg';
import { rollbackForReuse } from './connection-recovery.js';
import { postgresRequestFailure } from './sql.js';
import {
  SIGNAL_NOTIFY_CHANNEL,
  type SignalConsumerPlane,
  type SignalRecoverability,
  type SignalSeverity,
  type SignalStatus,
  type SignalVisibilityTier,
} from './commands/signals.js';
import { sealPendingEventBatches, type SealedMerkleBatchRow } from './commands/merkle-sealer.js';
import {
  evaluateSignalWaitContinuations,
  sweepDueTimerWaitContinuations,
  sweepSignalWaitContinuations,
  type WaitContinuationOutcome,
} from './commands/wait-continuation.js';

export { CommandError } from './sql.js';
export * from './commands/signals.js';
export * from './commands/evolution.js';
export * from './commands/merkle-sealer.js';
export * from './commands/wait-continuation.js';

export interface TenantGucContext {
  readonly scope: 'platform' | 'tenant';
  readonly tenantId?: string | null;
  readonly principalId?: string | null;
  readonly groupIds?: readonly string[];
}

export interface SignalNotificationMessage {
  readonly event: 'inserted' | 'superseded' | 'resolved';
  readonly tenantId: string;
  readonly signalId: string;
  readonly signalTypeKey: string;
  readonly severity: SignalSeverity;
  readonly recoverability: SignalRecoverability;
  readonly status: SignalStatus;
  readonly visibilityTier: SignalVisibilityTier;
  readonly consumerPlanes: readonly SignalConsumerPlane[];
  readonly requestId: string | null;
  readonly ruleId: string | null;
}

function transactionGucs(ctx: TenantGucContext) {
  const groupCsv = ctx.groupIds && ctx.groupIds.length > 0 ? ctx.groupIds.join(',') : '';
  return {
    text: `SELECT set_config('agentdb.scope', $1, true),
            set_config('agentdb.tenant_id', $2, true),
            set_config('agentdb.principal_id', $3, true),
            set_config('agentdb.group_ids', $4, true)`,
    values: [ctx.scope, ctx.tenantId ?? '', ctx.principalId ?? '', groupCsv],
  };
}

// Only track successful preparation of the two constant statements. All
// identity values are freshly bound on every transaction.
const preparedReads = new WeakSet<PoolClient>();
const beginStatement = 'agentdb-read-begin-v1';
const contextStatement = 'agentdb-read-context-v1';

// Send both extended-protocol statements before a single Sync. PostgreSQL skips
// through Sync on either error. No caller SQL runs until ReadyForQuery confirms
// the transaction is active and both commands have completed.
function beginRead(client: PoolClient, ctx: TenantGucContext): Promise<void> {
  return new Promise((resolve, reject) => {
    const { text, values } = transactionGucs(ctx);
    const setup = new pg.Query({ text }, (error, results) => {
      if (error) return reject(error);
      if (
        !Array.isArray(results) ||
        results.length !== 2 ||
        results[0].command !== 'BEGIN' ||
        results[1].command !== 'SELECT' ||
        results[1].rowCount !== 1 ||
        client.getTransactionStatus() !== 'T'
      ) {
        return reject(new Error('Read transaction setup failed'));
      }
      preparedReads.add(client);
      resolve();
    });
    setup.submit = (connection) => {
      connection.stream.cork();
      try {
        if (!preparedReads.has(client)) {
          connection.parse(
            { name: beginStatement, text: 'BEGIN TRANSACTION READ ONLY', types: [] },
            true,
          );
          connection.parse({ name: contextStatement, text, types: [] }, true);
        }
        connection.bind({ statement: beginStatement }, true);
        connection.execute({}, true);
        connection.bind({ statement: contextStatement, values }, true);
        connection.describe({ type: 'P', name: '' }, true);
        connection.execute({}, true);
        connection.sync();
      } finally {
        connection.stream.uncork();
      }
    };
    client.query(setup);
  });
}

/**
 * Executes a write transaction with pipelined transaction-local GUC context.
 */
export async function withTenantGucTransaction<T>(
  pool: Pool,
  ctx: TenantGucContext,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    const { text, values } = transactionGucs(ctx);
    await client.query(text, values);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    discard = !(await rollbackForReuse(client, error));
    throw postgresRequestFailure(error) ?? error;
  } finally {
    client.release(discard);
  }
}

/**
 * Zero-XID, zero-WAL read-only transaction with transaction-local GUC context
 * for `GET /v1/signals` and `GET /v1/evolution/{learnings,experiments}`.
 */
export async function withReadOnlyTenantGucTransaction<T>(
  pool: Pool,
  ctx: TenantGucContext,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  // Never inherit a transaction or return a partially submitted setup to the pool.
  let discard = true;
  try {
    if (client.getTransactionStatus() !== 'I') throw new Error('Expected idle read connection');
    await beginRead(client, ctx);
    discard = false;
    const result = await work(client);
    const completion = await client.query('COMMIT');
    if (completion.command !== 'COMMIT' || client.getTransactionStatus() !== 'I') {
      throw new Error('Read transaction did not commit');
    }
    return result;
  } catch (error) {
    if (!discard) {
      discard = !(await rollbackForReuse(client, error)) || client.getTransactionStatus() !== 'I';
    }
    throw postgresRequestFailure(error) ?? error;
  } finally {
    client.release(discard);
  }
}

/**
 * PostgreSQL 17 backend for the Coordinator's 100 ms Async Merkle Batch Sealer.
 */
export function createPgMerkleSealerBackend(pool: Pool): {
  sealPendingBatches(options: {
    readonly maxEventsPerTenant: number;
    readonly maxTenants: number;
  }): Promise<readonly SealedMerkleBatchRow[]>;
} {
  return {
    sealPendingBatches: (options) =>
      withTenantGucTransaction(pool, { scope: 'platform' }, (client) =>
        sealPendingEventBatches(client, options),
      ),
  };
}

/**
 * PostgreSQL 17 backend for the Coordinator's WS4-T04..T05 Signal-Predicate Wait Continuation controller.
 */
export function createPgWaitContinuationBackend(
  pool: Pool,
  options: {
    readonly resolveControllerAction?: (recoverability: SignalRecoverability) => string;
  } = {},
): {
  evaluateSignal(input: {
    readonly tenantId: string;
    readonly signalId: string;
    readonly limit?: number;
  }): Promise<readonly WaitContinuationOutcome[]>;
  sweepSignalWaits(input?: {
    readonly limit?: number;
  }): Promise<readonly WaitContinuationOutcome[]>;
  sweepDueTimers(input?: { readonly limit?: number }): Promise<readonly WaitContinuationOutcome[]>;
} {
  return {
    evaluateSignal: (input) =>
      withTenantGucTransaction(pool, { scope: 'platform' }, (client) =>
        evaluateSignalWaitContinuations(client, {
          ...input,
          ...(options.resolveControllerAction
            ? { resolveControllerAction: options.resolveControllerAction }
            : {}),
        }),
      ),
    sweepSignalWaits: (input) =>
      withTenantGucTransaction(pool, { scope: 'platform' }, (client) =>
        sweepSignalWaitContinuations(client, {
          ...(input ?? {}),
          ...(options.resolveControllerAction
            ? { resolveControllerAction: options.resolveControllerAction }
            : {}),
        }),
      ),
    sweepDueTimers: (input) =>
      withTenantGucTransaction(pool, { scope: 'platform' }, (client) =>
        sweepDueTimerWaitContinuations(client, input),
      ),
  };
}

export interface PgSignalNotificationSubscriber {
  start(
    onSignal: (payload: SignalNotificationMessage) => void | Promise<void>,
    onError?: (error: unknown) => void,
  ): Promise<void>;
  stop(): Promise<void>;
}

/**
 * Dedicated PostgreSQL `LISTEN agentdb_signals` subscriber with clean lifecycle management.
 */
export function createPgSignalNotificationSubscriber(
  connectionConfig: ClientConfig,
  options: { readonly reconnectDelayMs?: number } = {},
): PgSignalNotificationSubscriber {
  const reconnectDelayMs = Math.max(50, options.reconnectDelayMs ?? 500);
  let client: pg.Client | undefined;
  let stopped = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

  async function connectAndListen(
    onSignal: (payload: SignalNotificationMessage) => void | Promise<void>,
    onError?: (error: unknown) => void,
  ): Promise<void> {
    if (stopped) return;
    const next = new pg.Client(connectionConfig);
    next.on('notification', (msg) => {
      if (msg.channel !== SIGNAL_NOTIFY_CHANNEL || !msg.payload) return;
      try {
        const parsed = JSON.parse(msg.payload) as SignalNotificationMessage;
        void Promise.resolve(onSignal(parsed)).catch((err) => onError?.(err));
      } catch (err) {
        onError?.(err);
      }
    });
    next.on('error', (err) => {
      onError?.(err);
      if (stopped) return;
      if (client === next) client = undefined;
      void next.end().catch(() => undefined);
      if (!reconnectTimer) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = undefined;
          void connectAndListen(onSignal, onError).catch((e) => onError?.(e));
        }, reconnectDelayMs);
      }
    });
    await next.connect();
    await next.query(`LISTEN ${SIGNAL_NOTIFY_CHANNEL}`);
    client = next;
  }

  return {
    async start(onSignal, onError) {
      stopped = false;
      await connectAndListen(onSignal, onError);
    },
    async stop() {
      stopped = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = undefined;
      }
      const active = client;
      client = undefined;
      if (active) {
        await active.query(`UNLISTEN ${SIGNAL_NOTIFY_CHANNEL}`).catch(() => undefined);
        await active.end().catch(() => undefined);
      }
    },
  };
}
