import { performance } from 'node:perf_hooks';
import type { Pool, PoolClient } from 'pg';
import type { TelemetryPort } from '@agentdb/application';
import { guardCheckedOutClient } from './connection-recovery.js';

type Lane = 'identity' | 'memberships' | 'request';
type Phase = 'pool' | 'begin' | 'context' | 'sql' | 'commit' | 'rollback';

function record(
  telemetry: TelemetryPort | undefined,
  lane: Lane,
  phase: Phase,
  started: number,
  outcome: 'success' | 'error',
): void {
  // Telemetry failures must never turn a committed mutation into an apparent failure.
  try {
    telemetry?.record('database.duration_ms', {
      lane,
      phase,
      outcome,
      value: performance.now() - started,
    });
    if (phase !== 'pool') telemetry?.record('database.driver_statements', { lane, phase, outcome });
  } catch {
    /* observational only */
  }
}

function phaseFor(sql: unknown): Phase {
  if (sql === 'BEGIN') return 'begin';
  if (sql === 'COMMIT') return 'commit';
  if (sql === 'ROLLBACK') return 'rollback';
  if (
    typeof sql === 'string' &&
    (sql.startsWith('SELECT core.begin_request(') ||
      sql.startsWith('SELECT core.bind_worker_attempt(') ||
      sql.startsWith('SELECT set_config('))
  )
    return 'context';
  return 'sql';
}

/** Driver elapsed time includes network/server wait; it is not server execution time. */
export async function checkoutTimed(
  pool: Pool,
  telemetry: TelemetryPort | undefined,
  lane: Lane,
): Promise<PoolClient> {
  const poolState = (): void => {
    try {
      for (const [state, value] of Object.entries({
        total: pool.totalCount,
        idle: pool.idleCount,
        waiting: pool.waitingCount,
      }))
        if (Number.isFinite(value))
          telemetry?.record('database.pool_connections', { lane, poolState: state, value });
    } catch {
      /* observational only */
    }
  };
  poolState();
  const started = performance.now();
  let client: PoolClient;
  try {
    client = guardCheckedOutClient(await pool.connect());
  } catch (error) {
    record(telemetry, lane, 'pool', started, 'error');
    throw error;
  }
  record(telemetry, lane, 'pool', started, 'success');
  poolState();
  if (!telemetry) return client;
  // A per-checkout facade does not mutate the pooled client's methods or retain identity.
  return new Proxy(client, {
    get(target, property) {
      if (property !== 'query') {
        const value: unknown = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      }
      return async (...args: unknown[]): Promise<unknown> => {
        const queryStarted = performance.now();
        const phase = phaseFor(args[0]);
        try {
          const result: unknown = await Reflect.apply(target.query, target, args);
          record(telemetry, lane, phase, queryStarted, 'success');
          return result;
        } catch (error) {
          record(telemetry, lane, phase, queryStarted, 'error');
          throw error;
        }
      };
    },
  });
}
