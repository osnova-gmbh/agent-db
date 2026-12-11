import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import {
  bindBaselineEnv,
  fixtureQuery as composeQuery,
  fixtureConnection,
} from './postgres-baseline.env.ts';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { composePaths, composeReset, composeUp } from '../../scripts/compose.mjs';
import { fileURLToPath } from 'node:url';

// Migration 000342 writes a transaction's context row in fewer statements and without WAL.
// The cost is compared with the statement sequence of migration 000300 replayed against a
// logged control table of the same shape. Assertions run as the runtime role agentdb_api.

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const port = 55741;
const CANARY = 'CANARY_request_context_cost_do_not_print';
const PLATFORM_ADMIN = '11111111-1111-1111-1111-111111111111';

const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-request-context-cost',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_request_context_cost_pg',
  AGENTDB_PG_NETWORK: 'agentdb_request_context_cost_net',
};

function api(extra: pg.PoolConfig = {}): pg.PoolConfig {
  return fixtureConnection(env, {
    host: '127.0.0.1',
    port,
    user: 'agentdb_api',
    password: CANARY,
    database: 'agentdb',
    ...extra,
  });
}

const ROUNDS = 200;

describe('begin_request context row cost', () => {
  let pilot: PilotDatabase | undefined;
  let coldStarted = false;
  let client: pg.Client;

  beforeAll(async () => {
    pilot = await bindBaselineEnv(env);
    if (!pilot) {
      coldStarted = true;
      await composeReset({ paths, env }).catch(() => undefined);
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
      for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
      await runCoreMigrations(
        repoRoot,
        {
          host: '127.0.0.1',
          port,
          user: 'agentdb_migrator',
          password: CANARY,
          database: 'agentdb',
        },
        { mode: 'up' },
      );
    }
    // Fixture-only: a logged control table with the shape of core.request_contexts, on which
    // the statements of migration 000300 are replayed for comparison.
    await composeQuery(
      `CREATE TABLE IF NOT EXISTS public.request_contexts_control
         (LIKE core.request_contexts INCLUDING ALL);
       GRANT ALL ON public.request_contexts_control TO agentdb_api;
       CREATE OR REPLACE FUNCTION public.request_context_rows(p_pid integer) RETURNS bigint
         LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
         AS 'SELECT count(*) FROM core.request_contexts WHERE backend_pid = p_pid';
       GRANT EXECUTE ON FUNCTION public.request_context_rows(integer) TO agentdb_api;
       CREATE OR REPLACE FUNCTION public.request_context_age(p_pid integer) RETURNS bigint
         LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
         AS 'WITH aged AS (UPDATE core.request_contexts
               SET established_at = clock_timestamp() - interval ''2 hours''
             WHERE backend_pid = p_pid RETURNING 1) SELECT count(*) FROM aged';
       GRANT EXECUTE ON FUNCTION public.request_context_age(integer) TO agentdb_api;`,
      { paths, env },
    );
    client = new pg.Client(api());
    await client.connect();
  }, 240_000);

  afterAll(async () => {
    await client?.end().catch(() => undefined);
    if (pilot) await pilot.close();
    else if (coldStarted) await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  const begin = (id = randomUUID()) =>
    client.query(
      `SELECT core.begin_request('platform', NULL, $1::uuid, $2::uuid, $2::uuid, NULL)`,
      [PLATFORM_ADMIN, id],
    );

  const rowCount = async (pid: number, via: pg.Client = client) =>
    Number(
      (await via.query<{ n: string }>('SELECT public.request_context_rows($1) AS n', [pid])).rows[0]
        .n,
    );

  async function walBytes(work: () => Promise<void>): Promise<number> {
    const lsn = async () =>
      (await client.query<{ l: string }>('SELECT pg_current_wal_insert_lsn()::text AS l')).rows[0]
        .l;
    const before = await lsn();
    await work();
    const after = await lsn();
    return Number(
      (
        await client.query<{ d: string }>('SELECT pg_wal_lsn_diff($1::pg_lsn, $2::pg_lsn) AS d', [
          after,
          before,
        ])
      ).rows[0].d,
    );
  }

  it('keeps the context table out of the WAL', async () => {
    const result = await client.query<{ relpersistence: string }>(
      `SELECT relpersistence FROM pg_class WHERE oid = 'core.request_contexts'::regclass`,
    );
    expect(result.rows[0].relpersistence).toBe('u');
  });

  it('writes less WAL per transaction than the statements of migration 000300', async () => {
    const pid = (await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const oldWay = await walBytes(async () => {
      for (let i = 0; i < ROUNDS; i++) {
        await client.query('BEGIN');
        await client.query(
          `SELECT scope FROM public.request_contexts_control
            WHERE backend_pid = $1 AND xact_id = pg_current_xact_id()`,
          [pid],
        );
        await client.query('DELETE FROM public.request_contexts_control WHERE backend_pid = $1', [
          pid,
        ]);
        await client.query(
          `INSERT INTO public.request_contexts_control
             (backend_pid, xact_id, scope, tenant_id, principal_id, request_id, correlation_id)
           VALUES ($1, pg_current_xact_id(), 'platform', NULL, $2, $3, $3)`,
          [pid, PLATFORM_ADMIN, randomUUID()],
        );
        await client.query('COMMIT');
      }
    });
    const newWay = await walBytes(async () => {
      for (let i = 0; i < ROUNDS; i++) {
        await client.query('BEGIN');
        await begin();
        await client.query('COMMIT');
      }
    });
    process.stderr.write(
      `request context WAL per transaction: old ${(oldWay / ROUNDS).toFixed(1)} B, new ${(newWay / ROUNDS).toFixed(1)} B, ratio ${(newWay / oldWay).toFixed(3)}\n`,
    );
    // Commit records are the same on both paths; the heap and index records are gone.
    expect(newWay).toBeLessThan(oldWay * 0.7);
    expect(await rowCount(pid)).toBe(1);
  });

  it('keeps one row per transaction and never deletes the current transaction row', async () => {
    const pid = (await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    await client.query('BEGIN');
    await begin();
    await begin();
    expect(await rowCount(pid)).toBe(1);
    await client.query('COMMIT');
    await client.query('BEGIN');
    await begin();
    // the previous transaction's row is gone, the current one stays
    expect(await rowCount(pid)).toBe(1);
    await client.query('COMMIT');
  });

  it('sweeps other backends rows older than an hour, and never its own row', async () => {
    const other = new pg.Client(api());
    await other.connect();
    const otherPid = (await other.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]
      .pid;
    await other.query('BEGIN');
    await other.query(
      `SELECT core.begin_request('platform', NULL, $1::uuid, $2::uuid, $2::uuid, NULL)`,
      [PLATFORM_ADMIN, randomUUID()],
    );
    await other.query('COMMIT');
    await other.end();
    // the other backend ended without a further request; age its row
    await composeQuery(
      `UPDATE core.request_contexts SET established_at = clock_timestamp() - interval '2 hours'
        WHERE backend_pid = ${otherPid};`,
      { paths, env },
    );
    expect(await rowCount(otherPid)).toBe(1);

    const fresh = new pg.Client(api());
    await fresh.connect();
    try {
      const freshPid = (await fresh.query<{ pid: number }>('SELECT pg_backend_pid() AS pid'))
        .rows[0].pid;
      const call = () =>
        fresh.query(
          `SELECT core.begin_request('platform', NULL, $1::uuid, $2::uuid, $2::uuid, NULL)`,
          [PLATFORM_ADMIN, randomUUID()],
        );
      await fresh.query('BEGIN');
      await call(); // first request of this backend: sweeps
      await call(); // matching re-entry keeps the row
      await fresh.query('COMMIT');
      expect(await rowCount(otherPid)).toBe(0);
      expect(await rowCount(freshPid)).toBe(1);
    } finally {
      await fresh.end();
    }
  });
  it('never loses the row of a transaction older than an hour', async () => {
    const other = new pg.Client(api());
    await other.connect();
    const otherPid = (await other.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]
      .pid;
    const call = (c: pg.Client) =>
      c.query(`SELECT core.begin_request('platform', NULL, $1::uuid, $2::uuid, $2::uuid, NULL)`, [
        PLATFORM_ADMIN,
        randomUUID(),
      ]);
    const age = async (c: pg.Client, pid: number) =>
      Number(
        (await c.query<{ n: string }>('SELECT public.request_context_age($1) AS n', [pid])).rows[0]
          .n,
      );
    const fresh = new pg.Client(api());
    await fresh.connect();
    try {
      const freshPid = (await fresh.query<{ pid: number }>('SELECT pg_backend_pid() AS pid'))
        .rows[0].pid;
      // another backend leaves a committed row and goes idle; it is backdated beyond the hour
      await other.query('BEGIN');
      await call(other);
      await other.query('COMMIT');
      expect(await age(client, otherPid)).toBe(1);

      // first request of `fresh`: it had no earlier row, so the sweep removes the aged row of
      // the other backend; the transaction's own row is then backdated while it is still open
      await fresh.query('BEGIN');
      await call(fresh);
      expect(await rowCount(otherPid, fresh)).toBe(0);
      expect(await age(fresh, freshPid)).toBe(1);
      await call(fresh); // matching re-entry of a transaction older than an hour
      expect(await rowCount(freshPid, fresh)).toBe(1);
      const ctx = await fresh.query<{ scope: string | null }>(
        'SELECT core.current_scope() AS scope',
      );
      expect(ctx.rows[0].scope).toBe('platform'); // the aged row is still its context
      await fresh.query('COMMIT');
      expect(await rowCount(freshPid)).toBe(1);

      // a backend that already has an earlier row does not sweep: the aged row of the other
      // backend stays until a backend starts without one
      await other.query('BEGIN');
      await call(other); // no earlier row of its own: sweeps the aged row of `fresh`
      await other.query('COMMIT');
      expect(await rowCount(freshPid)).toBe(0);
      await fresh.query('BEGIN');
      await call(fresh); // no earlier row: sweeps, but the other row is not yet aged
      await fresh.query('COMMIT');
      expect(await age(client, otherPid)).toBe(1);
      await fresh.query('BEGIN');
      await call(fresh); // earlier row replaced, no sweep
      await age(fresh, freshPid);
      await call(fresh);
      await fresh.query('COMMIT');
      expect(await rowCount(freshPid)).toBe(1);
      expect(await rowCount(otherPid)).toBe(1);
    } finally {
      await fresh.end();
      await other.end();
    }
  });
});
