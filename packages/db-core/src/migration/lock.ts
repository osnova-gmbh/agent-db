import pg from 'pg';
import { performance } from 'node:perf_hooks';
import { MigrationInputError } from './errors.js';

export const CORE_MIGRATION_LOCK_KEYS = [0x41444231, 1] as const;
const LOCK_POLL_MS = 50;

export type LockSession = {
  client: pg.Client;
  release: () => Promise<void>;
};

/** Wait for a nonblocking advisory-lock attempt, never beyond the caller's deadline. */
export async function waitForAdvisoryLock(
  client: pg.Client,
  sql: string,
  values: unknown[],
  deadlineAt: number,
  restoreStatementTimeoutMs = 0,
): Promise<void> {
  if (!Number.isFinite(deadlineAt)) throw new RangeError('invalid advisory lock deadline');
  while (true) {
    const remaining = Math.ceil(deadlineAt - performance.now());
    if (remaining <= 0) throw new MigrationInputError('LOCK', 'advisory lock deadline exceeded');
    try {
      await client.query(`SET statement_timeout TO ${remaining}`);
      const result = await client.query(sql, values);
      if (result.rows[0]?.locked === true) {
        if (performance.now() >= deadlineAt)
          throw new MigrationInputError('LOCK', 'advisory lock deadline exceeded');
        await client.query(`SET statement_timeout TO ${restoreStatementTimeoutMs}`);
        if (performance.now() >= deadlineAt)
          throw new MigrationInputError('LOCK', 'advisory lock deadline exceeded');
        return;
      }
    } catch (error) {
      if (
        performance.now() >= deadlineAt ||
        (error instanceof Error && /\btimeout\b/i.test(error.message))
      )
        throw new MigrationInputError('LOCK', 'advisory lock deadline exceeded');
      throw error;
    }
    const waitMs = Math.min(LOCK_POLL_MS, Math.max(0, deadlineAt - performance.now()));
    if (waitMs <= 0) throw new MigrationInputError('LOCK', 'advisory lock deadline exceeded');
    await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
  }
}

export async function acquireCoreMigrationLock(
  config: pg.ClientConfig,
  options: { timeoutMs?: number; deadlineAt?: number } = {},
): Promise<LockSession> {
  const timeoutMs = options.timeoutMs ?? 5_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1)
    throw new RangeError('invalid advisory lock timeout');
  const deadlineAt = options.deadlineAt ?? performance.now() + timeoutMs;
  const remaining = Math.max(1, Math.ceil(deadlineAt - performance.now()));
  const client = new pg.Client({
    ...config,
    connectionTimeoutMillis: Math.min(config.connectionTimeoutMillis || remaining, remaining),
  });
  try {
    await client.connect();
    await client.query(
      `SET statement_timeout TO ${Math.max(1, Math.ceil(deadlineAt - performance.now()))}`,
    );
    await client.query('SET ROLE agentdb_owner');
    await waitForAdvisoryLock(
      client,
      'SELECT pg_try_advisory_lock($1, $2) AS locked',
      [CORE_MIGRATION_LOCK_KEYS[0], CORE_MIGRATION_LOCK_KEYS[1]],
      deadlineAt,
      config.statement_timeout || 0,
    );
  } catch (error) {
    await client.end().catch(() => undefined);
    if (
      !(error instanceof MigrationInputError) &&
      (performance.now() >= deadlineAt ||
        (error instanceof Error && /\btimeout\b/i.test(error.message)))
    )
      throw new MigrationInputError('LOCK', 'advisory lock deadline exceeded');
    throw error;
  }
  let released = false;
  return {
    client,
    release: async () => {
      if (released) return;
      released = true;
      try {
        await client.query('SELECT pg_advisory_unlock($1, $2)', [
          CORE_MIGRATION_LOCK_KEYS[0],
          CORE_MIGRATION_LOCK_KEYS[1],
        ]);
      } finally {
        await client.end();
      }
    },
  };
}
