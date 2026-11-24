import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withQueueTransaction } from '../../packages/database/src/queue-delivery/transaction.ts';
import { queryOne } from '../../packages/database/src/sql.ts';
import { readDispatchFrozenFromDb } from '../../services/agentdb/src/wiring/recovery-startup.ts';
import { startPostgresBaseline, stopPostgresBaseline } from './postgres-baseline.bootstrap.ts';
import {
  createPilotDatabase,
  type PilotDatabase,
  type PostgresBaseline,
} from './postgres-baseline.helpers.ts';

let baseline: PostgresBaseline;
let pilot: PilotDatabase;
let pool: pg.Pool;
const principalId = randomUUID();
const identity = {
  scope: 'platform' as const,
  principalId,
  requestId: randomUUID(),
  correlationId: randomUUID(),
};

async function connectionState(): Promise<{ pid: number; role: string }> {
  return (await pool.query('SELECT pg_backend_pid() AS pid, current_user AS role')).rows[0];
}

describe('database connection recovery after uncertain requests', () => {
  beforeAll(async () => {
    baseline = await startPostgresBaseline();
    pilot = await createPilotDatabase(baseline);
    pool = new pg.Pool({
      host: '127.0.0.1',
      port: pilot.port,
      database: pilot.database,
      user: 'agentdb_fixture',
      password: baseline.adminPassword,
      max: 1,
      connectionTimeoutMillis: 10_000,
      query_timeout: 5_000,
      statement_timeout: 3_000,
    });
    await pool.query(
      "INSERT INTO core.principals(principal_id,kind,status,display_name) VALUES($1,'platform_admin','active','Connection recovery test')",
      [principalId],
    );
    await pool.query('CREATE TABLE public.timeout_probe (value integer)');
  }, 240_000);

  afterAll(async () => {
    await pool?.end();
    await pilot?.close();
    if (baseline) await stopPostgresBaseline(baseline);
  }, 120_000);

  for (const translated of [false, true]) {
    it(`discards a ${translated ? 'translated' : 'raw'} client timeout and its uncommitted work`, async () => {
      const before = await connectionState();
      await expect(
        withQueueTransaction(pool, identity, async ({ client }) => {
          await client.query('INSERT INTO public.timeout_probe VALUES (1)');
          await client.query('SET LOCAL ROLE agentdb_queue_coordinator');
          if (translated) {
            await client.query("SET LOCAL statement_timeout='3s'");
            // queryOne translates the real driver timeout before the transaction sees it.
            const originalQuery = client.query.bind(client);
            client.query = ((text: string, values?: unknown[]) =>
              originalQuery({ text, values, query_timeout: 75 })) as typeof client.query;
            try {
              await queryOne(client, 'SELECT pg_sleep(1)');
            } finally {
              client.query = originalQuery;
            }
          } else {
            await client.query({ text: 'SELECT pg_sleep(1)', query_timeout: 75 });
          }
        }),
      ).rejects.toMatchObject({ code: 'database_response_timeout', retryable: false });
      const after = await connectionState();
      expect(after.pid).not.toBe(before.pid);
      expect(after.role).toBe('agentdb_fixture');
      expect((await pool.query('SELECT * FROM public.timeout_probe')).rows).toEqual([]);
      await expect(withQueueTransaction(pool, identity, async () => 'recovered')).resolves.toBe(
        'recovered',
      );
    });
  }

  it('reuses a synchronized connection after server cancellation and acknowledged rollback', async () => {
    const before = await connectionState();
    await expect(
      withQueueTransaction(pool, identity, async ({ client }) => {
        await client.query('INSERT INTO public.timeout_probe VALUES (2)');
        await client.query("SET LOCAL statement_timeout='75ms'");
        await client.query('SELECT pg_sleep(1)');
      }),
    ).rejects.toMatchObject({ code: 'database_timeout', retryable: true });
    expect(await connectionState()).toEqual(before);
    expect((await pool.query('SELECT * FROM public.timeout_probe')).rows).toEqual([]);
    await expect(withQueueTransaction(pool, identity, async () => 'recovered')).resolves.toBe(
      'recovered',
    );
  });

  it('lets the readiness pool discard a real timed-out query', async () => {
    const readiness = new pg.Pool({
      host: '127.0.0.1',
      port: pilot.port,
      database: pilot.database,
      user: 'agentdb_fixture',
      password: baseline.adminPassword,
      max: 1,
      query_timeout: 75,
    });
    try {
      const before = (await readiness.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      const blocker = await pool.connect();
      try {
        await blocker.query('BEGIN');
        await blocker.query('LOCK TABLE core.recovery_state IN ACCESS EXCLUSIVE MODE');
        await expect(readDispatchFrozenFromDb(readiness)).rejects.toThrow('Query read timeout');
      } finally {
        await blocker.query('ROLLBACK');
        blocker.release();
      }
      const after = (await readiness.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      expect(after).not.toBe(before);
      await expect(readDispatchFrozenFromDb(readiness)).resolves.toBe(false);
    } finally {
      await readiness.end();
    }
  });
});
