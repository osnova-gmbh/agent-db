import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withQueueTransaction } from '../../packages/database/src/queue-delivery/transaction.ts';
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

async function connectionState() {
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

  it('discards a client-timeout connection and rolls back its uncommitted mutation', async () => {
    const before = await connectionState();
    await expect(
      withQueueTransaction(pool, identity, async ({ client }) => {
        await client.query('INSERT INTO public.timeout_probe VALUES (1)');
        await client.query('SET LOCAL ROLE agentdb_queue_coordinator');
        const delayedQuery = { text: 'SELECT pg_sleep(1)', query_timeout: 75 };
        await client.query(delayedQuery);
      }),
    ).rejects.toThrow('Query read timeout');
    const after = await connectionState();
    expect(after.pid).not.toBe(before.pid);
    expect(after.role).toBe('agentdb_fixture');
    expect((await pool.query('SELECT * FROM public.timeout_probe')).rows).toEqual([]);
    await expect(withQueueTransaction(pool, identity, async () => 'recovered')).resolves.toBe(
      'recovered',
    );
  });

  it('reuses a connection after a definitive server cancellation and acknowledged rollback', async () => {
    const before = await connectionState();
    await expect(
      withQueueTransaction(pool, identity, async ({ client }) => {
        await client.query('INSERT INTO public.timeout_probe VALUES (2)');
        await client.query("SET LOCAL statement_timeout='75ms'");
        await client.query('SELECT pg_sleep(1)');
      }),
    ).rejects.toMatchObject({ code: '57014' });
    expect(await connectionState()).toEqual(before);
    expect((await pool.query('SELECT * FROM public.timeout_probe')).rows).toEqual([]);
    await expect(withQueueTransaction(pool, identity, async () => 'recovered')).resolves.toBe(
      'recovered',
    );
  });
});
