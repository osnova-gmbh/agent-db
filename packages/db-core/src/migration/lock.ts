import pg from 'pg';
import { MigrationInputError } from './errors.js';

export const CORE_MIGRATION_LOCK_KEYS = [0x41444231, 1] as const;

export type LockSession = {
  client: pg.Client;
  release: () => Promise<void>;
};

export async function acquireCoreMigrationLock(
  config: pg.ClientConfig,
  options: { timeoutMs?: number } = {},
): Promise<LockSession> {
  const client = new pg.Client(config);
  await client.connect();
  try {
    await client.query('SET ROLE agentdb_owner');
    const timeoutMs = options.timeoutMs ?? 5_000;
    const result = await Promise.race([
      client.query('SELECT pg_try_advisory_lock($1, $2) AS locked', [
        CORE_MIGRATION_LOCK_KEYS[0],
        CORE_MIGRATION_LOCK_KEYS[1],
      ]),
      new Promise<never>((_, reject) => {
        setTimeout(
          () => reject(new MigrationInputError('LOCK', 'advisory lock timed out')),
          timeoutMs,
        );
      }),
    ]);
    const locked = Boolean(result.rows[0]?.locked);
    if (!locked) {
      await client.end();
      throw new MigrationInputError('LOCK', 'core migration advisory lock is held');
    }
  } catch (err) {
    if (err instanceof MigrationInputError) {
      throw err;
    }
    await client.end().catch(() => undefined);
    throw err;
  }
  return {
    client,
    release: async () => {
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
